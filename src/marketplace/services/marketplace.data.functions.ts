/**
 * Every marketplace read and write a browser can reach.
 *
 * Same shape as `src/build/services/admin.data.functions.ts`, deliberately:
 * TanStack server functions that first prove who the caller is with *their own*
 * RLS-scoped client, and only then use the service-role client. The
 * `marketplace_*` tables deny anon and authenticated outright, exactly like
 * `build_*`, so this file is the only way in — and it decides, per caller, how
 * much of a case is disclosed.
 */
import { isTestWorkshop } from "@/marketplace/binders/testWorkshop.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isClosableCaseStatus } from "@/marketplace/cases/closeCase";
import { CLOSE_CASE_REFUSALS, closeCase } from "@/marketplace/services/caseClosure.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { admin, assertAdmin, type Supa } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import { DEFAULT_WORKSHOP_ID, MARKETPLACE_CURRENCY, MAX_BINDERS_PER_CASE } from "@/marketplace/config";
import { canSendToBinders, isCaseStatus, type CaseStatus } from "@/marketplace/cases/state";
import { canSendCaseToBinders, defaultBinderSelection, planBinderSelection } from "@/marketplace/matching/selection";
import { rankBinders, type BinderMatchProfile } from "@/marketplace/matching/score";
import { caseDisclosure, canViewCase, type Viewer } from "@/marketplace/permissions";
import {
  decideClaim,
  extractAccessToken,
  verifiedEmailFromClaims,
} from "@/marketplace/cases/ownership";
import { triageMessages } from "@/marketplace/cases/triage";
import { disclosedSummary, type CaseLocale } from "@/marketplace/cases/dossierProjection";
import type { ProjectBrief } from "@/build/schema/brief";
import { suggestManagedPrice, validateManagedPrice, targetServicePriceCents, hasDerogation } from "@/marketplace/pricing/pricing.engine";
import { PRICING_POLICY } from "@/marketplace/pricing/pricing.rules";
import { depositCentsFor, pricingModeFor } from "@/marketplace/pricing/pricingMode";
import { applyBrandServicePricing } from "@/marketplace/pricing/brandPricing";
import { isMarketplaceBrand, marketplaceBrandConfig } from "@/marketplace/brand/brandConfig";
import { resolvePayout, structuralFamily, type CommercialTerm } from "@/marketplace/pricing/commercialTerms";
import { payoutsChangedSincePreview } from "@/marketplace/matching/payoutConfirmation";
import { draftServiceDescriptionForCase } from "@/marketplace/offers/serviceDescriptionDraft";
import { WORK_FAMILIES, type WorkFamilyKey } from "@/marketplace/pricing/catalog";
import { loadCustomerCommerce, NO_OPPE_COMMERCE } from "@/marketplace/services/customerCommerce.server";
import { publicCopy } from "@/build/pages/public/publicLocaleContext";
import { CASE_ANSWER_KEYS } from "@/marketplace/cases/caseProfile";
import { customerJourney } from "@/marketplace/shipping/customerJourney";
import { commercialOriginOf, workshopDirectMessaging } from "@/marketplace/cases/commercialOrigin";

/** zod needs a literal tuple; WORK_FAMILIES stays the one place the list is written. */
/**
 * Ce qu'un atelier lit de son offre : sa rémunération, son délai, son état. Jamais le prix de
 * vente au client ni la marge d'Oppe — ni à l'écran, ni dans la réponse du serveur.
 */
export const BINDER_OFFER_COLUMNS =
  "state, binder_payout_cents, currency, offered_at, expires_at, accepted_at, declined_at, selected_at, decline_reason_code, decline_reason_detail, service_description, lead_time_days";

const WORK_FAMILY_KEYS = WORK_FAMILIES.map((f) => f.key) as [WorkFamilyKey, ...WorkFamilyKey[]];
import {
  assignCaseOwner,
  buildCaseView,
  claimCasesByVerifiedEmail,
  loadCaseContext,
  reconcileCaseTriage,
  resolveCaseByAccessToken,
  signFirstCasePhoto,
} from "./caseRepository.server";
import { loadAggregates, loadBasePriceReferences, loadPricebook } from "./pricingRepository.server";
import { assertPricingOpen } from "./pricingGuards.server";
import {
  acceptBinderInvitation as acceptBinderInvitationForUser,
  acceptVerifiedEmailBinderInvitation,
  createBinderInvitation,
  findActiveBinderMembership,
  findPendingBinderInvitations,
  resolvePendingInvitationEmail,
} from "./binderMembership.server";
import { createPendingBinderWorkspace } from "./binderSelfRegistration.server";
import { getRequestHost } from "@tanstack/react-start/server";
import { resolveMarketplaceBrandForRequest } from "@/marketplace/brand/resolveRequestBrand.server";
import { isValidReferralSlug } from "@/marketplace/binders/referral";
import { unreadCountsByCase } from "./messaging.data.functions";
import { MESSAGE_AUDIENCES, readableAudiences } from "@/marketplace/messaging/audience";
import { suggestFromBasePrices } from "@/marketplace/pricing/basePriceSuggestion";
import { workshopCanWork } from "@/marketplace/binders/workshopStatus";


/** Ce que les fonctions « cœur » lisent du contexte authentifié : de quoi vérifier le rôle admin et tracer l'auteur. */
export type AdminCallContext = { supabase: Parameters<typeof assertAdmin>[0]; userId: string };

const BINDER_LIST_COLUMNS =
  "id, user_id, display_name, workshop_name, city, postal_code, bio, years_experience, training, avatar_path, status, capacity_slots, accepted_project_types, min_project_cents, max_project_cents, response_rate, rating_avg, rating_count, is_demo";

const CASE_LIST_COLUMNS =
  "id, dossier_id, reference, status, brand, manual_review_required, heritage_flag, declared_value_band, triage_flags, admin_notes, customer_user_id, pricing_status, customer_price_cents, binder_payout_cents, created_at";

/** States that mean a workshop currently has something on its bench. */
const BUSY_MATCH_STATES = ["offered", "accepted", "selected", "invited", "quoted"];

export const OFFER_DECLINE_REASONS = [
  "payout_insufficient",
  "deadline_impossible",
  "outside_specialty",
  "no_capacity",
  "other",
] as const;

const uuid = z.object({ caseId: z.string().uuid() });

// ---------------------------------------------------------------------------
// Shared lookups
// ---------------------------------------------------------------------------

/**
 * The relieur profile the signed-in account currently runs, if any.
 *
 * Resolved through marketplace_binder_members (Phase A, 11 septembre 2026),
 * never through the legacy marketplace_binders.user_id — this is the single
 * point every one of this file's binder-facing server functions already went
 * through, so making membership the source of truth changed nothing else.
 * An account backfilled as OWNER at migration time resolves to exactly the
 * workshop it ran before.
 */
async function findBinderForUser(sb: Supa, userId: string) {
  const membership = await findActiveBinderMembership(sb, userId);
  if (!membership) return null;
  const { data } = await sb
    .from("marketplace_binders")
    .select(BINDER_LIST_COLUMNS)
    .eq("id", membership.binderId)
    .maybeSingle();
  return data;
}

async function isAdmin(supabase: Supa, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return Boolean(data);
}

/**
 * Who this request is, from the marketplace's point of view. Resolved server
 * side from the session, never from anything the client sent.
 *
 * Exported for messaging.data.functions.ts and decisions.data.functions.ts
 * (Phase B) — the same viewer resolution a case's own server functions use,
 * so a conversation or a decision is authorised by exactly the same notion
 * of "who is this" as the case it belongs to.
 */
export async function resolveViewer(supabase: Supa, sb: Supa, userId: string): Promise<Viewer> {
  if (await isAdmin(supabase, userId)) return { role: "admin" };
  const binder = await findBinderForUser(sb, userId);
  if (binder && workshopCanWork(binder.status)) return { role: "binder", binderId: binder.id };
  return { role: "customer", userId };
}

/** How many cases each of these workshops is currently holding. */
async function activeLoadByBinder(sb: Supa, binderIds: string[]): Promise<Map<string, number>> {
  const load = new Map<string, number>();
  if (binderIds.length === 0) return load;
  const { data } = await sb
    .from("marketplace_case_matches")
    .select("binder_id")
    .in("binder_id", binderIds)
    .in("state", BUSY_MATCH_STATES);
  for (const row of data ?? []) {
    load.set(row.binder_id, (load.get(row.binder_id) ?? 0) + 1);
  }
  return load;
}

/**
 * The payout each of these workshops actually receives for this case's
 * structural family (§31) — the reference amount for a workshop with no
 * configured term, or the reference amount times its multiplier for one
 * that has. `family === null` (no structural work item resolved) always
 * pays the flat reference amount: there is nothing to differentiate by.
 */
async function resolvePerBinderPayouts(
  sb: Supa,
  binderIds: readonly string[],
  family: WorkFamilyKey | null,
  referencePayoutCents: number,
): Promise<Map<string, { payoutCents: number; manualRequired: boolean }>> {
  const result = new Map<string, { payoutCents: number; manualRequired: boolean }>();
  if (!family) {
    for (const id of binderIds) result.set(id, { payoutCents: referencePayoutCents, manualRequired: false });
    return result;
  }
  const { data: terms } = await sb
    .from("marketplace_binder_commercial_terms")
    .select("binder_id, family_key, payout_multiplier_bps, manual_payout_required")
    .in("binder_id", binderIds as string[])
    .eq("family_key", family)
    .is("effective_to", null);
  const termByBinder = new Map((terms ?? []).map((t) => [t.binder_id, t]));
  for (const id of binderIds) {
    const row = termByBinder.get(id);
    const term: CommercialTerm | null = row
      ? {
          familyKey: row.family_key as WorkFamilyKey,
          payoutMultiplierBps: row.payout_multiplier_bps,
          manualPayoutRequired: row.manual_payout_required,
        }
      : null;
    result.set(id, resolvePayout(referencePayoutCents, term));
  }
  return result;
}

async function skillsByBinder(sb: Supa, binderIds: string[]): Promise<Map<string, string[]>> {
  const skills = new Map<string, string[]>();
  if (binderIds.length === 0) return skills;
  const { data } = await sb
    .from("marketplace_binder_skills")
    .select("binder_id, skill_slug")
    .in("binder_id", binderIds);
  for (const row of data ?? []) {
    skills.set(row.binder_id, [...(skills.get(row.binder_id) ?? []), row.skill_slug]);
  }
  return skills;
}

// ---------------------------------------------------------------------------
// Admin — the back-office
// ---------------------------------------------------------------------------

export const listMarketplaceCases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();

    // Triage anything the ingestion trigger created since the last visit. The
    // trigger makes rows; this is what gives them meaning.
    await reconcileCaseTriage(sb);

    const { data: cases, error } = await sb
      .from("marketplace_cases")
      .select(CASE_LIST_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) fail(500, error.message);

    const ids = (cases ?? []).map((c) => c.id);
    const counts = new Map<string, { offered: number; accepted: number }>();
    if (ids.length > 0) {
      const { data: matches } = await sb
        .from("marketplace_case_matches")
        .select("case_id, state")
        .in("case_id", ids);
      for (const row of matches ?? []) {
        const entry = counts.get(row.case_id) ?? { offered: 0, accepted: 0 };
        counts.set(row.case_id, {
          offered: entry.offered + 1,
          accepted: entry.accepted + (row.state === "accepted" ? 1 : 0),
        });
      }
    }

    // The book's title lives in the Dossier, not on the case row. Read it here
    // rather than denormalising it: one source of truth for the qualification.
    const dossierIds = (cases ?? []).map((c) => c.dossier_id);
    const titles = new Map<string, string>();
    if (dossierIds.length > 0) {
      const { data: dossiers } = await sb
        .from("build_dossiers")
        .select("id, content")
        .in("id", dossierIds);
      for (const row of dossiers ?? []) {
        const name = (row.content as { missionName?: unknown } | null)?.missionName;
        if (typeof name === "string" && name.trim()) titles.set(row.id, name.trim());
      }
    }

    // Le concierge doit SAVOIR qu'un message l'attend : il lit tous les canaux (client et atelier), et
    // chacun de leurs messages non lus compte ici — sans quoi le canal atelier resterait sans lecteur.
    const unread = await unreadCountsByCase(
      sb,
      ids,
      context.userId,
      new Map(ids.map((id) => [id, MESSAGE_AUDIENCES] as const)),
    );

    return (cases ?? []).map((row) => ({
      ...row,
      title: titles.get(row.dossier_id) ?? row.reference,
      invitedCount: counts.get(row.id)?.offered ?? 0,
      acceptedCount: counts.get(row.id)?.accepted ?? 0,
      unreadMessages: unread.get(row.id) ?? 0,
    }));
  });

export const getMarketplaceCase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();

    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    const view = await buildCaseView(sb, caseContext, "full");

    const { data: binders } = await sb
      .from("marketplace_binders")
      .select(BINDER_LIST_COLUMNS)
      .eq("status", "approved")
      // Les ateliers de démonstration ne reçoivent jamais un vrai dossier.
      .eq("is_demo", false);
    const binderRows = binders ?? [];
    const ids = binderRows.map((b) => b.id);
    const [skills, load] = await Promise.all([
      skillsByBinder(sb, ids),
      activeLoadByBinder(sb, ids),
    ]);

    const profiles: BinderMatchProfile[] = binderRows.map((b) => ({
      id: b.id,
      status: b.status,
      skills: skills.get(b.id) ?? [],
      acceptedProjectTypes: b.accepted_project_types ?? [],
      minProjectCents: b.min_project_cents,
      maxProjectCents: b.max_project_cents,
      capacitySlots: b.capacity_slots,
      activeLoad: load.get(b.id) ?? 0,
      responseRate: b.response_rate,
      ratingAvg: b.rating_avg,
    }));

    const ranked = rankBinders(
      caseContext.profile,
      profiles,
      caseContext.row.binder_payout_cents,
    ).map((entry) => {
      const row = binderRows.find((b) => b.id === entry.binder.id)!;
      return {
        id: row.id,
        displayName: row.display_name,
        workshopName: row.workshop_name,
        city: row.city,
        avatarPath: row.avatar_path,
        yearsExperience: row.years_experience,
        ratingAvg: row.rating_avg,
        ratingCount: row.rating_count,
        responseRate: row.response_rate,
        skills: skills.get(row.id) ?? [],
        activeLoad: load.get(row.id) ?? 0,
        capacitySlots: row.capacity_slots,
        score: entry.total,
        breakdown: entry.breakdown,
        missingSkills: entry.missingSkills,
        alreadyInvited: caseContext.invitedBinderIds.includes(row.id),
        status: row.status,
        isDefault: row.id === DEFAULT_WORKSHOP_ID,
      };
    }).sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    const remainingInvitations = Math.max(0, MAX_BINDERS_PER_CASE - caseContext.invitedBinderIds.length);

    const { data: matches } = await sb
      .from("marketplace_case_matches")
      .select(
        "binder_id, state, match_score, binder_payout_cents, currency, offered_at, expires_at, accepted_at, declined_at, selected_at, responded_at, decline_reason_code, decline_reason_detail",
      )
      .eq("case_id", data.caseId);

    const { data: offers } = await sb
      .from("marketplace_quotes")
      .select("*")
      .eq("case_id", data.caseId);
    const managedMatches = (matches ?? []).map((match) => {
      const offer = (offers ?? []).find((candidate) => candidate.binder_id === match.binder_id);
      return offer
        ? {
            ...match,
            state: offer.state,
            binder_payout_cents: offer.binder_payout_cents,
            currency: offer.currency,
            offered_at: offer.offered_at,
            expires_at: offer.expires_at,
            accepted_at: offer.accepted_at,
            declined_at: offer.declined_at,
            selected_at: offer.selected_at,
            decline_reason_code: offer.decline_reason_code,
            decline_reason_detail: offer.decline_reason_detail,
          }
        : match;
    });

    // Mêmes règles que la clôture : le bouton n'apparaît que si elle peut aboutir (la base revérifie).
    const proposals = await (sb as unknown as SupabaseClient).from("marketplace_commercial_proposals")
      .select("id", { count: "exact", head: true }).eq("case_id", data.caseId);
    if (proposals.error) fail(500, "Le dossier n'a pas pu être chargé.");
    const closable = isClosableCaseStatus(caseContext.row.status) && !(matches ?? []).length && !(proposals.count ?? 0);

    return {
      case: caseContext.row,
      view,
      closable,
      // Rendered from the stored codes, never from stored prose.
      triageMessages: triageMessages(caseContext.row.triage_flags ?? []),
      requiredSkills: caseContext.profile.requiredSkills,
      candidates: ranked,
      matches: managedMatches,
      offers: offers ?? [],
      remainingInvitations,
      defaultSelection: defaultBinderSelection({ defaultId: DEFAULT_WORKSHOP_ID, candidates: ranked, remaining: remainingInvitations }),
      // Composé ici, depuis la projection d'un atelier invité : la page admin ne le recalcule pas
      // depuis sa vue complète (revue Codex de #193).
      serviceDescriptionDraft: draftServiceDescriptionForCase({
        reference: caseContext.row.reference,
        brief: caseContext.brief,
        profile: caseContext.profile,
        components: caseContext.row.pricing_components ?? [],
        brandName: caseContext.row.brand === "FINE_BINDERY" ? "Fine Bindery" : "Ma Reliure",
      }),
    };
  });

export const clearCaseManualReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    // Clearing the hold is the human decision the flag exists to force. It is
    // recorded by moving the case on, never by deleting the reasons.
    const { error } = await sb
      .from("marketplace_cases")
      .update({ manual_review_required: false, status: "pricing" })
      .eq("id", data.caseId)
      .eq("status", "under_review");
    if (error) fail(500, error.message);
    return { ok: true };
  });

/**
 * Classer sans suite un dossier resté interne (test, doublon, demande vide). Décision humaine tracée :
 * le motif va au journal du dossier, rien n'est supprimé, aucun message n'est envoyé au visiteur.
 * Un dossier déjà envoyé à un atelier ou portant une proposition n'est jamais clos ici.
 */
export const closeCaseWithoutFollowUp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.extend({ reason: z.string().trim().min(5).max(300) }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const outcome = await closeCase((await admin()) as unknown as SupabaseClient, context.userId, data.caseId, data.reason);
    if (outcome !== "closed") fail(CLOSE_CASE_REFUSALS[outcome].status, CLOSE_CASE_REFUSALS[outcome].message);
    return { ok: true };
  });

export const generateMarketplacePricing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    // Un dossier engagé (proposition acceptée, atelier retenu, offres en cours) ne repart jamais
    // en chiffrage : refus net avant toute écriture (la base le garantit aussi).
    await assertPricingOpen(sb, data.caseId);
    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    // Le moteur ne chiffre qu'à partir des grilles réellement saisies par des
    // relieurs. Sans référentiel, il n'invente rien : il rend `manual_review`,
    // et c'est cet état-là qu'on enregistre. Le moteur ne connaît aucune
    // marque — le multiplicateur s'applique après, jamais dans le Pricebook.
    const engineSuggestion = suggestManagedPrice(caseContext.profile, {
      aggregates: await loadAggregates(sb),
      pricebookEntries: await loadPricebook(sb),
    });
    // Repli du 4 octobre 2026 : sans référence de marché, les tarifs de base
    // Ma Reliure (brouillons) pré-remplissent une suggestion à confiance
    // faible, que l'administration confirme ou corrige — jamais un envoi.
    const baseSuggestion =
      engineSuggestion.status === "manual_review"
        ? suggestFromBasePrices(engineSuggestion, await loadBasePriceReferences(sb))
        : null;
    const suggestion = baseSuggestion ?? engineSuggestion;
    const abstained = suggestion.status === "manual_review";
    const brand = isMarketplaceBrand(caseContext.row.brand) ? caseContext.row.brand : "MA_RELIURE";

    // Le multiplicateur porte sur le prix client de référence — marge Ma
    // Reliure déjà incluse — jamais sur la rémunération atelier (§13, §38) :
    // un atelier est payé pareil, que le projet vienne de Ma Reliure ou de
    // Fine Bindery. Pour Ma Reliure le multiplicateur vaut ×1,00 : le prix
    // ne bouge pas, mais le même chemin de calcul s'applique aux deux
    // marques plutôt que d'avoir un cas particulier pour l'une d'elles.
    const brandPrice =
      !abstained && suggestion.suggestedCustomerPriceCents !== null
        ? applyBrandServicePricing(
            suggestion.suggestedCustomerPriceCents,
            brand,
            PRICING_POLICY.roundingIncrementCents,
          )
        : null;
    const brandLowEstimate =
      suggestion.lowEstimateCents !== null
        ? applyBrandServicePricing(
            suggestion.lowEstimateCents,
            brand,
            PRICING_POLICY.roundingIncrementCents,
          ).servicePriceCents
        : null;
    const brandHighEstimate =
      suggestion.highEstimateCents !== null
        ? applyBrandServicePricing(
            suggestion.highEstimateCents,
            brand,
            PRICING_POLICY.roundingIncrementCents,
          ).servicePriceCents
        : null;

    // Dérivé de ce que le moteur sait déjà (statut + confiance), jamais d'un
    // nouveau seuil — voir pricingMode.ts. L'acompte se calcule sur
    // l'estimation basse déjà ajustée à la marque : un client Fine Bindery ne
    // doit pas voir un acompte calé sur le prix Ma Reliure. Ailleurs il reste
    // NULL, pas zéro.
    // Un prix pré-rempli par les tarifs de base devient, une fois confirmé,
    // un prix arrêté par un humain : le même mode qu'une saisie manuelle.
    const mode = baseSuggestion ? "MANUAL_STUDY" : pricingModeFor(suggestion);
    const depositCents =
      mode === "ESTIMATE_THEN_CONFIRM" && brandLowEstimate !== null
        ? depositCentsFor(brandLowEstimate, PRICING_POLICY)
        : null;
    const now = new Date().toISOString();
    const { error } = await sb
      .from("marketplace_cases")
      .update({
        pricing_status: abstained ? "manual_review" : "suggested",
        pricing_mode: mode,
        deposit_cents: depositCents,
        suggested_customer_price_cents: brandPrice?.servicePriceCents ?? null,
        suggested_binder_payout_cents: suggestion.suggestedBinderPayoutCents,
        base_service_price_cents: brandPrice?.baseServicePriceCents ?? null,
        brand_multiplier_bps: brandPrice?.brandMultiplierBps ?? null,
        service_price_cents: brandPrice?.servicePriceCents ?? null,
        tax_status: brandPrice?.taxStatus ?? "TAX_REVIEW_REQUIRED",
        // On ne pré-remplit le prix retenu que lorsqu'il y a une suggestion.
        // Écrire un null effacerait une saisie manuelle en cours.
        ...(abstained || !brandPrice
          ? {}
          : {
              customer_price_cents: brandPrice.servicePriceCents,
              binder_payout_cents: suggestion.suggestedBinderPayoutCents,
            }),
        pricing_low_estimate_cents: brandLowEstimate,
        pricing_high_estimate_cents: brandHighEstimate,
        pricing_confidence: suggestion.confidence,
        pricing_reason_codes: suggestion.workItemKeys,
        pricing_components: suggestion.components as unknown as Json,
        pricing_reference_count: suggestion.referenceCount,
        pricing_rule_version: suggestion.ruleVersion,
        pricing_pricebook_reference_cents: suggestion.pricebookReferenceCents,
        pricing_price_bound_by: suggestion.priceBoundBy,
        pricing_generated_at: now,
        status: caseContext.row.status === "under_review" ? "under_review" : "pricing",
      })
      .eq("id", data.caseId);
    if (error) fail(500, error.message);
    await sb.from("marketplace_events").insert({
      case_id: data.caseId,
      actor_user_id: context.userId,
      event_type: abstained ? "pricing_manual_review" : "pricing_generated",
      metadata: {
        // Ce qu'une régénération remplace : la correction humaine ne disparaît pas sans trace.
        previous_pricing_status: caseContext.row.pricing_status,
        previous_customer_price_cents: caseContext.row.customer_price_cents,
        brand,
        customer_price_cents: brandPrice?.servicePriceCents ?? null,
        base_service_price_cents: brandPrice?.baseServicePriceCents ?? null,
        brand_multiplier_bps: brandPrice?.brandMultiplierBps ?? null,
        binder_payout_cents: suggestion.suggestedBinderPayoutCents,
        reference_count: suggestion.referenceCount,
        work_items: suggestion.workItemKeys,
        factors: suggestion.factors,
        source: baseSuggestion ? "base_prices" : "engine",
        rule_version: suggestion.ruleVersion,
      },
    });
    return suggestion;
  });

const managedPriceInput = z.object({
  caseId: z.string().uuid(),
  customerPriceCents: z.number().int().positive(),
  binderPayoutCents: z.number().int().positive(),
  priceIncludes: z.array(z.string().trim().min(1).max(160)).max(20).default([]),
  /** Motif d'un prix sous la marge cible de 25 % (geste commercial, cas particulier) : tracé. */
  derogationReason: z.string().trim().max(500).nullable().default(null),
});

export const saveMarketplacePricing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => managedPriceInput.parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const validation = validateManagedPrice(data.customerPriceCents, data.binderPayoutCents, PRICING_POLICY, data.derogationReason);
    if (!validation.valid) fail(422, validation.errors.join(" "));
    const sb = await admin();
    await assertPricingOpen(sb, data.caseId);
    const { error } = await sb
      .from("marketplace_cases")
      .update({
        customer_price_cents: data.customerPriceCents,
        binder_payout_cents: data.binderPayoutCents,
        price_includes: data.priceIncludes,
      })
      .eq("id", data.caseId)
      .neq("pricing_status", "validated");
    if (error) fail(500, error.message);
    await sb.from("marketplace_events").insert({
      case_id: data.caseId,
      actor_user_id: context.userId,
      event_type: "pricing_edited",
      metadata: {
        customer_price_cents: data.customerPriceCents,
        binder_payout_cents: data.binderPayoutCents,
      },
    });
    return validation;
  });

export async function validateMarketplacePricingCore(context: AdminCallContext, data: z.infer<typeof managedPriceInput>) {
    await assertAdmin(context.supabase, context.userId);
    const derogation = hasDerogation(data.derogationReason) ? data.derogationReason!.trim() : null;
    const validation = validateManagedPrice(data.customerPriceCents, data.binderPayoutCents, PRICING_POLICY, derogation);
    if (!validation.valid) fail(422, validation.errors.join(" "));
    // Un prix différent du prix cible (au-delà de l'arrondi) est une dérogation : toujours motivée.
    const target = targetServicePriceCents(data.binderPayoutCents);
    if (data.customerPriceCents !== target && !derogation)
      fail(422, `Le prix cible pour cette rémunération est ${(target / 100).toFixed(2)} € HT (marge de 25 %). Appliquez-le ou motivez la dérogation.`);
    const sb = await admin();
    await assertPricingOpen(sb, data.caseId);
    const { data: result, error } = await sb.rpc("marketplace_validate_pricing", {
      p_case_id: data.caseId,
      p_customer_price_cents: data.customerPriceCents,
      p_binder_payout_cents: data.binderPayoutCents,
      p_price_includes: data.priceIncludes,
      // Une dérogation motivée lève le plancher de marge en base ; elle est tracée ci-dessous.
      p_minimum_margin_bps: derogation ? 0 : PRICING_POLICY.minimumMarginBps,
      p_minimum_margin_cents: derogation ? 0 : PRICING_POLICY.minimumMarginCents,
      p_actor_user_id: context.userId,
    });
    if (error) fail(409, error.message);
    {
      const { error: derogationError } = await sb
        .from("marketplace_cases")
        .update({ pricing_derogation_reason: derogation })
        .eq("id", data.caseId);
      if (derogationError) fail(500, derogationError.message);
      if (derogation)
        await sb.from("marketplace_events").insert({
          case_id: data.caseId,
          actor_user_id: context.userId,
          event_type: "pricing_derogation",
          metadata: { reason: derogation, customer_price_cents: data.customerPriceCents, target_price_cents: target },
        });
    }

    // `marketplace_validate_pricing` recopie le prix validé dans service_price_cents (une seule
    // vérité de prix, P1-4) mais ne touche jamais pricing_mode / brand_multiplier_bps /
    // base_service_price_cents — seul generateMarketplacePricing (le moteur automatique) les
    // renseigne, et il s'abstient tant qu'aucun atelier n'a saisi de grille. Sans ce complément un
    // dossier tarifé à la main resterait sans mode ni multiplicateur. On ne l'écrase jamais si le
    // moteur les a déjà renseignés.
    if (result && result.brand_multiplier_bps === null) {
      const brand = isMarketplaceBrand(result.brand) ? result.brand : "MA_RELIURE";
      const multiplierBps = marketplaceBrandConfig(brand).pricingPolicy.serviceMultiplierBps;
      const { error: backfillError } = await sb
        .from("marketplace_cases")
        .update({
          base_service_price_cents: data.customerPriceCents,
          brand_multiplier_bps: multiplierBps,
          pricing_mode: result.pricing_mode ?? "MANUAL_STUDY",
        })
        .eq("id", data.caseId);
      if (backfillError) fail(500, backfillError.message);
    }

    return { case: result, validation };
}

export const validateMarketplacePricing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => managedPriceInput.parse(data))
  .handler(async ({ context, data }) => validateMarketplacePricingCore(context, data));

/**
 * Ce que recevra chaque atelier, avant l'envoi : le dossier tel qu'il le lira (même projection
 * que sa page `/atelier/leads/<id>`) et SA rémunération (condition commerciale comprise). Lecture
 * seule, aucun envoi : l'admin vérifie, puis confirme avec `sendCaseToBinders`.
 */
export const previewCaseForBinders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ caseId: z.string().uuid(), binderIds: z.array(z.string().uuid()).min(1).max(MAX_BINDERS_PER_CASE) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    const { data: binders } = await sb
      .from("marketplace_binders")
      .select("id, display_name, workshop_name")
      .in("id", data.binderIds);
    const reference = caseContext.row.binder_payout_cents;
    const payouts = reference
      ? await resolvePerBinderPayouts(sb, data.binderIds, structuralFamily(caseContext.row.pricing_reason_codes), reference)
      : new Map<string, { payoutCents: number; manualRequired: boolean }>();

    // Divulgation calculée comme pour l'atelier invité lui-même : jamais plus, jamais moins.
    const disclosureFor = (binderId: string) => {
      const ownClient = commercialOriginOf(caseContext.row.acquisition_origin) === "workshop_client" && caseContext.row.referred_binder_id === binderId;
      if (ownClient) return "full" as const;
      return caseDisclosure({ role: "binder", binderId }, {
        invitedBinderIds: [...caseContext.invitedBinderIds, binderId],
        selectedBinderId: caseContext.selectedBinderId,
        customerUserId: caseContext.customerUserId,
      });
    };
    const disclosures = [...new Set(data.binderIds.map(disclosureFor))];
    const views = Object.fromEntries(
      await Promise.all(disclosures.map(async (d) => [d, await buildCaseView(sb, caseContext, d)] as const)),
    );

    return {
      views,
      workshops: data.binderIds.map((binderId) => {
        const row = (binders ?? []).find((b) => b.id === binderId);
        const payout = payouts.get(binderId);
        return {
          binderId,
          name: row?.workshop_name || row?.display_name || "Atelier",
          disclosure: disclosureFor(binderId),
          payoutCents: payout?.payoutCents ?? null,
          manualRequired: payout?.manualRequired ?? false,
        };
      }),
    };
  });

export const sendCaseToBinders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        caseId: z.string().uuid(),
        binderIds: z.array(z.string().uuid()).min(1).max(MAX_BINDERS_PER_CASE),
        /** Ce que l'atelier s'engage à réaliser : figé avec sa rémunération et son délai. */
        serviceDescription: z.string().trim().min(10).max(2000),
        /** La rémunération que l'admin a lue dans l'aperçu, par atelier : l'envoi n'en inscrit pas d'autre. */
        confirmedPayouts: z.record(z.string().uuid(), z.number().int().positive()),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();

    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    const status = caseContext.row.status;
    if (!isCaseStatus(status)) fail(500, `Statut de dossier inconnu : ${status}`);
    if (
      !canSendToBinders({
        status: status as CaseStatus,
        manualReviewRequired: caseContext.row.manual_review_required,
        reviewCleared: false,
        pricingValidated: caseContext.row.pricing_status === "validated",
      })
    ) {
      fail(
        409,
        caseContext.row.manual_review_required
          ? "Ce dossier est en attente de revue manuelle."
          : caseContext.row.pricing_status !== "validated"
            ? "Le prix doit être validé avant de solliciter un atelier."
            : "Ce dossier n'est plus au stade de la sélection.",
      );
    }
    if (!caseContext.row.binder_payout_cents)
      fail(409, "La rémunération atelier validée est absente.");

    // A client apporté par un atelier (§54) lui reste affecté et ne passe
    // jamais dans le matching général — canSendCaseToBinders (matching/
    // selection.ts) est la garantie testée, pas seulement une note d'audit.
    const referralCheck = canSendCaseToBinders({
      acquisitionOrigin: caseContext.row.acquisition_origin,
      referredBinderId: caseContext.row.referred_binder_id,
      requestedBinderIds: data.binderIds,
    });
    if (!referralCheck.allowed) fail(422, referralCheck.reason!);

    const { data: candidates } = await sb
      .from("marketplace_binders")
      .select(BINDER_LIST_COLUMNS)
      .in("id", data.binderIds);

    const decision = planBinderSelection({
      selectedIds: data.binderIds,
      candidates: candidates ?? [],
      alreadyInvitedIds: caseContext.invitedBinderIds,
    });
    if (!decision.allowed) fail(422, decision.problems.join(" "));

    const [skills, load] = await Promise.all([
      skillsByBinder(sb, decision.binderIds),
      activeLoadByBinder(sb, decision.binderIds),
    ]);
    const scoreByBinder = new Map(
      rankBinders(
        caseContext.profile,
        (candidates ?? []).map((binder) => ({
          id: binder.id,
          status: binder.status,
          skills: skills.get(binder.id) ?? [],
          acceptedProjectTypes: binder.accepted_project_types ?? [],
          minProjectCents: binder.min_project_cents,
          maxProjectCents: binder.max_project_cents,
          capacitySlots: binder.capacity_slots,
          activeLoad: load.get(binder.id) ?? 0,
          responseRate: binder.response_rate,
          ratingAvg: binder.rating_avg,
        })),
        caseContext.row.binder_payout_cents,
      ).map((entry) => [entry.binder.id, entry.total]),
    );
    // Rémunération différenciée par atelier (§31) : le montant de référence
    // de Ma Reliure, ajusté par la condition commerciale de CET atelier pour
    // la famille structure du projet — jamais un second Pricebook. Un
    // atelier qui exige un montant manuel (restauration patrimoniale, par
    // exemple) ne peut pas recevoir d'offre auto-calculée : il faut le dire
    // avant d'envoyer, pas après.
    const family = structuralFamily(caseContext.row.pricing_reason_codes);
    const payoutByBinder = await resolvePerBinderPayouts(
      sb,
      decision.binderIds,
      family,
      caseContext.row.binder_payout_cents,
    );
    const manualRequiredFor = decision.binderIds.filter(
      (binderId) => payoutByBinder.get(binderId)!.manualRequired,
    );
    if (manualRequiredFor.length > 0) {
      fail(
        422,
        "Au moins un atelier sélectionné a une condition « rémunération manuelle » pour ce type de travail : fixez son montant avant d'envoyer l'offre.",
      );
    }
    // Le montant écrit est celui que l'admin a lu dans l'aperçu, ou rien : une condition commerciale
    // modifiée entre l'aperçu et la confirmation oblige à revérifier (revue Codex de #192).
    if (payoutsChangedSincePreview(decision.binderIds, data.confirmedPayouts, payoutByBinder).length > 0) {
      fail(
        409,
        "La rémunération d'au moins un atelier a changé depuis votre vérification. Rouvrez l'aperçu et confirmez le nouveau montant.",
      );
    }

    const offeredAt = new Date().toISOString();
    const { error } = await sb.from("marketplace_case_matches").insert(
      decision.binderIds.map((binderId) => ({
        case_id: data.caseId,
        binder_id: binderId,
        state: "offered",
        binder_payout_cents: payoutByBinder.get(binderId)!.payoutCents,
        currency: MARKETPLACE_CURRENCY,
        offered_at: offeredAt,
        match_score: scoreByBinder.get(binderId) ?? null,
      })),
    );
    // The database enforces the same ceiling with a trigger. Reaching it here
    // means two admins acted at once; say so rather than showing a raw error.
    if (error) {
      fail(
        409,
        error.message.includes("at most 3")
          ? `Un dossier est envoyé à ${MAX_BINDERS_PER_CASE} relieurs au maximum.`
          : error.message,
      );
    }

    const { error: offerError } = await sb.from("marketplace_quotes").insert(
      decision.binderIds.map((binderId) => ({
        case_id: data.caseId,
        binder_id: binderId,
        description: "Offre Oppe",
        // Le prix de vente au client n'est jamais transmis à l'atelier : seule sa rémunération.
        amount_cents: payoutByBinder.get(binderId)!.payoutCents,
        currency: MARKETPLACE_CURRENCY,
        lead_time_weeks: null,
        state: "offered",
        customer_price_cents: null,
        binder_payout_cents: payoutByBinder.get(binderId)!.payoutCents,
        service_description: data.serviceDescription,
        offered_at: offeredAt,
      })),
    );
    if (offerError) {
      await sb
        .from("marketplace_case_matches")
        .delete()
        .eq("case_id", data.caseId)
        .eq("offered_at", offeredAt);
      fail(500, offerError.message);
    }

    const { error: statusError } = await sb
      .from("marketplace_cases")
      .update({ status: "awaiting_binder_response" })
      .eq("id", data.caseId);
    if (statusError) fail(500, statusError.message);

    await sb.from("marketplace_events").insert(
      decision.binderIds.map((binderId) => ({
        case_id: data.caseId,
        binder_id: binderId,
        actor_user_id: context.userId,
        event_type: "offer_sent",
        metadata: { binder_payout_cents: payoutByBinder.get(binderId)!.payoutCents },
      })),
    );

    // L'offre est enregistrée : même un module de notification introuvable ne la fait pas échouer.
    let notified = 0;
    try {
      const { notifyWorkshopsOfOffer } = await import("@/marketplace/notifications/offerNotices.server");
      notified = await notifyWorkshopsOfOffer(sb, { caseId: data.caseId, binderIds: decision.binderIds, offeredAt });
    } catch (err) {
      console.error("[workshop-offer-notice] module-failed", { caseId: data.caseId, err });
    }

    return { offered: decision.binderIds.length, notified };
  });

export const selectBinderOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ caseId: z.string().uuid(), binderId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const { data: result, error } = await sb.rpc("marketplace_select_binder_offer", {
      p_case_id: data.caseId,
      p_binder_id: data.binderId,
      p_actor_user_id: context.userId,
    });
    if (error) fail(409, error.message);
    return result;
  });

export const listMarketplaceBinders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const { data, error } = await sb
      .from("marketplace_binders")
      .select(BINDER_LIST_COLUMNS)
      .order("display_name");
    if (error) fail(500, error.message);
    const skills = await skillsByBinder(
      sb,
      (data ?? []).map((b) => b.id),
    );
    return (data ?? []).map((b) => ({ ...b, skills: skills.get(b.id) ?? [] }));
  });

export const setBinderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        binderId: z.string().uuid(),
        status: z.enum(["draft", "pending_review", "approved", "rejected", "suspended"]),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const { error } = await sb
      .from("marketplace_binders")
      .update({ status: data.status })
      .eq("id", data.binderId);
    if (error) fail(500, error.message);
    return { ok: true };
  });

/**
 * Créer l'atelier réel à partir d'une candidature acceptée (§7) — le seul
 * chemin qui transforme une candidature en profil d'atelier. Toujours
 * `pending_review` à la création : cette fonction accepte la candidature,
 * elle n'approuve pas l'atelier — deux décisions distinctes, comme le reste
 * du modèle (`setBinderStatus` approuve, séparément).
 */
export const createBinderFromApplication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        applicationId: z.string().uuid(),
        displayName: z.string().trim().min(1).max(200),
        workshopName: z.string().trim().min(1).max(200).optional(),
        city: z.string().trim().max(100).optional(),
        yearsExperience: z.number().int().min(0).max(100).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();

    const { data: application } = await sb
      .from("marketplace_binder_applications")
      .select("status")
      .eq("id", data.applicationId)
      .maybeSingle();
    if (!application) fail(404, "Candidature introuvable.");
    if (application!.status !== "new") fail(409, "Cette candidature a déjà été traitée.");

    const { data: binder, error } = await sb
      .from("marketplace_binders")
      .insert({
        display_name: data.displayName,
        workshop_name: data.workshopName || null,
        city: data.city || null,
        years_experience: data.yearsExperience ?? null,
        status: "pending_review",
      })
      .select("id")
      .single();
    if (error) fail(500, error.message);

    // Conditionnel sur status='new' : la même garde de course que partout
    // ailleurs dans ce fichier (assignCaseOwner, acceptBinderInvitation…).
    const { error: updateError } = await sb
      .from("marketplace_binder_applications")
      .update({
        status: "accepted",
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
        converted_binder_id: binder!.id,
      })
      .eq("id", data.applicationId)
      .eq("status", "new");
    if (updateError) fail(500, updateError.message);

    return { binderId: binder!.id };
  });

/**
 * Set or change an atelier's public referral slug (§52, `/a/:slug`).
 *
 * Admin-controlled by design (§52 of the 11 September brief: "Les termes sont
 * définis par Ma Reliure"): the workshop does not pick its own address in the
 * marketplace's URL space.
 */
export const setBinderReferralSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ binderId: z.string().uuid(), slug: z.string().min(3).max(64) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    if (!isValidReferralSlug(data.slug)) {
      fail(422, "Le lien ne peut contenir que des minuscules, des chiffres et des tirets.");
    }
    const sb = await admin();
    const { error } = await sb
      .from("marketplace_binders")
      .update({ personal_referral_slug: data.slug })
      .eq("id", data.binderId);
    if (error) {
      fail(
        error.code === "23505" ? 409 : 500,
        error.code === "23505" ? "Ce lien est déjà pris par un autre atelier." : error.message,
      );
    }
    return { ok: true, slug: data.slug };
  });

/**
 * The commercial terms currently and previously in force for an atelier —
 * for the admin screen that sets them, and for support answering "what did
 * we pay this atelier for leather work in March?".
 */
export const listBinderCommercialTerms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ binderId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const { data: terms, error } = await sb
      .from("marketplace_binder_commercial_terms")
      .select("id, family_key, payout_multiplier_bps, manual_payout_required, effective_from, effective_to")
      .eq("binder_id", data.binderId)
      .order("family_key")
      .order("effective_from", { ascending: false });
    if (error) fail(500, error.message);
    return terms ?? [];
  });

/**
 * Set an atelier's condition for one family of work (§31) — a multiplier on
 * Ma Reliure's reference payout, or "manual" for a category that never
 * auto-computes (restauration patrimoniale, in the brief's own example).
 *
 * Never an UPDATE of the active row: the previous one is closed
 * (`effective_to`) and a new one created, so "what did we pay in March" stays
 * answerable after the rate changes in April.
 */
export const setBinderCommercialTerm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        binderId: z.string().uuid(),
        familyKey: z.enum(WORK_FAMILY_KEYS),
        payoutMultiplierBps: z.number().int().positive().default(10_000),
        manualPayoutRequired: z.boolean().default(false),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const today = new Date().toISOString().slice(0, 10);

    const { error: closeError } = await sb
      .from("marketplace_binder_commercial_terms")
      .update({ effective_to: today })
      .eq("binder_id", data.binderId)
      .eq("family_key", data.familyKey)
      .is("effective_to", null);
    if (closeError) fail(500, closeError.message);

    const { error } = await sb.from("marketplace_binder_commercial_terms").insert({
      binder_id: data.binderId,
      family_key: data.familyKey,
      payout_multiplier_bps: data.payoutMultiplierBps,
      manual_payout_required: data.manualPayoutRequired,
      created_by: context.userId,
    });
    if (error) fail(500, error.message);
    return { ok: true };
  });

/**
 * Invite someone to join an atelier (§7).
 *
 * Admin-only: a relieur cannot self-declare "atelier partenaire actif", and
 * cannot invite themselves colleagues without Ma Reliure knowing — the
 * invitation itself is the audited act (`binder_member_invited`).
 */
export const inviteBinderMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ binderId: z.string().uuid(), email: z.string().trim().email() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const sb = await admin();
    const { data: binder } = await sb
      .from("marketplace_binders")
      .select("id, display_name, workshop_name, country_code")
      .eq("id", data.binderId)
      .maybeSingle();
    if (!binder) fail(404, "Atelier introuvable.");
    // Atelier de test : aucune invitation réelle (e-mail) ; son seul membre est le compte de recette.
    if (await isTestWorkshop(sb, data.binderId)) fail(409, "Atelier de test : aucune invitation n'est envoyée.");

    const invitation = await createBinderInvitation(sb, {
      binderId: data.binderId,
      email: data.email,
      invitedBy: context.userId,
    });

    const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
    try {
      const { workshopAudience } = await import("@/marketplace/notifications/workshopAudience");
      const audience = workshopAudience(binder!.country_code as string | null);
      await sendTemplateEmail("binder-invitation", data.email, {
        brand: audience.brand,
        templateData: {
          workshopName: binder!.workshop_name ?? binder!.display_name,
          invitationToken: invitation.token,
          brand: audience.brand,
          locale: audience.emailLocale,
        },
      });
    } catch (err) {
      // The invitation exists and is valid even if the e-mail failed to
      // leave — the same discipline as sendVisitorSummaryEmail: a
      // notification failure must never undo the write it describes.
      const { logOperationalError } = await import("@/build/services/operationalLog.server");
      logOperationalError("binder-invitation.email-failed", err, { binderId: data.binderId });
    }

    return { ok: true, expiresAt: invitation.expiresAt };
  });

/**
 * Public, unauthenticated lookup: which e-mail was this invitation sent to?
 *
 * The accept screen (`/invitation-atelier/$token`) uses this to lock its
 * sign-up/sign-in e-mail field to the invited address, so it can no longer
 * be used to create or update an account for an arbitrary, different e-mail
 * before the invitation itself is ever checked — see
 * `resolvePendingInvitationEmail`'s doc comment. Returns `null` for any
 * problem (unknown token, expired, already used) — the same generic refusal
 * `acceptBinderInvitation` gives, so this lookup cannot be used to probe
 * which tokens exist.
 */
export const getBinderInvitationEmail = createServerFn({ method: "GET" })
  .validator((data: unknown) => z.object({ token: z.string().min(1).max(200) }).parse(data))
  .handler(async ({ data }) => {
    const sb = await admin();
    const email = await resolvePendingInvitationEmail(sb, data.token);
    return { email };
  });

/**
 * Accept a binder invitation and become a member of the atelier it names.
 *
 * The caller must already be signed in — this app has no unauthenticated
 * write path, so the accept screen signs the person up or in first (Supabase
 * Auth, password-based like every other relieur account) and only then calls
 * this.
 */
export const acceptBinderInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ token: z.string().min(1).max(200) }).parse(data))
  .handler(async ({ context, data }) => {
    const sb = await admin();
    // The declared address on the signed-in account, not necessarily
    // provider-verified: unlike claimMarketplaceCase's e-mail rapprochement
    // (which grants access on its own and so demands real verification), this
    // is a sanity check on top of a token that already proves the invitation
    // itself — it exists to catch the wrong account, not to authorise one.
    const accountEmail = typeof context.claims.email === "string" ? context.claims.email : null;
    const result = await acceptBinderInvitationForUser(sb, {
      rawToken: data.token,
      userId: context.userId,
      accountEmail,
    });
    if (!result.ok) fail(409, result.reason);
    return { binderId: result.binderId };
  });

/**
 * Existing accounts can finish an admin-issued invitation even when its
 * e-mail link was not delivered. Unlike token acceptance, this path requires
 * the current Auth user to have a confirmed e-mail address.
 */
async function confirmedEmailForUser(sb: Supa, userId: string): Promise<string | null> {
  const { data, error } = await sb.auth.admin.getUserById(userId);
  if (error) throw error;
  return data.user?.email_confirmed_at && data.user.email
    ? data.user.email.trim().toLowerCase()
    : null;
}

export const getMyPendingBinderInvitations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = await admin();
    const email = await confirmedEmailForUser(sb, context.userId);
    if (!email) return [];
    return findPendingBinderInvitations(sb, email);
  });

export const activateMyBinderInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z.object({ invitationId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const sb = await admin();
    const email = await confirmedEmailForUser(sb, context.userId);
    if (!email) fail(403, "Confirmez votre adresse e-mail avant d'activer l'atelier.");
    const result = await acceptVerifiedEmailBinderInvitation(sb, {
      invitationId: data.invitationId,
      userId: context.userId,
      verifiedEmail: email!,
    });
    if (!result.ok) fail(409, result.reason);
    return { binderId: result.binderId };
  });

/** Open a personal workshop workspace; admin approval is still required for leads. */
export const createMyBinderWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({
    displayName: z.string().trim().min(2).max(200),
    workshopName: z.string().trim().min(2).max(200),
    city: z.string().trim().max(100).optional(),
  }).strict().parse(data))
  .handler(async ({ context, data }) => {
    const sb = await admin();
    const email = await confirmedEmailForUser(sb, context.userId);
    if (!email) fail(403, "Confirmez votre adresse e-mail avant de créer votre atelier.");
    const pendingInvitations = await findPendingBinderInvitations(sb, email!);
    if (pendingInvitations.length > 0) {
      fail(409, "Une invitation à un atelier vous attend déjà. Activez-la d'abord.");
    }
    const signupBrand = resolveMarketplaceBrandForRequest(getRequestHost(), process.env.MARKETPLACE_BRAND_OVERRIDE);
    return createPendingBinderWorkspace(sb, context.userId, { ...data, signupBrand });
  });

// ---------------------------------------------------------------------------
// Relieur — their own dashboard
// ---------------------------------------------------------------------------

export const getMyBinderProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = await admin();
    const binder = await findBinderForUser(sb, context.userId);
    if (!binder) return null;
    const skills = await skillsByBinder(sb, [binder.id]);
    const { data: portfolio } = await sb
      .from("marketplace_binder_portfolio")
      .select("*")
      .eq("binder_id", binder.id)
      .order("position");
    return { ...binder, skills: skills.get(binder.id) ?? [], portfolio: portfolio ?? [] };
  });

export const listMyBinderCases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = await admin();
    const binder = await findBinderForUser(sb, context.userId);
    if (!binder) fail(403, "Aucun profil de relieur n'est associé à ce compte.");
    if (!workshopCanWork(binder!.status)) return [];
    await reconcileCaseTriage(sb);

    const { data: matches, error } = await sb
      .from("marketplace_case_matches")
      .select("case_id, state, offered_at, invited_at, binder_payout_cents, currency")
      .eq("binder_id", binder!.id)
      .order("invited_at", { ascending: false });
    if (error) fail(500, error.message);
    if (!matches || matches.length === 0) return [];

    const caseIds = matches.map((m) => m.case_id);
    const { data: cases, error: caseError } = await sb
      .from("marketplace_cases")
      .select("id, reference, status, dossier_id, brand, acquisition_origin, referred_binder_id, preferred_language, submission_locale, created_at")
      .in("id", caseIds);
    if (caseError) fail(500, caseError.message);

    // Titles again come from the Dossier the case points at, never from a copy.
    const titles = new Map<string, string>();
    const photoCount = new Map<string, number>();
    const summaries = new Map<string, string>();
    const dossierIds = (cases ?? []).map((row) => row.dossier_id);
    const { data: dossiers, error: dossierError } = dossierIds.length
      ? await sb.from("build_dossiers").select("id, content, visitor_summary, visitor_name").in("id", dossierIds)
      : { data: [], error: null };
    if (dossierError) fail(500, dossierError.message);
    const dossierById = new Map((dossiers ?? []).map((row) => [row.id, row] as const));
    for (const row of cases ?? []) {
      const dossier = dossierById.get(row.dossier_id);
      const content = dossier?.content as {
        missionName?: unknown;
        projectSummary?: unknown;
      } | null;
      if (typeof content?.missionName === "string") titles.set(row.id, content.missionName);
      // Par la même règle que la fiche, et non par une lecture directe du
      // Dossier. La liste affichait le résumé brut, budget du client compris,
      // alors que la fiche le retirait : deux surfaces, une seule filtrée.
      if (dossier && typeof content?.projectSummary === "string")
        summaries.set(
          row.id,
          disclosedSummary(dossier.content as unknown as ProjectBrief, "project_only"),
        );
      const photos = (dossier?.visitor_summary as { photos?: unknown[] } | null)?.photos;
      photoCount.set(row.id, Array.isArray(photos) ? photos.length : 0);
    }

    const { data: offers } = await sb
      .from("marketplace_quotes")
      .select(
        `case_id, binder_id, ${BINDER_OFFER_COLUMNS}`,
      )
      .in("case_id", caseIds)
      .eq("binder_id", binder!.id);

    // Seul l'atelier RETENU lit une conversation (et seulement ses audiences) : un atelier invité ou
    // disponible n'y a aucun droit, ses messages ne comptent donc pas — 0, jamais un compte qui les trahirait.
    const readableByCase = new Map<string, readonly string[]>();
    for (const match of matches) {
      if (match.state !== "selected") continue;
      const matchedCase = (cases ?? []).find((c) => c.id === match.case_id);
      if (!matchedCase || (commercialOriginOf(matchedCase.acquisition_origin) === "workshop_client" && matchedCase.referred_binder_id !== binder!.id)) continue;
      const brandRaw = matchedCase.brand;
      const brand = isMarketplaceBrand(brandRaw ?? "") ? (brandRaw as "MA_RELIURE" | "FINE_BINDERY") : "MA_RELIURE";
      readableByCase.set(
        match.case_id,
        readableAudiences("binder", workshopDirectMessaging(matchedCase.acquisition_origin, marketplaceBrandConfig(brand).messaging.customerWorkshopDirectMessaging)),
      );
    }
    const unread = await unreadCountsByCase(sb, caseIds, context.userId, readableByCase);

    return matches.filter(match => { const row = (cases ?? []).find(c => c.id === match.case_id); return !!row && (commercialOriginOf(row.acquisition_origin) === "oppe" || row.referred_binder_id === binder!.id); }).map((match) => {
      const row = (cases ?? []).find((c) => c.id === match.case_id);
      const offer = (offers ?? []).find((candidate) => candidate.case_id === match.case_id);
      return {
        caseId: match.case_id,
        state: offer?.state ?? match.state,
        offeredAt: offer?.offered_at ?? match.offered_at ?? match.invited_at,
        binderPayoutCents: offer?.binder_payout_cents ?? match.binder_payout_cents,
        currency: offer?.currency ?? match.currency,
        reference: row?.reference ?? "",
        caseStatus: row?.status ?? "",
        acquisitionOrigin: row?.acquisition_origin ?? "MA_RELIURE_ACQUIRED",
        preferredLanguage: row?.preferred_language ?? null,
        submissionLocale: row?.submission_locale ?? null,
        createdAt: row?.created_at ?? match.invited_at,
        title: titles.get(match.case_id) ?? row?.reference ?? "",
        clientName: row && (match.state === "selected" || (commercialOriginOf(row.acquisition_origin) === "workshop_client" && row.referred_binder_id === binder!.id)) ? dossierById.get(row.dossier_id)?.visitor_name ?? null : null,
        summary: summaries.get(match.case_id) ?? "",
        photoCount: photoCount.get(match.case_id) ?? 0,
        unreadCount: unread.get(match.case_id) ?? 0,
      };
    });
  });

export const getBinderCase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.parse(data))
  .handler(async ({ context, data }) => {
    const sb = await admin();
    const binder = await findBinderForUser(sb, context.userId);
    if (!binder) fail(403, "Aucun profil de relieur n'est associé à ce compte.");
    if (!workshopCanWork(binder!.status)) fail(403, "Cet atelier est suspendu : l'accès aux demandes est fermé.");

    // Une demande issue d'une page FineBindery devient visible dès que
    // l'atelier ouvre son espace, même si l'administration n'a pas encore
    // consulté sa propre liste depuis la soumission.
    await reconcileCaseTriage(sb);

    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    const viewer: Viewer = { role: "binder", binderId: binder!.id };
    const facts = {
      invitedBinderIds: caseContext.invitedBinderIds,
      selectedBinderId: caseContext.selectedBinderId,
      customerUserId: caseContext.customerUserId,
    };
    // Answered on the server, from rows, never from anything the client sent.
    if (!canViewCase(viewer, facts)) fail(403, "Ce dossier ne vous a pas été confié.");

    const ownClient = commercialOriginOf(caseContext.row.acquisition_origin) === "workshop_client" && caseContext.row.referred_binder_id === binder!.id;
    const disclosure = ownClient ? "full" : caseDisclosure(viewer, facts);
    const view = await buildCaseView(sb, caseContext, disclosure);

    const { data: offer } = await sb
      .from("marketplace_quotes")
      .select(
        BINDER_OFFER_COLUMNS,
      )
      .eq("case_id", data.caseId)
      .eq("binder_id", binder!.id)
      .maybeSingle();

    return {
      view,
      offer: ownClient ? null : offer ?? null,
      ownClient,
      assigned: caseContext.selectedBinderId === binder!.id,
      caseStatus: caseContext.row.status,
      brand: caseContext.row.brand,
      acquisitionOrigin: caseContext.row.acquisition_origin,
      preferredLanguage: caseContext.row.preferred_language,
      submissionLocale: caseContext.row.submission_locale,
      canRespond: !ownClient && offer?.state === "offered",
    };
  });

export const respondToBinderOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    z
      .object({
        caseId: z.string().uuid(),
        accept: z.boolean(),
        reasonCode: z.enum(OFFER_DECLINE_REASONS).optional().nullable(),
        reasonDetail: z.string().trim().max(500).optional().nullable(),
        /**
         * « J'aurais accepté à tant. » La donnée la plus honnête du système :
         * révélée par une décision réelle plutôt que déclarée dans un
         * entretien. Elle n'a de sens qu'après un refus pour rémunération.
         */
        minimumRequiredPayoutCents: z.number().int().positive().optional().nullable(),
        /** Délai de réalisation, en jours, auquel l'atelier s'engage en acceptant. */
        leadTimeDays: z.number().int().min(1).max(365).optional().nullable(),
      })
      .superRefine((value, ctx) => {
        if (!value.accept && !value.reasonCode)
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Un motif de refus est requis." });
        if (!value.accept && value.reasonCode === "other" && !value.reasonDetail)
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Précisez le motif du refus." });
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const sb = await admin();
    const binder = await findBinderForUser(sb, context.userId);
    if (!binder) fail(403, "Aucun profil de relieur n'est associé à ce compte.");
    if (!workshopCanWork(binder!.status)) fail(403, "Cet atelier est suspendu : l'accès aux demandes est fermé.");
    // La réponse est enregistrée avant l'alerte : rien dans l'alerte ne peut la faire échouer.
    const alertAnswer = async (accepted: boolean) => {
      try {
        const { alertOfferAnswer } = await import("@/marketplace/notifications/offerNotices.server");
        await alertOfferAnswer(sb, {
          caseId: data.caseId,
          binderId: binder!.id,
          workshopName: binder!.workshop_name || binder!.display_name || "L'atelier",
          accepted,
          leadTimeDays: data.leadTimeDays,
          reasonCode: data.reasonCode,
          testWorkshop: Boolean(binder!.is_demo),
        });
      } catch (err) {
        console.error("[offer-answer-alert] module-failed", { caseId: data.caseId, err });
      }
    };
    if (data.accept) {
      if (!data.leadTimeDays) fail(422, "Indiquez le délai de réalisation que vous vous engagez à tenir.");
      const { data: accepted, error: acceptError } = await sb.rpc("marketplace_accept_workshop_offer", {
        p_case_id: data.caseId,
        p_binder_id: binder!.id,
        p_lead_time_days: data.leadTimeDays!,
        p_actor_user_id: context.userId,
      });
      if (acceptError) fail(409, acceptError.message);
      await alertAnswer(true);
      return accepted;
    }
    const { data: result, error } = await sb.rpc("marketplace_respond_to_offer", {
      p_case_id: data.caseId,
      p_binder_id: binder!.id,
      p_accept: data.accept,
      // La fonction Postgres accepte NULL (TEXT sans NOT NULL, voir
      // 20260908210000_managed_pricing_offers.sql) ; les types générés par
      // cette version de la CLI Supabase les déclarent à tort non-nullables
      // pour les arguments de fonction — un cast, pas une triche sur le
      // contrat réel de la fonction.
      p_reason_code: (data.reasonCode ?? null) as unknown as string,
      p_reason_detail: (data.reasonDetail ?? null) as unknown as string,
      p_actor_user_id: context.userId,
    });
    if (error) fail(409, error.message);

    // Enregistré à côté de la réponse, jamais dans la procédure : ce montant
    // n'a aucun effet sur l'issue de l'offre. Il alimente l'analyse tarifaire
    // et rien d'autre — le Pricebook ne bouge que par décision humaine.
    const wantsMore =
      !data.accept &&
      data.reasonCode === "payout_insufficient" &&
      typeof data.minimumRequiredPayoutCents === "number";
    if (wantsMore) {
      await sb
        .from("marketplace_case_matches")
        .update({ minimum_required_payout_cents: data.minimumRequiredPayoutCents })
        .eq("case_id", data.caseId)
        .eq("binder_id", binder!.id);
      await sb.from("marketplace_events").insert({
        case_id: data.caseId,
        binder_id: binder!.id,
        actor_user_id: context.userId,
        event_type: "payout_floor_declared",
        metadata: { minimum_required_payout_cents: data.minimumRequiredPayoutCents },
      });
    }
    await alertAnswer(false);
    return result;
  });

// ---------------------------------------------------------------------------
// Customer — their own books
// ---------------------------------------------------------------------------

/**
 * The rapprochement pass. Runs before a customer's own list so an account
 * created after the fact finds the book it submitted anonymously — and only
 * ever on cases nobody owns, with an address the identity provider says it
 * verified. Everything downstream reads customer_user_id and nothing else.
 */
async function attachVerifiedEmailCases(
  sb: Supa,
  userId: string,
  claims: Record<string, unknown>,
): Promise<void> {
  const verifiedEmail = verifiedEmailFromClaims(claims);
  if (!verifiedEmail) return;
  await claimCasesByVerifiedEmail(sb, userId, verifiedEmail);
}

export const listMyCustomerCases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sb = await admin();
    await attachVerifiedEmailCases(sb, context.userId, context.claims);

    // Ownership is the only filter. A case this account has not claimed is
    // not in this list, whatever e-mail the visitor originally typed.
    const { data: cases } = await sb
      .from("marketplace_cases")
      .select(
        "id, reference, status, brand, acquisition_origin, dossier_id, created_at, customer_price_cents, pricing_status, pricing_currency",
      )
      .eq("customer_user_id", context.userId)
      .order("created_at", { ascending: false });

    const caseIds = (cases ?? []).map((row) => row.id);
    // Seuls les messages des audiences que ce client peut lire comptent dans ses non-lus (Fine Bindery :
    // le concierge est son seul interlocuteur — jamais un message d'atelier).
    const readableAudiencesByCase = new Map(
      (cases ?? []).map((row) => {
        const brand = isMarketplaceBrand(row.brand) ? row.brand : "MA_RELIURE";
        return [
          row.id,
          readableAudiences("customer", workshopDirectMessaging(row.acquisition_origin, marketplaceBrandConfig(brand).messaging.customerWorkshopDirectMessaging)),
        ] as const;
      }),
    );
    const [unread, openDecisions] = await Promise.all([
      unreadCountsByCase(sb, caseIds, context.userId, readableAudiencesByCase),
      caseIds.length === 0
        ? Promise.resolve({ data: [] as { case_id: string }[] })
        : sb.from("marketplace_decisions").select("case_id").eq("status", "open").in("case_id", caseIds),
    ]);
    const openDecisionCaseIds = new Set((openDecisions.data ?? []).map((row) => row.case_id));

    const results = [];
    for (const row of cases ?? []) {
      // Le titre d'un livre est ce que le client a écrit ; le nom de la Mission
      // ("Reliure — présenter mon livre") est le même pour tous ses projets et
      // ne sert que de repli, comme dans `projectCase`.
      const caseContext = await loadCaseContext(sb, row.id);
      const locale: CaseLocale = row.brand === "FINE_BINDERY" ? "en-US" : "fr-FR";
      const intentLine = caseContext?.brief.confirmedInformation.find(
        (line) => line.fieldKey === CASE_ANSWER_KEYS.intent,
      );
      // Même règle que le détail : un prix n'est montré que validé par un humain.
      const ownClient = commercialOriginOf(row.acquisition_origin) === "workshop_client";
      const priceValidated = !ownClient && row.pricing_status === "validated";
      const [commerce, thumbnailUrl] = await Promise.all([
        ownClient ? Promise.resolve(NO_OPPE_COMMERCE) : loadCustomerCommerce(sb, row.id, { priceValidated, customerPriceCents: row.customer_price_cents, caseStatus: row.status }),
        caseContext ? signFirstCasePhoto(sb, caseContext.answers, caseContext.sessionId) : Promise.resolve(null),
      ]);
      const validatedPriceCents = priceValidated ? row.customer_price_cents : null;
      const amountCents = commerce.proposal?.totalTtcCents ?? validatedPriceCents;
      results.push({
        id: row.id,
        commercialOrigin: commercialOriginOf(row.acquisition_origin),
        status: row.status,
        createdAt: row.created_at,
        title:
          caseContext?.profile.title?.trim() ||
          caseContext?.brief.missionName?.trim() ||
          row.reference,
        projectType: intentLine ? publicCopy(locale, intentLine.value) : null,
        thumbnailUrl,
        currency: row.pricing_currency,
        amountCents,
        amountIncludesTax: commerce.proposal?.totalTtcCents != null,
        hasPrice: validatedPriceCents !== null,
        proposalAccepted: commerce.proposalAccepted,
        proposalAcceptable: commerce.canAccept,
        paymentEligible: commerce.paymentEligible,
        paid: commerce.paidAt !== null,
        unreadCount: unread.get(row.id) ?? 0,
        actionRequired: openDecisionCaseIds.has(row.id),
      });
    }
    return results;
  });

export const getMyCustomerCase = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => uuid.parse(data))
  .handler(async ({ context, data }) => {
    const sb = await admin();
    const caseContext = await loadCaseContext(sb, data.caseId);
    if (!caseContext) fail(404, "Dossier introuvable");

    const viewer: Viewer = { role: "customer", userId: context.userId };
    const facts = {
      invitedBinderIds: caseContext.invitedBinderIds,
      selectedBinderId: caseContext.selectedBinderId,
      customerUserId: caseContext.customerUserId,
    };
    if (!canViewCase(viewer, facts)) fail(403, "Ce dossier n'est pas le vôtre.");

    // Seul le portail client traduit : l'atelier et l'admin (getBinderCase,
    // getMarketplaceCase) restent français quelle que soit la marque.
    const brand = isMarketplaceBrand(caseContext.row.brand) ? caseContext.row.brand : "MA_RELIURE";
    const locale: CaseLocale = brand === "FINE_BINDERY" ? "en-US" : "fr-FR";
    const view = await buildCaseView(sb, caseContext, caseDisclosure(viewer, facts), locale);

    const ownClient = commercialOriginOf(caseContext.row.acquisition_origin) === "workshop_client";
    const { data: selected } = await sb
      .from("marketplace_case_matches")
      .select("binder_id, selected_at")
      .eq("case_id", data.caseId)
      .eq("state", "selected")
      .eq("binder_id", caseContext.selectedBinderId ?? "00000000-0000-0000-0000-000000000000")
      .maybeSingle();
    const { data: binder } = selected
      ? await sb
          .from("marketplace_binders")
          .select(
            "id, display_name, workshop_name, city, bio, avatar_path, years_experience, rating_avg, rating_count",
          )
          .eq("id", selected.binder_id)
          .maybeSingle()
      : { data: null };
    const skills = binder ? await skillsByBinder(sb, [binder.id]) : new Map<string, string[]>();

    // Le bouton « Payer »/« Pay securely » ne doit jamais apparaître pour un
    // dossier dont le Checkout échouerait à coup sûr (§11 du brief du
    // 17 septembre 2026) — même garde-fou que `createCommercialCheckoutSession`
    // (`checkoutEligibility`, voir customerCommerce.server.ts), relu ici,
    // jamais recalculé côté navigateur. `commerce.proposal` est la vue client
    // en liste blanche : ni rémunération d'atelier, ni marge, ni règle.
    const commerce = ownClient ? NO_OPPE_COMMERCE : await loadCustomerCommerce(sb, data.caseId, {
      priceValidated: caseContext.row.pricing_status === "validated",
      customerPriceCents: caseContext.row.customer_price_cents,
      caseStatus: caseContext.row.status,
    });
    // The owner may see only the transport milestones of their own paid case.
    // The journal itself is private to the workshop; never return its raw JSON,
    // photographs, addresses or receipt proofs to the customer portal.
    let shippingJourney: ReturnType<typeof customerJourney> = [];
    if (commerce.paidAt) {
      const { data: work, error: workError } = await sb.from("marketplace_binder_works")
        .select("id")
        .eq("case_id", data.caseId)
        .maybeSingle();
      if (workError) throw workError;
      if (work) {
        const { data: milestones, error: milestonesError } = await sb
          .from("marketplace_work_logistics_events")
          .select("kind, created_at, details")
          .eq("work_id", work.id)
          .order("sequence", { ascending: true });
        if (milestonesError) throw milestonesError;
        shippingJourney = customerJourney(milestones ?? []);
      }
    }
    const intentLine = caseContext.brief.confirmedInformation.find(
      (line) => line.fieldKey === CASE_ANSWER_KEYS.intent,
    );
    // La commande payée a son propre cycle (réalisation, fin, annulation) : son statut, rien d'autre.
    const { data: oppeOrder } = ownClient ? {data:null} : await sb
      .from("marketplace_oppe_orders")
      .select("status")
      .eq("case_id", data.caseId)
      .maybeSingle();
    const { count: openDecisions } = await sb
      .from("marketplace_decisions")
      .select("id", { count: "exact", head: true })
      .eq("case_id", data.caseId)
      .eq("status", "open");

    return {
      case: {
        id: caseContext.row.id,
        brand,
        commercialOrigin: commercialOriginOf(caseContext.row.acquisition_origin),
        preferredLanguage: caseContext.row.preferred_language,
        workshopAssigned: caseContext.selectedBinderId !== null,
        reference: caseContext.row.reference,
        status: caseContext.row.status,
        customerPriceCents:
          !ownClient && caseContext.row.pricing_status === "validated"
            ? caseContext.row.customer_price_cents
            : null,
        currency: caseContext.row.pricing_currency,
        priceIncludes: ownClient ? [] : caseContext.row.price_includes,
        createdAt: caseContext.row.created_at,
        projectType: intentLine ? publicCopy(locale, intentLine.value) : null,
        paymentEligible: commerce.paymentEligible,
        canAcceptProposal: commerce.canAccept,
        paidAt: commerce.paidAt,
        orderStatus: (oppeOrder?.status ?? null) as "paid" | "in_production" | "completed" | "cancelled" | null,
        openDecisions: openDecisions ?? 0,
        // `concierge` : le client n'écrit jamais à l'atelier (Fine Bindery).
        messagingChannel: workshopDirectMessaging(caseContext.row.acquisition_origin, marketplaceBrandConfig(brand).messaging.customerWorkshopDirectMessaging)
          ? ("direct" as const)
          : ("concierge" as const),
      },
      proposal: commerce.proposal,
      shippingJourney,
      view,
      selectedBinder: binder
        ? {
            ...binder,
            skills: skills.get(binder.id) ?? [],
            selectedAt: selected?.selected_at ?? null,
          }
        : null,
    };
  });

/**
 * Attach an anonymously submitted project to the signed-in account, using the
 * secure summary link Métré already sent the visitor.
 *
 * No new token system: the proof is `build_dossier_access_tokens` — 256-bit,
 * hashed, expiring, revocable — resolved in caseRepository.server.ts.
 *
 * Idempotent: claiming a project this account already owns succeeds and
 * changes nothing. A project owned by someone else is refused, and ownership
 * is never transferred by this path — moving a case between accounts is a
 * support action, not a self-service one.
 */
export const claimMarketplaceCase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) =>
    // Accepts the whole link people paste out of their e-mail, not just the
    // bare token. Bounded so pasting an entire message is rejected cheaply.
    z.object({ link: z.string().min(1).max(2000) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const token = extractAccessToken(data.link);
    if (!token) fail(422, "Ce lien ne semble pas être un lien de suivi de projet.");

    const sb = await admin();
    const found = await resolveCaseByAccessToken(sb, token!);
    // Unknown, revoked, expired, or no case behind it — one answer for all of
    // them, so this can never be used to probe which tokens exist.
    if (!found) fail(404, "Ce lien de suivi n'est plus valable.");

    const decision = decideClaim({
      currentOwnerId: found!.currentOwnerId,
      requesterId: context.userId,
    });
    if (!decision.allowed) fail(409, decision.reason ?? "Ce projet ne peut pas être rattaché.");
    if (decision.alreadyOwned) return { caseId: found!.caseId, alreadyOwned: true };

    // The conditional write is what actually settles a race between two
    // accounts claiming the same project at the same moment.
    const won = await assignCaseOwner(sb, found!.caseId, context.userId, "access_token");
    if (!won) fail(409, "Ce projet est déjà rattaché à un autre compte.");

    return { caseId: found!.caseId, alreadyOwned: false };
  });
