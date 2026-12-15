/**
 * L'outil devis → facture du relieur, côté serveur : accès aux données et
 * orchestration. Rien ici ne calcule un montant (voir quotes/quoteCalc.ts) et
 * rien ne décide de qui est l'atelier : l'appelant (les server functions)
 * résout `binderId` depuis la session avec `requireBinderId`, puis le passe à
 * CHAQUE fonction de ce fichier.
 *
 * Isolation (patron du dépôt : RLS deny-all + service-role + contrôle explicite) :
 * chaque lecture et chaque écriture porte `binder_id = binderId`. Un identifiant
 * qui appartient à un autre atelier n'est jamais « refusé » — il est introuvable :
 * même réponse qu'un identifiant inexistant.
 *
 * Le client est typé par `integrations/supabase/types.ts` (généré depuis la base).
 * Les unions que la base garantit par CHECK (régime de TVA, type de remise…) et les
 * colonnes jsonb (émetteur, ventilation de TVA) y sont des `string` / `Json` : elles
 * sont précisées en UN seul endroit, aux frontières `asQuoteRow`, `asInvoiceRow` et
 * `profileFromRow`, jamais par un client non typé.
 */
import { isCmykJpeg } from "@/marketplace/quotes/jpegColor";
import type { Json, Tables } from "@/integrations/supabase/types";
import type { Supa } from "@/build/services/adminAuth.server";
import { duplicateQuoteInput } from "@/marketplace/quotes/duplicateQuote";
import { binderIssuer, recordModificationRefused } from "./issuerLedger.server";
import { defaultNatureForName, invoiceNatureOf, type LineNature } from "@/marketplace/quotes/operationNature";
import { findActiveBinderMembership } from "./binderMembership.server";
import {
  buildQuoteRows,
  EMPTY_BILLING_PROFILE,
  effectiveVatMention,
  issuerOf,
  profileReadiness,
  QuoteError,
  type BillingProfile,
} from "@/marketplace/quotes/quoteBuild";
import type {
  BillingProfileInput,
  CategoryInput,
  ClientInput,
  QuoteInput,
  ServiceInput,
} from "@/marketplace/quotes/quoteInput";
import { canTransition, isQuoteStatus, todayInParis, type QuoteStatus } from "@/marketplace/quotes/quoteStatus";
import { workshopCanWork } from "@/marketplace/binders/workshopStatus";
import {
  creditedByInvoice,
  invoiceListStatus,
  invoiceView,
  quoteView,
  type CreditNoteDocumentView,
  type DocumentSummary,
  type DepositInvoiceDbRow,
  type DocumentView,
  type InvoiceDbRow,
  type ItemDbRow,
  type PhotoDbRow,
  type QuoteDbRow,
} from "@/marketplace/quotes/quoteViews";
import {
  QUOTE_OPERATION_PHOTO_MAX_BYTES,
  QUOTE_OPERATION_PHOTO_MAX_PER_LINE,
  QUOTE_OPERATION_PHOTO_MIME_TYPES,
  QUOTE_OPERATION_PHOTOS_BUCKET,
  type QuoteOperationPhotoMime,
} from "@/marketplace/quotes/quotePhotos";
import {
  DOCUMENT_LOGO_MAX_BYTES,
  DOCUMENT_LOGO_MIME_TYPES,
  DOCUMENT_LOGOS_BUCKET,
  type DocumentLogoMime,
} from "@/marketplace/quotes/documentBranding";
import {
  validateInvoiceForIssue,
  type InvoiceDraftInput,
  type InvoiceIssueCandidate,
} from "@/marketplace/invoices/invoiceCompliance";

// Frontières typées : ce que la base garantit par CHECK / par construction du serveur.
const asQuoteRow = (row: Tables<"marketplace_binder_quotes">) => row as unknown as QuoteDbRow;
const asInvoiceRow = (row: Tables<"marketplace_binder_invoices">) => row as unknown as InvoiceDbRow;
const asItemRows = (
  rows: Tables<"marketplace_binder_quote_items">[] | Tables<"marketplace_binder_invoice_items">[],
) => rows as unknown as ItemDbRow[];
/** Une valeur du domaine transmise à une fonction SQL en jsonb. */
const asJson = (value: unknown) => value as Json;

export type BinderQuotesErrorCode =
  | "no_binder"
  | "not_found"
  | "conflict"
  | "invalid_input"
  | "image_cmyk"
  | "profile_incomplete"
  | "agreement_required"
  | "seller_identity_completion_required"
  | "seller_changed"
  | "photo_library_full"
  | "workshop_suspended"
  | "email_failed"
  | "email_limit"
  | "deposit_invoice_pending"
  | "failed";

const STATUS_BY_CODE: Record<BinderQuotesErrorCode, number> = {
  no_binder: 403,
  not_found: 404,
  conflict: 409,
  invalid_input: 400,
  image_cmyk: 400,
  profile_incomplete: 422,
  agreement_required: 409,
  seller_identity_completion_required: 409,
  seller_changed: 409,
  photo_library_full: 409,
  workshop_suspended: 403,
  email_failed: 502,
  email_limit: 429,
  deposit_invoice_pending: 409,
  failed: 500,
};

export class BinderQuotesError extends Error {
  readonly code: BinderQuotesErrorCode;
  readonly status: number;
  readonly missing: string[];
  constructor(code: BinderQuotesErrorCode, missing: string[] = []) {
    super(code);
    this.name = "BinderQuotesError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.missing = missing;
  }
}

/** L'atelier de cette session : tout membre ACTIF, ou personne. */
export async function requireBinderId(sb: Supa, userId: string): Promise<string> {
  const membership = await findActiveBinderMembership(sb, userId);
  if (!membership) throw new BinderQuotesError("no_binder");
  return membership.binderId;
}

/**
 * Un atelier suspendu ou refusé garde ses outils privés en LECTURE SEULE (décision du 07/12/2026) :
 * il consulte ses devis, factures, ouvrages et contacts, mais n'en crée ni n'en modifie aucun.
 * Restent permis : facturer un travail réalisé, avoirs, retour des livres confiés, encaissements reçus, abonnement.
 */
export async function requireWritableBinderId(sb: Supa, userId: string): Promise<string> {
  const binderId = await requireBinderId(sb, userId);
  const { data, error } = await sb.from("marketplace_binders").select("status").eq("id", binderId).single();
  if (error) throw error;
  if (!workshopCanWork(data.status)) throw new BinderQuotesError("workshop_suspended");
  return binderId;
}

/** Lead access is separate from access to an atelier's private tools: a suspended atelier keeps its tools, loses its requests. */
export async function requireLeadApprovedBinderId(sb: Supa, userId: string): Promise<string> {
  const binderId = await requireBinderId(sb, userId);
  const { data, error } = await sb
    .from("marketplace_binders")
    .select("status")
    .eq("id", binderId)
    .single();
  if (error) throw error;
  if (!workshopCanWork(data.status)) throw new BinderQuotesError("no_binder");
  return binderId;
}

const fromQuoteError = (error: unknown): never => {
  if (error instanceof QuoteError) {
    throw new BinderQuotesError(
      error.code === "profile_incomplete" ? "profile_incomplete" : "invalid_input",
      error.missing,
    );
  }
  throw error;
};

// ---------------------------------------------------------------------------
// Profil de facturation
// ---------------------------------------------------------------------------

function profileFromRow(row: Tables<"marketplace_binder_billing_profiles">): BillingProfile {
  return {
    workshopName: row.workshop_name,
    binderName: row.binder_name,
    legalName: row.legal_name,
    legalForm: row.legal_form,
    shareCapital: row.share_capital,
    siren: row.siren,
    addressLine1: row.address_line1,
    addressLine2: row.address_line2,
    postalCode: row.postal_code,
    city: row.city,
    country: row.country,
    siret: row.siret,
    vatNumber: row.vat_number,
    vatOnDebits: row.vat_on_debits,
    vatFilingRegime: (row.vat_filing_regime ?? null) as BillingProfile["vatFilingRegime"],
    legalNotes: row.legal_notes,
    email: row.email,
    phone: row.phone,
    website: row.website,
    logoStoragePath: row.logo_storage_path,
    logoUrl: null,
    documentAccentColor: row.document_accent_color,
    documentFooter: row.document_footer,
    vatRegime: row.vat_regime as BillingProfile["vatRegime"],
    defaultVatRateBps: row.default_vat_rate_bps,
    vatMention: row.vat_mention,
    quotePrefix: row.quote_prefix,
    invoicePrefix: row.invoice_prefix,
    invoicePrefixPending: row.invoice_prefix_pending ?? null,
    prefixPendingFromYear: row.prefix_pending_from_year ?? null,
    quoteValidityDays: row.quote_validity_days,
    paymentTerms: row.payment_terms,
    paymentDelayDays: row.payment_delay_days,
    earlyPaymentDiscountTerms: row.early_payment_discount_terms,
    latePenaltyTerms: row.late_penalty_terms,
    iban: row.iban,
    quoteNotes: row.quote_notes,
    invoiceNotes: row.invoice_notes,
  };
}

export async function loadBillingProfile(sb: Supa, binderId: string): Promise<BillingProfile> {
  const { data, error } = await sb
    .from("marketplace_binder_billing_profiles")
    .select("*")
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (data) {
    const profile = profileFromRow(data);
    if (profile.logoStoragePath) {
      const { data: signed } = await sb.storage
        .from(DOCUMENT_LOGOS_BUCKET)
        .createSignedUrl(profile.logoStoragePath, 3600);
      profile.logoUrl = signed?.signedUrl ?? null;
    }
    return profile;
  }
  // Aucun profil encore : le nom de l'atelier (déjà connu de Ma Reliure) sert de départ, jamais un régime de TVA.
  const { data: binder } = await sb
    .from("marketplace_binders")
    .select("workshop_name, display_name, city, postal_code")
    .eq("id", binderId)
    .maybeSingle();
  return {
    ...EMPTY_BILLING_PROFILE,
    workshopName: binder?.workshop_name ?? binder?.display_name ?? null,
    city: binder?.city ?? null,
    postalCode: binder?.postal_code ?? null,
  };
}

/**
 * Une série de factures ne change pas en cours d'année : dès qu'une facture ou un avoir a été numéroté,
 * le nouveau préfixe est mis en attente et la base l'applique à la première pièce de l'année suivante
 * (trigger `marketplace_binder_promote_pending_prefix`). Avant toute numérotation, il s'applique tout de suite.
 */
async function resolveInvoicePrefix(sb: Supa, binderId: string, wanted: string) {
  const { data: current, error } = await sb
    .from("marketplace_binder_billing_profiles")
    .select("invoice_prefix")
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  const now = { invoice_prefix: wanted, invoice_prefix_pending: null, prefix_pending_from_year: null };
  if (!current || current.invoice_prefix === wanted) return now;
  const { count, error: countError } = await sb
    .from("marketplace_binder_document_counters")
    .select("binder_id", { count: "exact", head: true })
    .eq("binder_id", binderId)
    .in("kind", ["invoice", "credit_note"]);
  if (countError) throw new BinderQuotesError("failed");
  if (!count) return now;
  return {
    invoice_prefix: current.invoice_prefix,
    invoice_prefix_pending: wanted,
    prefix_pending_from_year: Number(todayInParis().slice(0, 4)) + 1,
  };
}

export async function saveBillingProfile(
  sb: Supa,
  binderId: string,
  input: BillingProfileInput,
): Promise<BillingProfile> {
  const prefix = await resolveInvoicePrefix(sb, binderId, input.invoicePrefix);
  const { data, error } = await sb
    .from("marketplace_binder_billing_profiles")
    .upsert(
      {
        binder_id: binderId,
        workshop_name: input.workshopName,
        binder_name: input.binderName,
        legal_name: input.legalName,
        legal_form: input.legalForm,
        share_capital: input.shareCapital,
        siren: input.siren,
        address_line1: input.addressLine1,
        address_line2: input.addressLine2,
        postal_code: input.postalCode,
        city: input.city,
        country: input.country,
        siret: input.siret,
        vat_number: input.vatNumber,
        vat_on_debits: input.vatOnDebits,
        vat_filing_regime: input.vatRegime === "VAT_LIABLE" ? input.vatFilingRegime : null,
        legal_notes: input.legalNotes,
        email: input.email,
        phone: input.phone,
        website: input.website,
        document_accent_color: input.documentAccentColor,
        document_footer: input.documentFooter,
        vat_regime: input.vatRegime,
        default_vat_rate_bps: input.defaultVatRateBps,
        vat_mention: input.vatMention,
        quote_prefix: input.quotePrefix,
        ...prefix,
        quote_validity_days: input.quoteValidityDays,
        payment_terms: input.paymentTerms,
        payment_delay_days: input.paymentDelayDays,
        early_payment_discount_terms: input.earlyPaymentDiscountTerms,
        late_penalty_terms: input.latePenaltyTerms,
        iban: input.iban,
        quote_notes: input.quoteNotes,
        invoice_notes: input.invoiceNotes,
      },
      { onConflict: "binder_id" },
    )
    .select("*")
    .single();
  if (error || !data) throw new BinderQuotesError("failed");
  return loadBillingProfile(sb, binderId);
}

export async function uploadDocumentLogo(
  sb: Supa,
  binderId: string,
  input: { mimeType: DocumentLogoMime; imageBase64: string },
) {
  if (!DOCUMENT_LOGO_MIME_TYPES.includes(input.mimeType))
    throw new BinderQuotesError("invalid_input");
  const bytes = Buffer.from(input.imageBase64, "base64");
  if (bytes.length === 0 || bytes.length > DOCUMENT_LOGO_MAX_BYTES)
    throw new BinderQuotesError("invalid_input");
  if (isCmykJpeg(bytes)) throw new BinderQuotesError("image_cmyk");
  const extension = input.mimeType === "image/png" ? "png" : "jpg";
  const path = `${binderId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await sb.storage
    .from(DOCUMENT_LOGOS_BUCKET)
    .upload(path, bytes, { contentType: input.mimeType, upsert: false });
  if (uploadError) throw new BinderQuotesError("failed");
  const { error } = await sb
    .from("marketplace_binder_billing_profiles")
    .upsert({ binder_id: binderId, logo_storage_path: path }, { onConflict: "binder_id" });
  if (error) {
    await sb.storage.from(DOCUMENT_LOGOS_BUCKET).remove([path]);
    throw new BinderQuotesError("failed");
  }
  return loadBillingProfile(sb, binderId);
}

export async function clearDocumentLogo(sb: Supa, binderId: string): Promise<BillingProfile> {
  const { error } = await sb
    .from("marketplace_binder_billing_profiles")
    .update({ logo_storage_path: null })
    .eq("binder_id", binderId);
  if (error) throw new BinderQuotesError("failed");
  // Le fichier reste privé : un ancien devis peut encore le référencer dans
  // son snapshot d'émetteur. Il n'est donc pas supprimé du bucket ici.
  return loadBillingProfile(sb, binderId);
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export interface CategoryView {
  id: string;
  name: string;
  sortOrder: number;
}
export interface ServiceView {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  unitPriceCents: number;
  vatRateBps: number | null;
  unit: string | null;
  isActive: boolean;
  archived: boolean;
  /** L'opération du référentiel dont vient cette prestation — les deux ensemble, ou aucune (prestation personnelle). */
  referenceVersion: string | null;
  referenceOperationKey: string | null;
  isFavorite: boolean;
  /** Service ou bien livré, recopiée sur chaque ligne de devis. */
  nature: LineNature;
}

const categoryView = (row: Tables<"marketplace_binder_service_categories">): CategoryView => ({
  id: row.id,
  name: row.name,
  sortOrder: row.sort_order,
});
export const serviceView = (row: Tables<"marketplace_binder_services">): ServiceView => ({
  id: row.id,
  categoryId: row.category_id,
  name: row.name,
  description: row.description,
  unitPriceCents: row.unit_price_cents,
  vatRateBps: row.vat_rate_bps,
  unit: row.unit,
  isActive: row.is_active,
  archived: row.archived_at !== null,
  referenceVersion: row.reference_version,
  referenceOperationKey: row.reference_operation_key,
  isFavorite: row.is_favorite,
  nature: row.operation_nature === "bien" ? "bien" : "service",
});

export async function listCatalog(
  sb: Supa,
  binderId: string,
  options: { includeArchived?: boolean } = {},
): Promise<{ categories: CategoryView[]; services: ServiceView[] }> {
  const [categories, services] = await Promise.all([
    sb
      .from("marketplace_binder_service_categories")
      .select("*")
      .eq("binder_id", binderId)
      .order("sort_order"),
    sb
      .from("marketplace_binder_services")
      .select("*")
      .eq("binder_id", binderId)
      .order("sort_order"),
  ]);
  if (categories.error || services.error) throw new BinderQuotesError("failed");
  return {
    categories: (categories.data ?? []).map(categoryView),
    services: (services.data ?? [])
      .map(serviceView)
      .filter((s: ServiceView) => options.includeArchived || !s.archived),
  };
}

export async function assertOwnCategory(sb: Supa, binderId: string, categoryId: string | null) {
  if (!categoryId) return;
  const { data } = await sb
    .from("marketplace_binder_service_categories")
    .select("id")
    .eq("id", categoryId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (!data) throw new BinderQuotesError("invalid_input");
}

export async function saveCategory(
  sb: Supa,
  binderId: string,
  input: CategoryInput,
): Promise<CategoryView> {
  const values = { name: input.name, sort_order: input.sortOrder };
  const query = input.id
    ? sb
        .from("marketplace_binder_service_categories")
        .update(values)
        .eq("id", input.id)
        .eq("binder_id", binderId)
    : sb.from("marketplace_binder_service_categories").insert({ ...values, binder_id: binderId });
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("not_found");
  return categoryView(data);
}

export async function saveService(
  sb: Supa,
  binderId: string,
  input: ServiceInput,
): Promise<ServiceView> {
  await assertOwnCategory(sb, binderId, input.categoryId);
  const values = {
    category_id: input.categoryId,
    name: input.name,
    description: input.description,
    unit_price_cents: input.unitPriceCents,
    vat_rate_bps: input.vatRateBps,
    unit: input.unit,
    is_active: input.isActive,
    // Nature : celle choisie ; à défaut, déduite du nom à la création, inchangée à la modification.
    ...(input.nature ? { operation_nature: input.nature } : input.id ? {} : { operation_nature: defaultNatureForName(input.name) }),
    // Le favori ne change que si l'appelant le dit : enregistrer un prix ne défavorise jamais une prestation.
    // Le LIEN au référentiel, lui, n'est jamais modifiable ici (voir binderReferenceCatalog.server.ts).
    ...(input.isFavorite === undefined ? {} : { is_favorite: input.isFavorite }),
  };
  const query = input.id
    ? sb
        .from("marketplace_binder_services")
        .update(values)
        .eq("id", input.id)
        .eq("binder_id", binderId)
    : sb.from("marketplace_binder_services").insert({ ...values, binder_id: binderId });
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("not_found");
  return serviceView(data);
}

/** Retire une prestation du constructeur sans rien casser : les anciens devis gardent leur snapshot. */
export async function archiveService(sb: Supa, binderId: string, serviceId: string): Promise<void> {
  const { data, error } = await sb
    .from("marketplace_binder_services")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("id", serviceId)
    .eq("binder_id", binderId)
    .select("id")
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("not_found");
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

export interface ClientView {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
  notes: string | null;
}
const clientView = (row: Tables<"marketplace_binder_clients">): ClientView => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  addressLine1: row.address_line1,
  postalCode: row.postal_code,
  city: row.city,
  country: row.country,
  notes: row.notes,
});

export async function listClients(sb: Supa, binderId: string): Promise<ClientView[]> {
  const { data, error } = await sb
    .from("marketplace_binder_clients")
    .select("*")
    .eq("binder_id", binderId)
    .order("name");
  if (error) throw new BinderQuotesError("failed");
  // Les contacts archivés ne sont plus proposés dans le constructeur (ils restent lisibles dans leurs devis).
  return (data ?? []).filter((row) => !row.archived_at).map(clientView);
}

export async function saveClient(
  sb: Supa,
  binderId: string,
  input: ClientInput,
): Promise<ClientView> {
  const values = {
    name: input.name,
    email: input.email,
    phone: input.phone,
    address_line1: input.addressLine1,
    postal_code: input.postalCode,
    city: input.city,
    country: input.country,
    notes: input.notes,
  };
  const query = input.id
    ? sb
        .from("marketplace_binder_clients")
        .update(values)
        .eq("id", input.id)
        .eq("binder_id", binderId)
    : sb.from("marketplace_binder_clients").insert({ ...values, binder_id: binderId });
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("not_found");
  return clientView(data);
}

/** Le client d'un devis : un client existant DE CET ATELIER, ou une nouvelle fiche créée à la volée. */
async function resolveClientId(sb: Supa, binderId: string, input: QuoteInput): Promise<string> {
  if (input.clientId) {
    const { data } = await sb
      .from("marketplace_binder_clients")
      .select("id")
      .eq("id", input.clientId)
      .eq("binder_id", binderId)
      .maybeSingle();
    if (!data) throw new BinderQuotesError("not_found");
    return data.id;
  }
  const created = await saveClient(sb, binderId, { id: null, ...input.client, notes: null });
  return created.id;
}

/** L'ouvrage d'un devis : un ouvrage DE CET ATELIER, ou une erreur — jamais celui d'un autre. */
async function assertOwnWork(
  sb: Supa,
  binderId: string,
  workId: string | null | undefined,
): Promise<string | null> {
  if (!workId) return null;
  const { data, error } = await sb
    .from("marketplace_binder_works")
    .select("id")
    .eq("id", workId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("invalid_input");
  return data.id;
}

/** La provenance métier d'une prestation de l'atelier : les deux ensemble, ou aucune. */
type Provenance = { reference_version: string; reference_operation_key: string };

/**
 * Chaque prestation citée par une ligne doit être CELLE DE L'ATELIER. Renvoie la provenance de
 * chacune : elle vient de la base, jamais du navigateur (la ligne de devis n'a aucun champ pour la dire).
 */
async function assertOwnServices(
  sb: Supa,
  binderId: string,
  input: QuoteInput,
): Promise<Map<string, Provenance>> {
  const provenance = new Map<string, Provenance>();
  const ids = [
    ...new Set(input.lines.map((l) => l.serviceId).filter((id): id is string => Boolean(id))),
  ];
  if (ids.length === 0) return provenance;
  const { data, error } = await sb
    .from("marketplace_binder_services")
    .select("id, reference_version, reference_operation_key")
    .eq("binder_id", binderId)
    .in("id", ids);
  if (error) throw new BinderQuotesError("failed");
  if ((data ?? []).length !== ids.length) throw new BinderQuotesError("invalid_input");
  for (const row of data ?? []) {
    if (row.reference_version && row.reference_operation_key) {
      provenance.set(row.id, {
        reference_version: row.reference_version,
        reference_operation_key: row.reference_operation_key,
      });
    }
  }
  return provenance;
}

/**
 * Recopie la provenance sur les lignes issues d'une prestation liée au référentiel — À LA CRÉATION de la
 * ligne. Libellé, unité, quantité et prix restent des snapshots : une évolution du référentiel ou du
 * catalogue ne modifie jamais un devis. Une ligne libre, ou d'une prestation personnelle, n'a aucune clé
 * de plus : ses clés restent exactement celles d'avant (`QUOTE_ITEM_ROW_KEYS`).
 */
async function referenceProvenance(input: QuoteInput): Promise<Map<number, Provenance>> {
  const { findReferenceOperation, isImportable } = await import("@/marketplace/reference");
  const result = new Map<number, Provenance>();
  for (const [position, line] of input.lines.entries()) {
    if (line.serviceId) continue; // La base est la seule source de provenance des prestations d'atelier.
    if (!line.referenceVersion && !line.referenceOperationKey) continue;
    if (!line.referenceVersion || !line.referenceOperationKey)
      throw new BinderQuotesError("invalid_input");
    const found = await findReferenceOperation(line.referenceVersion, line.referenceOperationKey);
    if (!found || !isImportable(found.operation)) throw new BinderQuotesError("invalid_input");
    result.set(position, {
      reference_version: line.referenceVersion,
      reference_operation_key: line.referenceOperationKey,
    });
  }
  return result;
}

function withProvenance<T extends { service_id: string | null }>(
  items: T[],
  provenance: Map<string, Provenance>,
  references: Map<number, Provenance>,
): (T | (T & Provenance))[] {
  return items.map((item, index) => {
    const p = item.service_id ? provenance.get(item.service_id) : references.get(index);
    return p ? { ...item, ...p } : item;
  });
}

// ---------------------------------------------------------------------------
// Devis
// ---------------------------------------------------------------------------

async function loadQuoteRow(
  sb: Supa,
  binderId: string,
  quoteId: string,
): Promise<QuoteDbRow | null> {
  const { data, error } = await sb
    .from("marketplace_binder_quotes")
    .select("*")
    .eq("id", quoteId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  return data ? asQuoteRow(data) : null;
}

async function loadQuotePhotos(sb: Supa, binderId: string, quoteId: string): Promise<PhotoDbRow[]> {
  const { data, error } = await sb
    .from("marketplace_binder_quote_item_photos")
    .select("id, line_key, storage_path, caption, include_in_pdf, position")
    .eq("quote_id", quoteId)
    .eq("binder_id", binderId)
    .order("position");
  if (error) throw new BinderQuotesError("failed");
  return Promise.all(
    (data ?? []).map(async (photo) => {
      const { data: signed, error: signError } = await sb.storage
        .from(QUOTE_OPERATION_PHOTOS_BUCKET)
        .createSignedUrl(photo.storage_path, 3600);
      if (signError || !signed?.signedUrl) throw new BinderQuotesError("failed");
      return { ...photo, url: signed.signedUrl };
    }),
  );
}

export async function getQuote(sb: Supa, binderId: string, quoteId: string): Promise<DocumentView> {
  const row = await loadQuoteRow(sb, binderId, quoteId);
  if (!row) throw new BinderQuotesError("not_found");
  const [items, invoice, photos] = await Promise.all([
    sb
      .from("marketplace_binder_quote_items")
      .select("*")
      .eq("quote_id", quoteId)
      .eq("binder_id", binderId)
      .order("position"),
    // Un devis peut avoir une facture d'acompte et une facture de solde.
    sb
      .from("marketplace_binder_invoices")
      .select("id, invoice_number, invoice_kind")
      .eq("quote_id", quoteId)
      .eq("binder_id", binderId),
    loadQuotePhotos(sb, binderId, quoteId),
  ]);
  if (items.error) throw new BinderQuotesError("failed");
  if (invoice.error) throw new BinderQuotesError("failed");
  const invoices = invoice.data ?? [];
  const final = invoices.find((i) => (i.invoice_kind ?? "standard") === "standard") ?? null;
  const deposit = invoices.find((i) => i.invoice_kind === "deposit") ?? null;
  return signIssuerLogo(
    sb,
    quoteView(row, asItemRows(items.data ?? []), final, photos, deposit),
  );
}

async function signIssuerLogo<T extends Pick<DocumentView, "issuer">>(
  sb: Supa,
  document: T,
): Promise<T> {
  if (!document.issuer.logoStoragePath) return document;
  const { data } = await sb.storage
    .from(DOCUMENT_LOGOS_BUCKET)
    .createSignedUrl(document.issuer.logoStoragePath, 3600);
  return {
    ...document,
    issuer: { ...document.issuer, logoUrl: data?.signedUrl ?? null },
  };
}

/** Une ligne de brouillon de CET atelier peut-elle recevoir une photo de plus ? Renvoie sa position. */
async function nextQuotePhotoPosition(
  sb: Supa,
  binderId: string,
  quoteId: string,
  lineKey: string,
): Promise<number> {
  const quote = await loadQuoteRow(sb, binderId, quoteId);
  if (!quote) throw new BinderQuotesError("not_found");
  if (quote.status !== "draft") throw new BinderQuotesError("conflict");
  const [{ data: item, error: itemError }, { data: existing, error: countError }] =
    await Promise.all([
      sb
        .from("marketplace_binder_quote_items")
        .select("id")
        .eq("quote_id", quoteId)
        .eq("binder_id", binderId)
        .eq("line_key", lineKey)
        .maybeSingle(),
      sb
        .from("marketplace_binder_quote_item_photos")
        .select("id")
        .eq("quote_id", quoteId)
        .eq("binder_id", binderId)
        .eq("line_key", lineKey),
    ]);
  if (itemError || countError) throw new BinderQuotesError("failed");
  if (!item) throw new BinderQuotesError("not_found");
  if ((existing ?? []).length >= QUOTE_OPERATION_PHOTO_MAX_PER_LINE)
    throw new BinderQuotesError("invalid_input");
  return (existing ?? []).length + 1;
}

/** Le fichier est déjà dans le bucket : on l'inscrit sur la ligne, ou on le retire si l'inscription échoue. */
async function insertQuoteItemPhoto(
  sb: Supa,
  binderId: string,
  row: {
    quoteId: string;
    lineKey: string;
    storagePath: string;
    caption: string | null;
    includeInPdf: boolean;
    position: number;
  },
) {
  const { data, error } = await sb
    .from("marketplace_binder_quote_item_photos")
    .insert({
      binder_id: binderId,
      quote_id: row.quoteId,
      line_key: row.lineKey,
      storage_path: row.storagePath,
      caption: row.caption,
      include_in_pdf: row.includeInPdf,
      position: row.position,
    })
    .select("id")
    .single();
  if (error || !data) {
    await sb.storage.from(QUOTE_OPERATION_PHOTOS_BUCKET).remove([row.storagePath]);
    throw new BinderQuotesError("failed");
  }
  return { id: data.id };
}

export async function uploadQuoteItemPhoto(
  sb: Supa,
  binderId: string,
  input: {
    quoteId: string;
    lineKey: string;
    filename: string;
    mimeType: QuoteOperationPhotoMime;
    imageBase64: string;
    caption: string | null;
    includeInPdf: boolean;
  },
) {
  const position = await nextQuotePhotoPosition(sb, binderId, input.quoteId, input.lineKey);
  if (!QUOTE_OPERATION_PHOTO_MIME_TYPES.includes(input.mimeType))
    throw new BinderQuotesError("invalid_input");
  const bytes = Buffer.from(input.imageBase64, "base64");
  if (bytes.length === 0 || bytes.length > QUOTE_OPERATION_PHOTO_MAX_BYTES)
    throw new BinderQuotesError("invalid_input");
  if (isCmykJpeg(bytes)) throw new BinderQuotesError("image_cmyk");
  const extension = input.mimeType === "image/png" ? "png" : "jpg";
  const storagePath = `${binderId}/${input.quoteId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await sb.storage
    .from(QUOTE_OPERATION_PHOTOS_BUCKET)
    .upload(storagePath, bytes, { contentType: input.mimeType, upsert: false });
  if (uploadError) throw new BinderQuotesError("failed");
  return insertQuoteItemPhoto(sb, binderId, { ...input, storagePath, position });
}

/**
 * Reprend un exemple de la bibliothèque sur une ligne de devis. Le fichier est COPIÉ :
 * le devis garde sa photo même si l'atelier retire ensuite l'exemple de sa bibliothèque.
 */
/** Une photo rangée avant le refus au téléversement ne doit pas disparaître d'un nouveau document. */
async function assertPrintablePhoto(sb: Supa, storagePath: string) {
  if (storagePath.endsWith(".png")) return;
  const { data, error } = await sb.storage.from(QUOTE_OPERATION_PHOTOS_BUCKET).download(storagePath);
  if (error || !data) throw new BinderQuotesError("failed");
  if (isCmykJpeg(new Uint8Array(await data.arrayBuffer()))) throw new BinderQuotesError("image_cmyk");
}

export async function attachOperationPhotoToQuoteItem(
  sb: Supa,
  binderId: string,
  input: {
    quoteId: string;
    lineKey: string;
    photoId: string;
    caption: string | null;
    includeInPdf: boolean;
  },
) {
  const position = await nextQuotePhotoPosition(sb, binderId, input.quoteId, input.lineKey);
  const { data: source, error } = await sb
    .from("marketplace_binder_operation_photos")
    .select("id, storage_path")
    .eq("id", input.photoId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!source) throw new BinderQuotesError("not_found");
  if (input.includeInPdf) await assertPrintablePhoto(sb, source.storage_path);
  const extension = source.storage_path.endsWith(".png") ? "png" : "jpg";
  const storagePath = `${binderId}/${input.quoteId}/${crypto.randomUUID()}.${extension}`;
  const { error: copyError } = await sb.storage
    .from(QUOTE_OPERATION_PHOTOS_BUCKET)
    .copy(source.storage_path, storagePath);
  if (copyError) throw new BinderQuotesError("failed");
  return insertQuoteItemPhoto(sb, binderId, { ...input, storagePath, position });
}

/** Chaque duplication conserve les photos du document, jamais celles du catalogue actuel. */
export async function duplicateQuote(
  sb: Supa,
  binderId: string,
  quoteId: string,
  today: string,
): Promise<DocumentView> {
  const source = await getQuote(sb, binderId, quoteId);
  const { data: photos, error: photoError } = await sb
    .from("marketplace_binder_quote_item_photos")
    .select("line_key, storage_path, caption, include_in_pdf, position")
    .eq("quote_id", quoteId)
    .eq("binder_id", binderId)
    .order("position");
  if (photoError) throw new BinderQuotesError("failed");
  const input = duplicateQuoteInput(source);
  const lineKeys = new Map(
    source.items.map((item, index) => [item.lineKey, input.lines[index].lineKey]),
  );
  const copy = await createQuote(sb, binderId, input, today);
  const copiedPaths: string[] = [];
  try {
    for (const photo of photos ?? []) {
      const lineKey = lineKeys.get(photo.line_key);
      // Une ancienne photo sans ligne correspondante ne fait pas partie du document.
      if (!lineKey) continue;
      if (photo.include_in_pdf) await assertPrintablePhoto(sb, photo.storage_path);
      const extension = photo.storage_path.endsWith(".png") ? "png" : "jpg";
      const storagePath = `${binderId}/${copy.id}/${crypto.randomUUID()}.${extension}`;
      const { error } = await sb.storage
        .from(QUOTE_OPERATION_PHOTOS_BUCKET)
        .copy(photo.storage_path, storagePath);
      if (error) throw new BinderQuotesError("failed");
      copiedPaths.push(storagePath);
      await insertQuoteItemPhoto(sb, binderId, {
        quoteId: copy.id,
        lineKey,
        storagePath,
        caption: photo.caption,
        includeInPdf: photo.include_in_pdf,
        position: photo.position,
      });
    }
    return await getQuote(sb, binderId, copy.id);
  } catch (error) {
    // Annuler uniquement le brouillon créé par cet appel ; jamais le devis d'origine.
    // La suppression du parent entraîne celle des lignes et photos par les FK CASCADE.
    const { data: removed, error: rollbackError } = await sb
      .from("marketplace_binder_quotes")
      .delete()
      .eq("id", copy.id)
      .eq("binder_id", binderId)
      .eq("status", "draft")
      .select("id")
      .maybeSingle();
    if (!rollbackError && removed && copiedPaths.length)
      await sb.storage.from(QUOTE_OPERATION_PHOTOS_BUCKET).remove(copiedPaths);
    throw error;
  }
}

export async function deleteQuoteItemPhoto(
  sb: Supa,
  binderId: string,
  photoId: string,
): Promise<void> {
  const { data: photo, error } = await sb
    .from("marketplace_binder_quote_item_photos")
    .select("id, quote_id, storage_path")
    .eq("id", photoId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!photo) throw new BinderQuotesError("not_found");
  const quote = await loadQuoteRow(sb, binderId, photo.quote_id);
  if (!quote) throw new BinderQuotesError("not_found");
  if (quote.status !== "draft") throw new BinderQuotesError("conflict");
  const { error: removeError } = await sb.storage
    .from(QUOTE_OPERATION_PHOTOS_BUCKET)
    .remove([photo.storage_path]);
  if (removeError) throw new BinderQuotesError("failed");
  const { error: deleteError } = await sb
    .from("marketplace_binder_quote_item_photos")
    .delete()
    .eq("id", photoId)
    .eq("binder_id", binderId);
  if (deleteError) throw new BinderQuotesError("failed");
}

export async function listQuotes(sb: Supa, binderId: string): Promise<DocumentSummary[]> {
  const { data, error } = await sb
    .from("marketplace_binder_quotes")
    .select(
      "id, work_id, quote_number, status, issue_date, valid_until, client_name, book_title, total_ttc_cents, currency",
    )
    .eq("binder_id", binderId)
    .order("created_at", { ascending: false });
  if (error) throw new BinderQuotesError("failed");
  return (data ?? []).map((row) => ({
    kind: "quote" as const,
    id: row.id,
    workId: row.work_id,
    number: row.quote_number,
    status: row.status,
    issueDate: row.issue_date,
    validUntil: row.valid_until,
    clientName: row.client_name,
    bookTitle: row.book_title,
    totalTtcCents: row.total_ttc_cents,
    currency: row.currency,
  }));
}

/**
 * Crée un devis : le serveur recalcule tout, attribue le numéro (dans la même
 * transaction que l'écriture des lignes) et renvoie le document tel qu'enregistré.
 */
export async function createQuote(
  sb: Supa,
  binderId: string,
  input: QuoteInput,
  today: string,
): Promise<DocumentView> {
  const profile = await loadBillingProfile(sb, binderId);
  const provenance = await assertOwnServices(sb, binderId, input);
  const references = await referenceProvenance(input);
  const workId = await assertOwnWork(sb, binderId, input.workId);
  // Le profil est contrôlé AVANT d'écrire quoi que ce soit (pas de fiche client créée pour rien).
  try {
    buildQuoteRows({ input, profile, issueDate: today, clientId: null });
  } catch (error) {
    fromQuoteError(error);
  }
  const clientId = await resolveClientId(sb, binderId, input);
  const { quote, items } = buildQuoteRows({ input, profile, issueDate: today, clientId });

  // `work_id` n'est PAS une clé du devis calculé (QUOTE_ROW_KEYS) : c'est une référence, ajoutée ici
  // seulement quand elle existe. La fonction SQL la stocke sans changement (jsonb_populate_record).
  const { data, error } = await sb.rpc("marketplace_binder_create_quote", {
    p_binder_id: binderId,
    p_quote: asJson(workId ? { ...quote, work_id: workId } : quote),
    p_items: asJson(withProvenance(items, provenance, references)),
  });
  if (error || !data) throw new BinderQuotesError("failed");
  return getQuote(sb, binderId, data as string);
}

/** Modifie un devis BROUILLON (le numéro, la date et le statut ne changent pas). */
export async function updateQuote(
  sb: Supa,
  binderId: string,
  quoteId: string,
  input: QuoteInput,
): Promise<DocumentView> {
  const existing = await loadQuoteRow(sb, binderId, quoteId);
  if (!existing) throw new BinderQuotesError("not_found");
  if (existing.status !== "draft") throw new BinderQuotesError("conflict");

  const profile = await loadBillingProfile(sb, binderId);
  const provenance = await assertOwnServices(sb, binderId, input);
  const references = await referenceProvenance(input);
  const clientId = await resolveClientId(sb, binderId, input);
  const { data: currentPhotos, error: photoError } = await sb
    .from("marketplace_binder_quote_item_photos")
    .select("line_key, storage_path")
    .eq("quote_id", quoteId)
    .eq("binder_id", binderId);
  if (photoError) throw new BinderQuotesError("failed");
  const retainedLineKeys = new Set(input.lines.map((line) => line.lineKey));
  const removedPhotoPaths = (currentPhotos ?? [])
    .filter((photo) => !retainedLineKeys.has(photo.line_key))
    .map((photo) => photo.storage_path);
  let built;
  try {
    // La date d'émission reste celle du devis ; la validité repart d'elle.
    built = buildQuoteRows({ input, profile, issueDate: existing.issue_date, clientId });
  } catch (error) {
    return fromQuoteError(error);
  }
  const { error } = await sb.rpc("marketplace_binder_update_quote", {
    p_binder_id: binderId,
    p_quote_id: quoteId,
    p_quote: asJson(built.quote),
    p_items: asJson(withProvenance(built.items, provenance, references)),
  });
  if (error) {
    if (String(error.message).includes("quote_not_editable"))
      throw new BinderQuotesError("conflict");
    if (String(error.message).includes("quote_not_found")) throw new BinderQuotesError("not_found");
    throw new BinderQuotesError("failed");
  }
  if (removedPhotoPaths.length > 0) {
    // La transaction a déjà retiré les métadonnées devenues orphelines. Le
    // nettoyage du bucket est sans effet sur le document si Storage est
    // momentanément indisponible ; une reprise d'entretien pourra le rejouer.
    await sb.storage.from(QUOTE_OPERATION_PHOTOS_BUCKET).remove(removedPhotoPaths);
  }
  return getQuote(sb, binderId, quoteId);
}

export async function setQuoteStatus(
  sb: Supa,
  binderId: string,
  quoteId: string,
  to: string,
): Promise<DocumentView> {
  if (!isQuoteStatus(to)) throw new BinderQuotesError("invalid_input");
  const row = await loadQuoteRow(sb, binderId, quoteId);
  if (!row) throw new BinderQuotesError("not_found");
  const from = row.status as QuoteStatus;
  if (!canTransition(from, to)) throw new BinderQuotesError("conflict");
  // Garde optimiste : le changement n'a lieu que si le statut est encore celui qu'on vient de lire.
  const { data, error } = await sb
    .from("marketplace_binder_quotes")
    .update({ status: to })
    .eq("id", quoteId)
    .eq("binder_id", binderId)
    .eq("status", from)
    .select("id")
    .maybeSingle();
  // Un devis client propre du circuit externe ne s'accepte que par un accord référencé (audit #53, C2).
  if (error && String(error.message).includes("own_agreement_required"))
    throw new BinderQuotesError("agreement_required");
  if (error) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("conflict");
  return getQuote(sb, binderId, quoteId);
}

// ---------------------------------------------------------------------------
// Factures
// ---------------------------------------------------------------------------

/**
 * Devis accepté → facture, sans ressaisie. La facture exige l'identité complète de
 * l'atelier (adresse, SIRET, TVA ou mention de franchise) ; elle reprend le devis
 * tel qu'il est, avec l'identité de l'émetteur À CETTE DATE.
 */
/** Données communes d'un brouillon de facture (solde ou acompte) tirées du devis accepté et du profil. */
async function invoiceDraftFromQuote(sb: Supa, binderId: string, quoteId: string, today: string) {
  const quote = await loadQuoteRow(sb, binderId, quoteId);
  if (!quote) throw new BinderQuotesError("not_found");
  if (quote.status !== "accepted") throw new BinderQuotesError("conflict");

  const profile = await loadBillingProfile(sb, binderId);
  // Le devis a pu naître en franchise SANS mention (profil complété depuis) : ce qui sera figé dans la
  // facture est la mention effective — celle du devis si elle existe, sinon celle du profil.
  const vatMention = effectiveVatMention(quote.vat_mention, profile.vatMention, quote.vat_regime);
  const due = new Date(`${today}T12:00:00Z`);
  due.setUTCDate(due.getUTCDate() + (profile.paymentDelayDays ?? 0));
  // Nature de la facture déduite des lignes du devis (mixte si biens et services) ; modifiable en brouillon.
  const { data: natures, error: naturesError } = await sb
    .from("marketplace_binder_quote_items")
    .select("operation_nature")
    .eq("quote_id", quoteId)
    .eq("binder_id", binderId);
  if (naturesError) throw new BinderQuotesError("failed");
  return asJson({
    issue_date: today,
    service_date: null,
    due_date: due.toISOString().slice(0, 10),
    operation_nature: invoiceNatureOf((natures ?? []).map((row) => row.operation_nature as LineNature | null)),
    client_type: null,
    issuer: issuerOf(profile),
    vat_mention: vatMention,
    payment_terms: profile.paymentTerms,
    early_payment_discount_terms: profile.earlyPaymentDiscountTerms,
    late_penalty_terms: profile.latePenaltyTerms,
    notes: profile.invoiceNotes,
  });
}

/**
 * Facture de solde. Si une facture d'acompte a été émise pour ce devis, la base la déduit : la facture
 * enregistre alors ce qui reste dû (voir migration 20261216100000).
 */
export async function convertQuoteToInvoice(
  sb: Supa,
  binderId: string,
  quoteId: string,
  today: string,
): Promise<DocumentView> {
  const draft = await invoiceDraftFromQuote(sb, binderId, quoteId, today);
  const { data, error } = await sb.rpc("marketplace_binder_create_invoice_draft", {
    p_binder_id: binderId,
    p_quote_id: quoteId,
    p_draft: draft,
  });
  if (error || !data) {
    const message = String(error?.message ?? "");
    if (message.includes("quote_not_found")) throw new BinderQuotesError("not_found");
    if (message.includes("deposit_invoice_pending")) throw new BinderQuotesError("deposit_invoice_pending");
    if (message.includes("quote_not_accepted") || message.includes("quote_already_invoiced"))
      throw new BinderQuotesError("conflict");
    throw new BinderQuotesError("failed");
  }
  return getInvoice(sb, binderId, data as string);
}

/** Facture d'acompte : le montant est l'acompte du devis accepté, ventilé par taux de TVA par la base. */
export async function createDepositInvoice(
  sb: Supa,
  binderId: string,
  quoteId: string,
  today: string,
): Promise<DocumentView> {
  const draft = await invoiceDraftFromQuote(sb, binderId, quoteId, today);
  const { data, error } = await sb.rpc("marketplace_binder_create_deposit_invoice_draft", {
    p_binder_id: binderId,
    p_quote_id: quoteId,
    p_draft: draft,
  });
  if (error || !data) {
    const message = String(error?.message ?? "");
    if (message.includes("quote_not_found")) throw new BinderQuotesError("not_found");
    if (message.includes("quote_not_accepted") || message.includes("quote_has_no_deposit") || message.includes("final_invoice_exists"))
      throw new BinderQuotesError("conflict");
    throw new BinderQuotesError("failed");
  }
  return getInvoice(sb, binderId, data as string);
}

/** Supprime un brouillon de facture d'acompte (jamais une facture émise). Renvoie l'id du devis. */
export async function discardDepositInvoiceDraft(sb: Supa, binderId: string, invoiceId: string): Promise<string> {
  const { data: row, error } = await sb
    .from("marketplace_binder_invoices")
    .select("quote_id, invoice_kind, status")
    .eq("id", invoiceId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!row) throw new BinderQuotesError("not_found");
  if (row.invoice_kind !== "deposit" || row.status !== "draft") throw new BinderQuotesError("conflict");
  const { data, error: rpcError } = await sb.rpc("marketplace_binder_discard_deposit_invoice_draft", {
    p_binder_id: binderId,
    p_invoice_id: invoiceId,
  });
  if (rpcError) throw new BinderQuotesError("failed");
  if (!data) throw new BinderQuotesError("conflict");
  return row.quote_id;
}

const draftPayload = (
  input: InvoiceDraftInput,
  issuer: ReturnType<typeof issuerOf>,
  vatMention: string | null,
) => ({
  // Date provisoire du brouillon : la base impose la date du jour à l'émission, quelle que soit la saisie.
  issue_date: todayInParis(),
  service_date: input.serviceDate,
  due_date: input.dueDate,
  operation_nature: input.operationNature,
  client_type: input.clientType,
  client_name: input.clientName,
  client_legal_name: input.clientLegalName,
  client_email: input.clientEmail,
  client_phone: input.clientPhone,
  client_address_line1: input.clientAddressLine1,
  client_postal_code: input.clientPostalCode,
  client_city: input.clientCity,
  client_country: input.clientCountry,
  client_billing_address_line1: input.clientBillingAddressLine1,
  client_billing_postal_code: input.clientBillingPostalCode,
  client_billing_city: input.clientBillingCity,
  client_billing_country: input.clientBillingCountry,
  client_siren: input.clientSiren,
  client_vat_number: input.clientVatNumber,
  client_purchase_order_number: input.clientPurchaseOrderNumber,
  client_public_service_code: input.clientPublicServiceCode,
  client_public_commitment_number: input.clientPublicCommitmentNumber,
  delivery_address_line1: input.deliveryAddressLine1,
  delivery_postal_code: input.deliveryPostalCode,
  delivery_city: input.deliveryCity,
  delivery_country: input.deliveryCountry,
  issuer,
  vat_mention: vatMention,
  payment_terms: input.paymentTerms,
  early_payment_discount_terms: input.earlyPaymentDiscountTerms,
  late_penalty_terms: input.latePenaltyTerms,
  notes: input.notes,
});

export async function updateInvoiceDraft(
  sb: Supa,
  binderId: string,
  invoiceId: string,
  input: InvoiceDraftInput,
): Promise<DocumentView> {
  const current = await getInvoice(sb, binderId, invoiceId);
  if (current.status !== "draft") {
    // Une facture émise ne se modifie plus : la tentative est refusée et datée au journal de l'atelier.
    await recordModificationRefused(sb, binderIssuer(binderId),
      { action: "update_invoice_draft", document_id: invoiceId, reason: "invoice_not_draft" }, null);
    throw new BinderQuotesError("conflict");
  }
  const profile = await loadBillingProfile(sb, binderId);
  const vatMention = effectiveVatMention(current.vatMention, profile.vatMention, current.vatRegime);
  const { error } = await sb.rpc("marketplace_binder_update_invoice_draft", {
    p_binder_id: binderId,
    p_invoice_id: invoiceId,
    p_draft: asJson(draftPayload(input, issuerOf(profile), vatMention)),
  });
  if (error) {
    if (String(error.message).includes("invoice_draft_not_found"))
      throw new BinderQuotesError("conflict");
    throw new BinderQuotesError("failed");
  }
  return getInvoice(sb, binderId, invoiceId);
}

function issueCandidate(doc: DocumentView): InvoiceIssueCandidate {
  const compliance = doc.invoiceCompliance;
  if (!compliance) throw new BinderQuotesError("invalid_input");
  return {
    status: doc.status as InvoiceIssueCandidate["status"],
    // La facture prendra la date du jour : c'est elle qui sert au contrôle de l'échéance.
    issueDate: todayInParis(),
    serviceDate: compliance.serviceDate,
    dueDate: compliance.dueDate,
    operationNature: compliance.operationNature,
    issuer: doc.issuer,
    buyer: {
      type: compliance.clientType,
      name: doc.client.name,
      legalName: compliance.clientLegalName,
      email: doc.client.email,
      phone: doc.client.phone,
      addressLine1: doc.client.addressLine1,
      postalCode: doc.client.postalCode,
      city: doc.client.city,
      country: doc.client.country,
      billingAddressLine1: compliance.billingAddressLine1,
      billingPostalCode: compliance.billingPostalCode,
      billingCity: compliance.billingCity,
      billingCountry: compliance.billingCountry,
      siren: compliance.clientSiren,
      vatNumber: compliance.clientVatNumber,
      purchaseOrderNumber: compliance.purchaseOrderNumber,
      publicServiceCode: compliance.publicServiceCode,
      publicCommitmentNumber: compliance.publicCommitmentNumber,
    },
    vatRegime: doc.vatRegime,
    vatMention: doc.vatMention,
    paymentTerms: doc.paymentTerms,
    earlyPaymentDiscountTerms: compliance.earlyPaymentDiscountTerms,
    latePenaltyTerms: compliance.latePenaltyTerms,
    items: doc.items.map((item) => ({
      label: item.label,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      vatRateBps: item.vatRateBps,
    })),
  };
}

export const ISSUE_REFUSED_WITHOUT_DETAIL =
  "Une mention obligatoire manque ou n'est pas valide. Vérifiez le profil atelier (SIREN, SIRET, adresse, régime de TVA) et la fiche du client";

export async function issueInvoice(
  sb: Supa,
  binderId: string,
  invoiceId: string,
): Promise<DocumentView> {
  const current = await getInvoice(sb, binderId, invoiceId);
  if (current.status !== "draft") return current;
  const result = validateInvoiceForIssue(issueCandidate(current));
  if (!result.valid) throw new BinderQuotesError("profile_incomplete", result.missing);
  const { error } = await sb.rpc("marketplace_binder_issue_invoice", {
    p_binder_id: binderId,
    p_invoice_id: invoiceId,
    p_legal_mentions: asJson(result.legalMentions),
  });
  if (error) {
    const message = String(error.message);
    // L'identité vendeur figée à l'accord ne correspond pas : jamais une erreur générique (audit #53, C1).
    if (message.includes("seller_identity_completion_required"))
      throw new BinderQuotesError("seller_identity_completion_required");
    if (message.includes("invoice_seller_changed")) throw new BinderQuotesError("seller_changed");
    // La base a refusé alors que le contrôle de l'écran était passé : on le dit, jamais une liste vide.
    throw new BinderQuotesError(
      message.includes("invoice_incomplete") ? "profile_incomplete" : "failed",
      result.missing.length ? result.missing : [ISSUE_REFUSED_WITHOUT_DETAIL],
    );
  }
  return getInvoice(sb, binderId, invoiceId);
}

export async function getInvoice(
  sb: Supa,
  binderId: string,
  invoiceId: string,
): Promise<DocumentView> {
  const { data: row, error } = await sb
    .from("marketplace_binder_invoices")
    .select("*")
    .eq("id", invoiceId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!row) throw new BinderQuotesError("not_found");
  const [items, quote, photos, creditNote, onlinePayment] = await Promise.all([
    sb
      .from("marketplace_binder_invoice_items")
      .select("*")
      .eq("invoice_id", invoiceId)
      .eq("binder_id", binderId)
      .order("position"),
    sb
      .from("marketplace_binder_quotes")
      .select("id, quote_number")
      .eq("id", row.quote_id)
      .eq("binder_id", binderId)
      .maybeSingle(),
    loadQuotePhotos(sb, binderId, row.quote_id),
    sb
      .from("marketplace_binder_credit_notes")
      .select("id, credit_note_number, issue_date, total_ttc_cents")
      .eq("invoice_id", invoiceId)
      .eq("binder_id", binderId)
      .order("created_at"),
    sb.from("marketplace_workshop_online_payments").select("id")
      .eq("invoice_id", invoiceId).eq("binder_id", binderId).maybeSingle(),
  ]);
  if (items.error) throw new BinderQuotesError("failed");
  if (creditNote.error) throw new BinderQuotesError("failed");
  if (onlinePayment.error) throw new BinderQuotesError("failed");
  const notes = creditNote.data ?? [];
  const full =
    notes.reduce((total, note) => total + note.total_ttc_cents, 0) >= row.total_ttc_cents
      ? (notes[notes.length - 1] ?? null)
      : null;
  let depositInvoice: DepositInvoiceDbRow | null = null;
  if (row.deposit_invoice_id) {
    const deposit = await sb
      .from("marketplace_binder_invoices")
      .select("id, invoice_number, issue_date, total_ht_cents, total_vat_cents, total_ttc_cents, vat_breakdown")
      .eq("id", row.deposit_invoice_id)
      .eq("binder_id", binderId)
      .maybeSingle();
    if (deposit.error || !deposit.data) throw new BinderQuotesError("failed");
    depositInvoice = deposit.data as unknown as DepositInvoiceDbRow;
  }
  const view = invoiceView(
    asInvoiceRow(row),
    asItemRows(items.data ?? []),
    quote.data ?? null,
    photos,
    full,
    depositInvoice,
  );
  if (view.invoiceKind === "deposit") {
    const final = await sb
      .from("marketplace_binder_invoices")
      .select("id, invoice_number")
      .eq("deposit_invoice_id", invoiceId)
      .eq("binder_id", binderId)
      .maybeSingle();
    if (final.error) throw new BinderQuotesError("failed");
    view.depositDeductedBy = final.data ? { invoiceId: final.data.id, number: final.data.invoice_number } : null;
  }
  if (view.payment && onlinePayment.data) {
    view.payment.declaredExternal = false;
    view.payment.processedByStripe = true;
  }
  view.creditNotes = notes.map((note) => ({
    id: note.id,
    number: note.credit_note_number,
    issueDate: note.issue_date,
    totalTtcCents: note.total_ttc_cents,
  }));
  // Les plafonds restent calculés dans la transaction d'émission, indépendamment de l'aperçu.
  const limits = await sb.rpc("marketplace_binder_credit_limits", {
    p_binder_id: binderId,
    p_invoice_id: invoiceId,
  });
  if (limits.error) throw new BinderQuotesError("failed");
  view.creditLimits = (limits.data ?? []).map((line) => ({
    position: line.position,
    remainingHtCents: line.remaining_ht_cents,
  }));
  return signIssuerLogo(sb, view);
}

/** L'avoir et ses lignes sont immuables ; aucun profil ni catalogue courant n'est consulté. */
export async function getCreditNote(
  sb: Supa,
  binderId: string,
  creditId: string,
): Promise<CreditNoteDocumentView> {
  const { data: credit, error } = await sb
    .from("marketplace_binder_credit_notes")
    .select("*")
    .eq("id", creditId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  if (!credit) throw new BinderQuotesError("not_found");
  const [invoice, items] = await Promise.all([
    getInvoice(sb, binderId, credit.invoice_id),
    sb
      .from("marketplace_binder_credit_note_items")
      .select("*")
      .eq("credit_note_id", credit.id)
      .eq("binder_id", binderId)
      .order("position"),
  ]);
  if (items.error) throw new BinderQuotesError("failed");
  const client = credit.client as Record<string, Json>;
  const text = (key: string) => (typeof client[key] === "string" ? (client[key] as string) : null);
  return signIssuerLogo(sb, {
    ...invoice,
    kind: "credit_note",
    id: credit.id,
    number: credit.credit_note_number,
    issueDate: credit.issue_date,
    originalInvoice: { number: invoice.number, issueDate: invoice.issueDate },
    reason: credit.reason,
    createdAt: credit.created_at,
    currency: credit.currency,
    issuer: credit.issuer as unknown as DocumentView["issuer"],
    client: {
      id: null,
      name: text("name") ?? "",
      email: null,
      phone: null,
      addressLine1: text("addressLine1"),
      postalCode: text("postalCode"),
      city: text("city"),
      country: text("country"),
    },
    invoiceCompliance: invoice.invoiceCompliance
      ? {
          ...invoice.invoiceCompliance,
          dueDate: null,
          clientLegalName: text("legalName"),
          billingAddressLine1: text("addressLine1"),
          billingPostalCode: text("postalCode"),
          billingCity: text("city"),
          billingCountry: text("country"),
          clientSiren: text("siren"),
          clientVatNumber: text("vatNumber"),
          legalMentions: credit.legal_mentions as string[],
        }
      : null,
    blocks: invoice.blocks,
    items: (items.data ?? []).map((item) => ({
      position: item.position,
      lineKey: `credit-${item.position}`,
      blockKey: invoice.items.find((line) => line.position === item.position)?.blockKey ?? "credit",
      serviceId: null,
      label: item.label,
      description: item.description,
      unit: item.unit,
      quantity: Number(item.quantity),
      unitPriceCents: item.unit_price_cents,
      catalogPriceCents: null,
      vatRateBps: item.vat_rate_bps,
      totalHtCents: item.total_ht_cents,
      photos: [],
    })),
    totalHtCents: credit.total_ht_cents,
    totalVatCents: credit.total_vat_cents,
    totalTtcCents: credit.total_ttc_cents,
    vatBreakdown: credit.vat_breakdown as unknown as DocumentView["vatBreakdown"],
    paymentTerms: null,
    notes: null,
    payment: null,
    creditNote: null,
    depositType: "NONE",
    depositValue: 0,
    depositCents: 0,
    balanceCents: 0,
    linkedQuoteId: null,
    linkedQuoteNumber: null,
    linkedInvoiceId: invoice.id,
    linkedInvoiceNumber: invoice.number,
  });
}

export async function createFullCreditNote(
  sb: Supa,
  binderId: string,
  invoiceId: string,
  today: string,
  reason: string,
) {
  if (!reason.trim()) throw new BinderQuotesError("invalid_input");
  const invoice = await getInvoice(sb, binderId, invoiceId);
  if (invoice.status !== "issued") throw new BinderQuotesError("conflict");
  const { data, error } = await sb.rpc("marketplace_binder_create_full_credit_note", {
    p_binder_id: binderId,
    p_invoice_id: invoiceId,
    p_issue_date: today,
    p_reason: reason.trim(),
  });
  if (error || !data) {
    const message = String(error?.message ?? "");
    if (message.includes("invoice_not_found")) throw new BinderQuotesError("not_found");
    if (message.includes("invoice_not_issued")) throw new BinderQuotesError("conflict");
    // Facture d'acompte déjà déduite d'une facture de solde : l'avoir se fait d'abord sur le solde.
    if (message.includes("deposit_invoice_deducted") || message.includes("deposit_credit_must_be_full"))
      throw new BinderQuotesError("conflict");
    throw new BinderQuotesError("failed");
  }
  return getInvoice(sb, binderId, invoiceId);
}

export async function listInvoices(sb: Supa, binderId: string): Promise<DocumentSummary[]> {
  const { data, error } = await sb
    .from("marketplace_binder_invoices")
    .select(
      "id, invoice_number, invoice_kind, status, issue_date, due_date, client_name, book_title, total_ttc_cents, currency, payment_status, amount_paid_cents, deposit_paid_cents",
    )
    .eq("binder_id", binderId)
    .order("created_at", { ascending: false });
  if (error) throw new BinderQuotesError("failed");
  const credits = await sb
    .from("marketplace_binder_credit_notes")
    .select("invoice_id, total_ttc_cents")
    .eq("binder_id", binderId);
  if (credits.error) throw new BinderQuotesError("failed");
  const credited = creditedByInvoice(credits.data ?? []);
  return (data ?? []).map((row) => ({
    kind: "invoice" as const,
    id: row.id,
    number: row.invoice_number ?? "Brouillon",
    // Une facture annulée par un avoir n'attend plus aucun paiement : elle ne se lit pas « Non payée ».
    status: invoiceListStatus(row, credited.get(row.id)),
    issueDate: row.issue_date,
    dueDate: row.due_date ?? null,
    validUntil: null,
    clientName: row.client_name,
    bookTitle: row.book_title,
    totalTtcCents: row.total_ttc_cents,
    remainingCents: Math.max(
      0,
      row.total_ttc_cents - Math.max(row.amount_paid_cents ?? 0, row.deposit_paid_cents ?? 0) - (credited.get(row.id) ?? 0),
    ),
    currency: row.currency,
    ...(row.invoice_kind === "deposit" ? { invoiceKind: "deposit" as const } : {}),
  }));
}
