/**
 * Les server functions de l'outil devis → facture du relieur. Une couche fine :
 * `requireSupabaseAuth` prouve qui appelle, `requireBinderId` résout SON atelier
 * (membre actif) depuis la session — jamais depuis l'entrée —, l'entrée est
 * validée par des schémas stricts, puis `binderQuotes.server.ts` fait le travail.
 *
 * Aucune de ces fonctions ne reçoit un identifiant d'atelier, un montant total,
 * un numéro ou un statut de facture : le navigateur ne les fournit jamais.
 */
import { IMAGE_CMYK_MESSAGE } from "@/marketplace/quotes/jpegColor";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import { renderDocumentPdf } from "@/marketplace/quotes/documentPdf";
import { binderIssuer, recordModificationRefused } from "./issuerLedger.server";
import { ISSUED_PDF_INTEGRITY_MESSAGE, IssuedPdfIntegrityError, issuedPdfBase64, storeIssuedPdfQuietly } from "./issuedDocumentPdf.server";
import {
  billingProfileInput,
  categoryInput,
  clientInput,
  quoteInput,
  serviceInput,
} from "@/marketplace/quotes/quoteInput";
import { todayInParis } from "@/marketplace/quotes/quoteStatus";
import { listBinderPricingCatalog } from "./binderPricingCatalog.server";
import {
  deleteOperationPhoto,
  listOperationPhotos,
  updateOperationPhotoCaption,
  uploadOperationPhoto,
} from "./binderOperationPhotos.server";
import {
  archiveService,
  attachOperationPhotoToQuoteItem,
  BinderQuotesError,
  convertQuoteToInvoice,
  createDepositInvoice,
  discardDepositInvoiceDraft,
  createFullCreditNote,
  createQuote,
  deleteQuoteItemPhoto,
  duplicateQuote,
  getCreditNote,
  getInvoice,
  getQuote,
  issueInvoice,
  listCatalog,
  listClients,
  listInvoices,
  listQuotes,
  loadBillingProfile,
  requireBinderId, requireWritableBinderId,
  clearDocumentLogo,
  saveBillingProfile,
  saveCategory,
  saveClient,
  saveService,
  setQuoteStatus,
  updateInvoiceDraft,
  updateQuote,
  uploadDocumentLogo,
  uploadQuoteItemPhoto,
  type BinderQuotesErrorCode,
} from "./binderQuotes.server";
import { OPERATION_PHOTO_LIBRARY_FULL_MESSAGE, QUOTE_OPERATION_PHOTO_MIME_TYPES } from "@/marketplace/quotes/quotePhotos";
import { DOCUMENT_LOGO_MIME_TYPES } from "@/marketplace/quotes/documentBranding";
import { invoiceDraftInput } from "@/marketplace/invoices/invoiceCompliance";
import { circuitRefusal } from "@/marketplace/cases/commercialOrigin";
import { loadWorkshopSubscription } from "./workshopSubscription.server";
import { WORKSHOP_SUSPENDED_MESSAGE } from "@/marketplace/binders/workshopStatus";

import { sendDocumentEmail } from "./documentEmail.server";
import { getIntakeEstimateSetting, setIntakeEstimateSetting } from "./intakeEstimate.server";
import { getRequestHost } from "@tanstack/react-start/server";
import { resolveMarketplaceBrandForRequest } from "@/marketplace/brand/resolveRequestBrand.server";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
const MESSAGES: Record<BinderQuotesErrorCode, string> = {
  no_binder: wt("Aucun atelier n'est associé à ce compte."),
  not_found: wt("Introuvable."),
  conflict: wt("Cette action n'est plus possible sur ce document."),
  invalid_input: wt("Les informations envoyées ne sont pas valides."),
  image_cmyk: IMAGE_CMYK_MESSAGE,
  profile_incomplete: "profile_incomplete",
  agreement_required: "agreement_required",
  seller_identity_completion_required: "seller_identity_completion_required",
  seller_changed: "seller_changed",
  photo_library_full: OPERATION_PHOTO_LIBRARY_FULL_MESSAGE,
  workshop_suspended: WORKSHOP_SUSPENDED_MESSAGE,
  email_failed: wt("L'e-mail n'est pas parti. Vérifiez l'adresse du client puis réessayez."),
  email_limit: wt("Vous avez atteint la limite d'envois par e-mail pour aujourd'hui. Téléchargez le PDF, ou réessayez demain."),
  // Code renvoyé tel quel : la page du devis affiche l'explication (comme agreement_required).
  deposit_invoice_pending: "deposit_invoice_pending",
  failed: wt("L'opération n'a pas pu aboutir. Réessayez."),
};

/** Une erreur métier devient une réponse ; jamais le détail interne d'une requête. */
async function run<T>(
  userId: string,
  work: (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => Promise<T>,
  mode: "read" | "write" = "read",
): Promise<T> {
  const sb = await admin();
  let binderId: string | null = null;
  try {
    binderId = mode === "write" ? await requireWritableBinderId(sb, userId) : await requireBinderId(sb, userId);
    return await work(binderId, sb);
  } catch (err) {
    // Une écriture refusée par les garde-fous d'immuabilité de la base reste datée au journal de l'atelier.
    const dbMessage = String((err as { message?: string } | null)?.message ?? "");
    if (binderId && IMMUTABILITY_REFUSAL.test(dbMessage)) {
      await recordModificationRefused(sb, binderIssuer(binderId), { action: "server_write", reason: dbMessage.slice(0, 200) }, userId);
    }
    if (err instanceof BinderQuotesError) {
      // `profile_incomplete:<ce qu'il manque>` : le relieur lit quoi renseigner.
      const message =
        err.code === "profile_incomplete"
          ? `profile_incomplete:${err.missing.join("|")}`
          : MESSAGES[err.code];
      fail(err.status, message);
    }
    // Le fichier archivé ne correspond plus à son empreinte : on ne sert rien, on ne régénère rien.
    if (err instanceof IssuedPdfIntegrityError)
      fail(409, ISSUED_PDF_INTEGRITY_MESSAGE);
    // Les gardes SQL de circuit (projet Oppe, client propre) arrivent en message PostgreSQL.
    const refusal = circuitRefusal((err as { message?: string } | null)?.message);
    if (refusal) fail(409, refusal);
    throw err;
  }
}

/** Une modification : refusée à un atelier suspendu ou refusé, qui garde la lecture. */
const runWrite = <T,>(userId: string, work: (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => Promise<T>) =>
  run(userId, work, "write");

const id = z.object({ id: z.string().uuid() }).strict();
const IMMUTABILITY_REFUSAL = /immutable|written once|cannot be deleted|append_only|credit_note_date_must_be_today|prefix_change_deferred/;

// --- Profil, catalogue, clients -----------------------------------------------------

export const getBillingProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    run(context.userId, (binderId, sb) => loadBillingProfile(sb, binderId)),
  );

export const saveMyBillingProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => billingProfileInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => saveBillingProfile(sb, binderId, data)),
  );

export const getMyIntakeEstimateSetting = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    run(context.userId, (binderId, sb) => getIntakeEstimateSetting(sb, binderId)),
  );

export const setMyIntakeEstimateSetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ enabled: z.boolean() }).strict().parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => setIntakeEstimateSetting(sb, binderId, data.enabled)),
  );

const documentLogoInput = z
  .object({
    mimeType: z.enum(DOCUMENT_LOGO_MIME_TYPES),
    imageBase64: z.string().min(1).max(3_000_000),
  })
  .strict();

export const uploadMyDocumentLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => documentLogoInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => uploadDocumentLogo(sb, binderId, data)),
  );

export const clearMyDocumentLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => runWrite(context.userId, (binderId, sb) => clearDocumentLogo(sb, binderId)));

export const getMyCatalog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({ includeArchived: z.boolean().optional() })
      .strict()
      .parse(data ?? {}),
  )
  .handler(({ context, data }) =>
    run(context.userId, (binderId, sb) =>
      listCatalog(sb, binderId, { includeArchived: data.includeArchived }),
    ),
  );

/**
 * Le tarif de base est une suggestion Ma Reliure à copier dans le devis. Il ne
 * crée ni ne modifie une prestation de l'atelier : le montant reste un
 * snapshot de la ligne, éditable avant enregistrement.
 */
export const getMyBasePriceServices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    run(context.userId, async (binderId, sb) =>
      (await listBinderPricingCatalog(sb, binderId)).map((row) => ({
        pricingKey: row.pricingKey,
        label: row.label,
        unit: row.unit,
        unitPriceCents: row.effectivePriceCents,
        pricingMode: row.effectivePricingMode,
        isFavorite: row.isFavorite,
      })),
    ),
  );

export const saveMyCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => categoryInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => saveCategory(sb, binderId, data)),
  );

export const saveMyService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => serviceInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => saveService(sb, binderId, data)),
  );

export const archiveMyService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      await archiveService(sb, binderId, data.id);
      return { ok: true as const };
    }),
  );

export const getMyClients = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => run(context.userId, (binderId, sb) => listClients(sb, binderId)));

export const saveMyClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => clientInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => saveClient(sb, binderId, data)),
  );

// --- Devis --------------------------------------------------------------------------------

export const getMyQuotes = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => run(context.userId, (binderId, sb) => listQuotes(sb, binderId)));

/** Les dernières prestations réellement utilisées, limitées à l'atelier authentifié. */
export const getMyRecentServiceIds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    run(context.userId, async (binderId, sb) => {
      const { data: quotes, error: quoteError } = await sb
        .from("marketplace_binder_quotes")
        .select("id")
        .eq("binder_id", binderId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (quoteError) throw new BinderQuotesError("failed");
      if (!quotes?.length) return [] as string[];
      const { data: items, error: itemError } = await sb
        .from("marketplace_binder_quote_items")
        .select("quote_id, service_id, position")
        .eq("binder_id", binderId)
        .in(
          "quote_id",
          quotes.map((quote) => quote.id),
        )
        .not("service_id", "is", null);
      if (itemError) throw new BinderQuotesError("failed");
      const order = new Map(quotes.map((quote, index) => [quote.id, index]));
      return [
        ...new Set(
          (items ?? [])
            .sort(
              (a, b) =>
                (order.get(a.quote_id) ?? 0) - (order.get(b.quote_id) ?? 0) ||
                a.position - b.position,
            )
            .map((item) => item.service_id)
            .filter((value): value is string => Boolean(value)),
        ),
      ].slice(0, 8);
    }),
  );

export const getMyQuote = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, (binderId, sb) => getQuote(sb, binderId, data.id)),
  );

/** La réponse que le client a donnée en ligne, s'il en a donné une. */
export const getMyQuoteResponse = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => (await import("./quoteResponse.server")).quoteResponseOf(sb, binderId, data.id)),
  );

export const createMyQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => quoteInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      if (!(await loadWorkshopSubscription(sb, binderId)).canCreate)
        fail(409, "workshop_subscription_required");
      return createQuote(sb, binderId, data, todayInParis());
    }),
  );

export const updateMyQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ id: z.string().uuid(), quote: quoteInput }).strict().parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => updateQuote(sb, binderId, data.id, data.quote)),
  );

const quotePhotoInput = z
  .object({
    quoteId: z.string().uuid(),
    lineKey: z.string().trim().min(1).max(100),
    filename: z.string().trim().min(1).max(200),
    mimeType: z.enum(QUOTE_OPERATION_PHOTO_MIME_TYPES),
    imageBase64: z.string().min(1).max(12_000_000),
    caption: z.string().trim().max(300).nullable(),
    includeInPdf: z.boolean(),
  })
  .strict();

export const uploadMyQuoteItemPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => quotePhotoInput.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => uploadQuoteItemPhoto(sb, binderId, data)),
  );

// --- Photos d'exemple par opération ----------------------------------------------------

const operationTarget = z.union([
  z.object({ serviceId: z.string().uuid() }).strict(),
  z.object({ pricingKey: z.string().trim().min(1).max(80) }).strict(),
]);

export const getMyOperationPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) =>
    run(context.userId, (binderId, sb) => listOperationPhotos(sb, binderId)),
  );

export const uploadMyOperationPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        target: operationTarget,
        mimeType: z.enum(QUOTE_OPERATION_PHOTO_MIME_TYPES),
        imageBase64: z.string().min(1).max(12_000_000),
        caption: z.string().trim().max(300).nullable(),
      })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => uploadOperationPhoto(sb, binderId, data)),
  );

export const updateMyOperationPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({ id: z.string().uuid(), caption: z.string().trim().max(300).nullable() })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      await updateOperationPhotoCaption(sb, binderId, data.id, data.caption || null);
      return { ok: true as const };
    }),
  );

export const deleteMyOperationPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      await deleteOperationPhoto(sb, binderId, data.id);
      return { ok: true as const };
    }),
  );

/** Copie un exemple de la bibliothèque sur une ligne d'un brouillon. */
export const attachMyOperationPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        quoteId: z.string().uuid(),
        lineKey: z.string().trim().min(1).max(100),
        photoId: z.string().uuid(),
        caption: z.string().trim().max(300).nullable(),
        includeInPdf: z.boolean(),
      })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => attachOperationPhotoToQuoteItem(sb, binderId, data)),
  );

export const deleteMyQuoteItemPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      await deleteQuoteItemPhoto(sb, binderId, data.id);
      return { ok: true as const };
    }),
  );

/** Nouveau brouillon issu du snapshot d'un devis de cet atelier. */
export const duplicateMyQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => {
      return duplicateQuote(sb, binderId, data.id, todayInParis());
    }),
  );

export const setMyQuoteStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ id: z.string().uuid(), status: z.string() }).strict().parse(data),
  )
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) => setQuoteStatus(sb, binderId, data.id, data.status)),
  );

// --- Factures ----------------------------------------------------------------------------------

export const convertMyQuoteToInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, (binderId, sb) =>
      convertQuoteToInvoice(sb, binderId, data.id, todayInParis()),
    ),
  );

// Une facture d'acompte précède le travail : refusée à un atelier suspendu (décision du 07/12/2026,
// seule la facturation d'un travail déjà réalisé reste ouverte).
export const createMyDepositInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, (binderId, sb) =>
      createDepositInvoice(sb, binderId, data.id, todayInParis()),
    ),
  );

export const discardMyDepositInvoiceDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    runWrite(context.userId, async (binderId, sb) => ({ quoteId: await discardDepositInvoiceDraft(sb, binderId, data.id) })),
  );

export const getMyInvoices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => run(context.userId, (binderId, sb) => listInvoices(sb, binderId)));

export const getMyInvoice = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, (binderId, sb) => getInvoice(sb, binderId, data.id)),
  );

export const updateMyInvoiceDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ id: z.string().uuid(), draft: invoiceDraftInput }).strict().parse(data),
  )
  .handler(({ context, data }) =>
    run(context.userId, (binderId, sb) => updateInvoiceDraft(sb, binderId, data.id, data.draft)),
  );

export const issueMyInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const issued = await issueInvoice(sb, binderId, data.id);
      await storeIssuedPdfQuietly(sb, binderId, issued);
      return issued;
    }),
  );

export const createMyFullCreditNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({ id: z.string().uuid(), reason: z.string().trim().min(1).max(1000) })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const invoice = await createFullCreditNote(sb, binderId, data.id, todayInParis(), data.reason);
      await storeCreditNotePdfs(sb, binderId, data.id);
      return invoice;
    }),
  );

export const createMyPartialCreditNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        requestId: z.string().uuid(),
        reason: z.string().trim().min(1).max(1000),
        lines: z
          .array(
            z
              .object({ position: z.number().int().min(0), htCents: z.number().int().positive() })
              .strict(),
          )
          .min(1)
          .max(100),
      })
      .strict()
      .parse(data),
  )
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const invoice = await getInvoice(sb, binderId, data.id);
      if (invoice.status !== "issued") fail(409, wt("La facture doit être émise."));
      const result = await sb.rpc("marketplace_binder_create_partial_credit_note", {
        p_binder_id: binderId,
        p_invoice_id: data.id,
        p_issue_date: todayInParis(),
        p_reason: data.reason,
        p_request_id: data.requestId,
        p_lines: data.lines,
      });
      if (result.error)
        fail(409, wt("Avoir refusé : vérifiez les lignes et les montants restant à créditer."));
      await storeCreditNotePdfs(sb, binderId, data.id);
      return getInvoice(sb, binderId, data.id);
    }),
  );

// --- PDF ----------------------------------------------------------------------------------------

/** Range le PDF de chaque avoir de la facture qui n'en a pas encore (celui qui vient d'être créé). */
async function storeCreditNotePdfs(sb: Awaited<ReturnType<typeof admin>>, binderId: string, invoiceId: string) {
  const { data } = await sb
    .from("marketplace_binder_credit_notes")
    .select("id")
    .eq("binder_id", binderId)
    .eq("invoice_id", invoiceId)
    .is("pdf_path", null);
  for (const row of data ?? []) {
    try {
      await storeIssuedPdfQuietly(sb, binderId, await getCreditNote(sb, binderId, row.id));
    } catch (error) {
      console.error("issued_pdf_store_failed", { kind: "credit_note", id: row.id, error: String(error) });
    }
  }
}

const safeFileName = (number: string) => number.replace(/[^A-Za-z0-9._-]/g, "_");

export const getMyQuotePdf = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const quote = await getQuote(sb, binderId, data.id);
      const { base64 } = await renderDocumentPdf(quote);
      return { filename: `devis-${safeFileName(quote.number)}.pdf`, base64 };
    }),
  );

export const getMyInvoicePdf = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const invoice = await getInvoice(sb, binderId, data.id);
      if (invoice.status === "draft") throw new BinderQuotesError("conflict");
      const base64 = await issuedPdfBase64(sb, binderId, invoice);
      return { filename: `facture-${safeFileName(invoice.number)}.pdf`, base64 };
    }),
  );

const documentEmailInput = z
  .object({
    kind: z.enum(["quote", "invoice"]),
    id: z.string().uuid(),
    to: z.string().trim().email().max(254),
    message: z.string().trim().max(1000),
    locale: z.enum(["fr", "en", "de", "it", "es"]),
    reminder: z.boolean().optional(),
  })
  .strict();

/**
 * Envoyer le document au client. Un devis change de statut : refusé à un atelier suspendu.
 * Une facture déjà émise peut toujours partir (suspendu = il facture encore le travail fait).
 */
export const sendMyDocumentByEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => documentEmailInput.parse(data))
  .handler(({ context, data }) => {
    const brand = resolveMarketplaceBrandForRequest(getRequestHost(), process.env.MARKETPLACE_BRAND_OVERRIDE);
    const work = (binderId: string, sb: Awaited<ReturnType<typeof admin>>) => sendDocumentEmail(sb, binderId, data, brand);
    return data.kind === "quote" ? runWrite(context.userId, work) : run(context.userId, work);
  });

export const getMyCreditNotePdf = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data))
  .handler(({ context, data }) =>
    run(context.userId, async (binderId, sb) => {
      const credit = await getCreditNote(sb, binderId, data.id);
      const base64 = await issuedPdfBase64(sb, binderId, credit);
      return { filename: `avoir-${safeFileName(credit.number)}.pdf`, base64 };
    }),
  );
