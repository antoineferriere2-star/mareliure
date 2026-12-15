/**
 * Les server functions publiques de l'accord d'un devis en ligne. Aucune session : le lien reçu
 * par e-mail est le seul droit. Elles ne renvoient qu'une vue réduite du devis (voir publicQuote.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequestHost } from "@tanstack/react-start/server";
import { z } from "zod";
import { admin } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import { resolveMarketplaceBrandForRequest } from "@/marketplace/brand/resolveRequestBrand.server";
import { notifyQuoteResponse } from "@/marketplace/notifications/quoteResponseNotice.server";
import { renderDocumentPdf } from "@/marketplace/quotes/documentPdf";
import { PUBLIC_QUOTE_LOCALES } from "@/marketplace/quotes/publicQuoteText";
import { getQuote } from "./binderQuotes.server";
import { linkRecipient, loadPublicQuote, PublicQuoteError, respondToQuote } from "./quoteResponse.server";
import { sendQuoteResponseReceipt } from "./quoteResponseReceipt.server";

const STATUS_BY_CODE = { link_unavailable: 404, quote_closed: 409, quote_expired: 409, agreement_required: 409, failed: 500 } as const;
const tokenInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PublicQuoteError) fail(STATUS_BY_CODE[error.code], error.code);
    throw error;
  }
}

export const getPublicQuote = createServerFn({ method: "GET" })
  .validator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) => guarded(async () => (await loadPublicQuote(await admin(), data.token)).view));

export const getPublicQuotePdf = createServerFn({ method: "GET" })
  .validator((data: unknown) => tokenInput.parse(data))
  .handler(async ({ data }) =>
    guarded(async () => {
      const sb = await admin();
      const { quoteId, binderId } = await loadPublicQuote(sb, data.token);
      const doc = await getQuote(sb, binderId, quoteId);
      return { filename: `devis-${doc.number.replace(/[^A-Za-z0-9._-]/g, "_")}.pdf`, base64: (await renderDocumentPdf(doc)).base64 };
    }),
  );

export const respondToPublicQuote = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    tokenInput
      .extend({ decision: z.enum(["accepted", "refused"]), signerName: z.string().trim().min(2).max(200), locale: z.enum(PUBLIC_QUOTE_LOCALES).default("fr") })
      .strict()
      .parse(data),
  )
  .handler(async ({ data }) =>
    guarded(async () => {
      const sb = await admin();
      const done = await respondToQuote(sb, data.token, data.decision, data.signerName);
      const { view } = await loadPublicQuote(sb, data.token);
      // Le devis est déjà répondu : un échec d'e-mail ne le défait pas, la notification reste en base.
      const brand = resolveMarketplaceBrandForRequest(getRequestHost(), process.env.MARKETPLACE_BRAND_OVERRIDE);
      try {
        await notifyQuoteResponse(sb, { binderId: done.binderId, quoteId: done.quoteId, number: view.number, clientName: view.clientName, signerName: data.signerName.trim(), decision: done.decision, brand });
      } catch (error) {
        console.error("quote_response_notice_failed", { quoteId: done.quoteId, error: String(error) });
      }
      // L'accusé de réception du client, devis accepté joint ; même règle : son échec ne défait rien.
      try {
        await sendQuoteResponseReceipt(sb, {
          binderId: done.binderId, quoteId: done.quoteId, decision: done.decision, signerName: data.signerName.trim(),
          respondedAt: view.response?.respondedAt ?? new Date().toISOString(), locale: data.locale, brand,
          to: await linkRecipient(sb, data.token),
        });
      } catch (error) {
        console.error("quote_response_receipt_failed", { quoteId: done.quoteId, error: String(error) });
      }
      return view;
    }),
  );
