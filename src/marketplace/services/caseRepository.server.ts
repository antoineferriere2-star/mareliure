/**
 * The only server module that reads Métré's own tables on the marketplace's
 * behalf.
 *
 * Everything else in `src/marketplace/services/` calls in here and receives a
 * `CaseView` or a `CaseProfile` — never a `build_dossiers` row. That is what
 * keeps the coupling to one file (docs/reliure-marketplace-architecture.md
 * §F.1) and, day to day, what keeps a customer's e-mail from reaching a
 * relieur who has not been chosen.
 *
 * Server-only: uses the service-role client, which is the sole way to read
 * `build_*` at all — their RLS denies anon and authenticated outright, and this
 * migration changed none of it.
 */
import { alertCustomerSpaceOpened } from "@/marketplace/notifications/adminEventAlerts.server";
import { notifyWorkshopOfNewRequest } from "@/marketplace/notifications/offerNotices.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { ProjectBrief } from "@/build/schema/brief";
import type { Answers } from "@/build/schema/answers";
import type { PricingComponent } from "@/marketplace/pricing/pricing.types";
import { extractPhotoReferences } from "@/build/engine/visitorSummary";
import { INSPIRATION_PHOTOS_BUCKET } from "@/build/storage/inspirationPhotosBucket";
import { buildCaseProfile, type CaseProfile } from "@/marketplace/cases/caseProfile";
import { normalizeEmail } from "@/marketplace/cases/ownership";
import { triageCase } from "@/marketplace/cases/triage";
import { REFERRAL_ANSWER_KEY } from "@/marketplace/binders/referral";
import { FERRIERE_SITE_SOURCE, missionBoundWorkshopId } from "@/marketplace/binders/missionWorkshop";
import { FINE_BINDERY_PREFERRED_LANGUAGE_KEY, FINE_BINDERY_SUBMISSION_LOCALE_KEY, PROFILE_REQUEST_SOURCE, PROFILE_SOURCE_ANSWER_KEY } from "@/marketplace/binders/fineBinderyProfile";
import {
  projectCase,
  type CaseLocale,
  type CaseView,
  type CaseViewPhoto,
} from "@/marketplace/cases/dossierProjection";
import type { CaseDisclosure } from "@/marketplace/permissions";
import { commercialOriginOf } from "@/marketplace/cases/commercialOrigin";
import { workshopCanWork } from "@/marketplace/binders/workshopStatus";

type Supa = SupabaseClient<Database>;

const SIGNED_URL_TTL_SECONDS = 3600;

export interface CaseRow {
  id: string;
  dossier_id: string;
  reference: string;
  status: string;
  brand: string;
  acquisition_origin: string;
  pricing_derogation_reason?: string | null;
  preferred_language: string | null;
  submission_locale: string | null;
  referred_binder_id: string | null;
  manual_review_required: boolean;
  heritage_flag: boolean;
  declared_value_band: string | null;
  triage_flags: string[];
  triaged_at: string | null;
  admin_notes: string | null;
  customer_user_id: string | null;
  claimed_at: string | null;
  claim_method: string | null;
  pricing_status: string;
  suggested_customer_price_cents: number | null;
  suggested_binder_payout_cents: number | null;
  customer_price_cents: number | null;
  binder_payout_cents: number | null;
  pricing_currency: string;
  pricing_confidence: string | null;
  pricing_reason_codes: string[];
  pricing_components: PricingComponent[] | null;
  pricing_low_estimate_cents: number | null;
  pricing_high_estimate_cents: number | null;
  pricing_reference_count: number | null;
  pricing_rule_version: string | null;
  // Migration 20260916110000 : pricebookReferenceCents relu dossier par
  // dossier (audit §3.1) — null tant qu'une entrée du Pricebook publiée ne
  // couvre pas chaque travail du dossier.
  pricing_pricebook_reference_cents: number | null;
  pricing_price_bound_by: string | null;
  price_includes: string[];
  pricing_generated_at: string | null;
  pricing_validated_at: string | null;
  pricing_validated_by: string | null;
  created_at: string;
  // Colonnes des migrations 20260913090000 (modes de pricing) et
  // 20260916090000 (marque) — absentes de la sélection d'origine, ajoutées
  // ici plutôt que par une requête séparée à chaque appelant.
  pricing_mode: string | null;
  deposit_cents: number | null;
  base_service_price_cents: number | null;
  brand_multiplier_bps: number | null;
  service_price_cents: number | null;
  tax_status: string;
}

export interface OwnedDossier {
  dossierId: string;
  caseId: string;
  currentOwnerId: string | null;
}

export interface CaseContext {
  row: CaseRow;
  brief: ProjectBrief;
  profile: CaseProfile;
  answers: Answers;
  /** Session runtime du Dossier : seules ses photos sont signées (audit sécurité du 16/10, P1). */
  sessionId: string | null;
  /** Canonical ownership — the only thing that authorises a customer. */
  customerUserId: string | null;
  /**
   * From the Dossier, for display to the admin and to the chosen relieur only.
   * Never an authorisation input: see permissions.ts.
   */
  customerEmail: string | null;
  customerName: string | null;
  invitedBinderIds: string[];
  selectedBinderId: string | null;
}

/**
 * The answers behind a Dossier, read through its runtime session.
 *
 * Raw answers rather than the Brief because the marketplace branches on stable
 * machine values, not on French labels — see caseProfile.ts. Absent for a
 * Dossier whose session was deleted, in which case the profile degrades to
 * empty rather than failing: a case with no answers is still a case an admin
 * must be able to open and cancel.
 */
async function loadAnswers(sb: Supa, sessionId: string | null): Promise<Answers> {
  if (!sessionId) return {};
  const { data } = await sb
    .from("build_runtime_sessions")
    .select("answers")
    .eq("id", sessionId)
    .maybeSingle();
  return ((data?.answers as Answers | null) ?? {}) as Answers;
}

export async function loadCaseContext(sb: Supa, caseId: string): Promise<CaseContext | null> {
  const { data: row, error } = await sb
    .from("marketplace_cases")
    .select(
      "id, dossier_id, reference, status, brand, acquisition_origin, preferred_language, submission_locale, referred_binder_id, manual_review_required, heritage_flag, declared_value_band, triage_flags, triaged_at, admin_notes, customer_user_id, claimed_at, claim_method, pricing_status, suggested_customer_price_cents, suggested_binder_payout_cents, customer_price_cents, binder_payout_cents, pricing_currency, pricing_confidence, pricing_reason_codes, pricing_components, pricing_low_estimate_cents, pricing_high_estimate_cents, pricing_reference_count, pricing_rule_version, pricing_pricebook_reference_cents, pricing_price_bound_by, price_includes, pricing_generated_at, pricing_validated_at, pricing_validated_by, created_at, pricing_mode, deposit_cents, base_service_price_cents, brand_multiplier_bps, service_price_cents, tax_status, pricing_derogation_reason",
    )
    .eq("id", caseId)
    .maybeSingle();
  if (error) throw error;
  if (!row) return null;

  const { data: dossier, error: dossierError } = await sb
    .from("build_dossiers")
    .select("content, visitor_email, visitor_name, session_id")
    .eq("id", row.dossier_id)
    .maybeSingle();
  if (dossierError) throw dossierError;
  if (!dossier) return null;

  const answers = await loadAnswers(sb, dossier.session_id);

  const { data: matches, error: matchError } = await sb
    .from("marketplace_case_matches")
    .select("binder_id, state")
    .eq("case_id", caseId);
  if (matchError) throw matchError;

  return {
    row: row as CaseRow,
    brief: dossier.content as unknown as ProjectBrief,
    profile: buildCaseProfile(answers),
    answers,
    sessionId: dossier.session_id,
    customerUserId: row.customer_user_id,
    customerEmail: dossier.visitor_email,
    customerName: dossier.visitor_name,
    invitedBinderIds: (matches ?? []).filter(m => commercialOriginOf(row.acquisition_origin) === "oppe" || m.binder_id === row.referred_binder_id).map((m) => m.binder_id),
    selectedBinderId: (matches ?? []).find((m) => m.state === "selected" && (commercialOriginOf(row.acquisition_origin) === "oppe" || m.binder_id === row.referred_binder_id))?.binder_id ?? null,
  };
}

/**
 * Resolve Métré's own summary access token to the case behind it.
 *
 * This is the possession proof the claim rests on, and it deliberately reuses
 * `build_dossier_access_tokens` — the 256-bit, hashed, expiring, revocable
 * token Métré already mints for every submission — rather than introducing a
 * second token system the marketplace would have to secure, rotate and revoke
 * on its own.
 *
 * Returns null for every failure alike: unknown, revoked, expired, or pointing
 * at a Dossier with no case. A caller must never be able to tell which,
 * because that distinction would turn this into an oracle for guessing tokens.
 */
export async function resolveCaseByAccessToken(
  sb: Supa,
  rawToken: string,
): Promise<OwnedDossier | null> {
  const { hashAccessToken } = await import("@/build/services/dossierAccessToken.server");

  const { data: token } = await sb
    .from("build_dossier_access_tokens")
    .select("dossier_id, expires_at, revoked_at")
    .eq("token_hash", hashAccessToken(rawToken))
    .maybeSingle();
  if (!token || token.revoked_at) return null;
  if (token.expires_at && new Date(token.expires_at).getTime() <= Date.now()) return null;

  const { data: row } = await sb
    .from("marketplace_cases")
    .select("id, dossier_id, customer_user_id")
    .eq("dossier_id", token.dossier_id)
    .maybeSingle();
  if (!row) return null;

  return { dossierId: row.dossier_id, caseId: row.id, currentOwnerId: row.customer_user_id };
}

/**
 * Write the claim, conditionally.
 *
 * The `is("customer_user_id", null)` filter is the whole safety property: two
 * accounts racing to claim the same case cannot both win, whatever the
 * decision function concluded a moment earlier. A zero-row result means
 * somebody else got there first, and the caller reports the refusal.
 */
export async function assignCaseOwner(
  sb: Supa,
  caseId: string,
  userId: string,
  method: "access_token" | "verified_email",
): Promise<boolean> {
  const { data } = await sb
    .from("marketplace_cases")
    .update({
      customer_user_id: userId,
      claimed_at: new Date().toISOString(),
      claim_method: method,
    })
    .eq("id", caseId)
    .is("customer_user_id", null)
    .select("id");
  const claimed = (data ?? []).length > 0;
  if (claimed) await alertCustomerSpaceOpened(sb, [caseId]);
  return claimed;
}

/**
 * Attach every unclaimed case whose Dossier carries this verified address.
 *
 * The one place e-mail still does anything. It runs when a customer opens
 * their own list, so the account they just created finds the book they
 * submitted before it existed. Only ever touches rows nobody owns, and only
 * with an address the identity provider says it verified — see
 * `verifiedEmailFromClaims`.
 */
export async function claimCasesByVerifiedEmail(
  sb: Supa,
  userId: string,
  verifiedEmail: string,
): Promise<number> {
  const wanted = normalizeEmail(verifiedEmail);
  if (!wanted) return 0;

  // Exact equality on the normalised address, decided by the database
  // (`lower(btrim(visitor_email)) = wanted`). Never a pattern operator: `_` and
  // `%` are wildcards in LIKE/ILIKE, so `marie_dupont@…` would also have matched
  // `marieXdupont@…` — another visitor's Dossier.
  const { data: matched, error } = await sb.rpc("marketplace_dossier_ids_for_verified_email", {
    p_email: wanted,
  });
  // Fail closed: if the lookup cannot run, nothing is attached (the customer still
  // has the access link), never a looser fallback.
  if (error) return 0;
  const dossierIds = (matched ?? []) as string[];
  if (dossierIds.length === 0) return 0;

  const { data: claimed } = await sb
    .from("marketplace_cases")
    .update({
      customer_user_id: userId,
      claimed_at: new Date().toISOString(),
      claim_method: "verified_email",
    })
    .in("dossier_id", dossierIds)
    .is("customer_user_id", null)
    .select("id");
  await alertCustomerSpaceOpened(sb, (claimed ?? []).map((row) => row.id as string));
  return (claimed ?? []).length;
}

/**
 * Resolve an atelier's public referral slug — `/a/:slug` — to the workshop it
 * names. Since the pivot an atelier no longer waits for Ma Reliure's approval:
 * only a rejected or suspended workshop (workshopStatus.ts) resolves to
 * nothing, the same way an unknown one does — a visitor cannot tell the
 * difference, and neither ends up creating a case.
 */
export async function resolveApprovedBinderBySlug(
  sb: Supa,
  slug: string,
): Promise<{ binderId: string; displayName: string } | null> {
  const { data } = await sb
    .from("marketplace_binders")
    .select("id, display_name, workshop_name, status")
    .eq("personal_referral_slug", slug)
    // Un lien d'atelier de test ne crée jamais un projet réel.
    .eq("is_demo", false)
    .maybeSingle();
  if (!data || !workshopCanWork(data.status)) return null;
  return { binderId: data.id, displayName: data.workshop_name ?? data.display_name };
}

/**
 * Same rule as resolveApprovedBinderBySlug, by identifier: used when the
 * Mission itself names the workshop (missionWorkshop.ts). A suspended or
 * demo workshop resolves to nothing, and the case falls back to manual review.
 */
export async function resolveApprovedBinderById(
  sb: Supa,
  binderId: string,
): Promise<{ binderId: string; displayName: string } | null> {
  const { data } = await sb
    .from("marketplace_binders")
    .select("id, display_name, workshop_name, status")
    .eq("id", binderId)
    .eq("is_demo", false)
    .maybeSingle();
  if (!data || !workshopCanWork(data.status)) return null;
  return { binderId: data.id, displayName: data.workshop_name ?? data.display_name };
}

/** A FineBindery page can attribute a request only while it is still public. */
export async function resolvePublishedFineBinderyBinderBySlug(
  sb: Supa,
  slug: string,
): Promise<{ binderId: string; displayName: string } | null> {
  const { data } = await sb
    .from("marketplace_binders")
    .select("id, display_name, workshop_name, status")
    .eq("personal_referral_slug", slug)
    .eq("public_profile_status", "published")
    .eq("is_demo", false)
    .maybeSingle();
  if (!data || !workshopCanWork(data.status)) return null;
  return { binderId: data.id, displayName: data.workshop_name ?? data.display_name };
}

/**
 * Signed URLs for the visitor's photos, from whichever bucket each one came
 * from. Storage paths are never handed to a browser — the URL expires, the
 * path would not.
 */
export async function signCasePhotos(sb: Supa, answers: Answers, sessionId: string | null): Promise<CaseViewPhoto[]> {
  const refs = extractPhotoReferences(answers, sessionId);
  const photos: CaseViewPhoto[] = [];
  for (const ref of refs) {
    const bucket = ref.bucket ?? INSPIRATION_PHOTOS_BUCKET;
    const { data } = await sb.storage
      .from(bucket)
      .createSignedUrl(ref.path, SIGNED_URL_TTL_SECONDS);
    photos.push({ url: data?.signedUrl ?? null, caption: ref.caption ?? null });
  }
  return photos;
}

/**
 * One signed URL, for the thumbnail on a customer's project list — same private
 * buckets and same expiring signature as `signCasePhotos`, just not all of them
 * for a screen that only shows the first.
 */
export async function signFirstCasePhoto(sb: Supa, answers: Answers, sessionId: string | null): Promise<string | null> {
  const [ref] = extractPhotoReferences(answers, sessionId);
  if (!ref) return null;
  const { data } = await sb.storage
    .from(ref.bucket ?? INSPIRATION_PHOTOS_BUCKET)
    .createSignedUrl(ref.path, SIGNED_URL_TTL_SECONDS);
  return data?.signedUrl ?? null;
}

/** The projection, at the disclosure level the caller has already been granted. */
export async function buildCaseView(
  sb: Supa,
  context: CaseContext,
  disclosure: CaseDisclosure,
  locale?: CaseLocale,
): Promise<CaseView> {
  return projectCase({
    reference: context.row.reference,
    brief: commercialOriginOf(context.row.acquisition_origin) === "workshop_client" ? { ...context.brief, constraints: context.brief.constraints.map(line => line.label === "Prix Ma Reliure" ? { ...line, label: "Devis atelier", value: "L’atelier établit son devis et facture directement son client." } : line) } : context.brief,
    profile: context.profile,
    disclosure,
    photos: await signCasePhotos(sb, context.answers, context.sessionId),
    manualReviewRequired: context.row.manual_review_required,
    locale,
  });
}

/**
 * Triage every case the ingestion trigger created but nobody has classified.
 *
 * The trigger is deliberately dumb — it makes the row and computes nothing —
 * so that the marketplace's commercial policy stays in TypeScript rather than
 * in a Postgres function. This is the other half of that arrangement, run
 * whenever the admin opens the list. Idempotent: it only ever touches rows
 * where `triaged_at IS NULL`.
 */
export async function reconcileCaseTriage(sb: Supa): Promise<number> {
  // Repair first, triage second. The ingestion trigger swallows its own
  // failures so it can never roll back a visitor's submission, which means a
  // Dossier can exist with no case — and so can every Dossier submitted before
  // its Mission was enrolled. This makes both whole before anything is
  // classified. The reference sequence lives in Postgres, so the backfill does
  // too rather than allocating references from two places.
  const { error: repairError } = await sb.rpc("marketplace_ingest_missing_cases");
  if (repairError) throw repairError;

  // A lost match response or an older personal-link case must remain visible to
  // its recorded workshop. The server-only repair never changes an existing match.
  const { error: referralRepairError } = await (sb as unknown as SupabaseClient).rpc("marketplace_repair_workshop_referral_matches");
  if (referralRepairError) throw referralRepairError;

  const { data: pending, error } = await sb
    .from("marketplace_cases")
    .select("id, dossier_id, mission_id")
    .is("triaged_at", null)
    .neq("status", "cancelled")
    .limit(200);
  if (error) throw error;
  if (!pending || pending.length === 0) return 0;

  let triaged = 0;
  for (const row of pending) {
    const { data: dossier } = await sb
      .from("build_dossiers")
      .select("session_id")
      .eq("id", row.dossier_id)
      .maybeSingle();
    const answers = await loadAnswers(sb, dossier?.session_id ?? null);
    const triage = triageCase(buildCaseProfile(answers));

    // Resolved here rather than at ingestion for the same reason triage is:
    // the trigger stays dumb, and this pass already runs exactly once per
    // case (triaged_at IS NULL). The slug is an opaque answer key
    // (referral.ts) — it means nothing until re-resolved, server-side,
    // against an approved workshop, which is what makes it impossible for a
    // visitor to fabricate an attribution the way a trusted `?binder_id=`
    // would (§55).
    const referralSlug = answers[REFERRAL_ANSWER_KEY];
    const requestedFineBinderyProfile =
      answers[PROFILE_SOURCE_ANSWER_KEY] === PROFILE_REQUEST_SOURCE;
    // A Mission that belongs to a workshop (its own website) attributes by
    // its identifier, which the visitor cannot choose — never by a slug.
    const boundWorkshopId = missionBoundWorkshopId(row.mission_id);
    const referral = boundWorkshopId
      ? await resolveApprovedBinderById(sb, boundWorkshopId)
      : typeof referralSlug === "string" && referralSlug.trim()
        ? requestedFineBinderyProfile
          ? await resolvePublishedFineBinderyBinderBySlug(sb, referralSlug.trim())
          : await resolveApprovedBinderBySlug(sb, referralSlug.trim())
        : null;
    const fromFineBinderyProfile = !boundWorkshopId && requestedFineBinderyProfile;
    const workshopIntent = !!boundWorkshopId || requestedFineBinderyProfile || (typeof referralSlug === "string" && !!referralSlug.trim());
    const unresolvedReferral = workshopIntent && !referral;
    const supportedLanguages = new Set(["en", "fr", "de", "it", "es"]);
    const rawSubmissionLocale = answers[FINE_BINDERY_SUBMISSION_LOCALE_KEY];
    const rawPreferredLanguage = answers[FINE_BINDERY_PREFERRED_LANGUAGE_KEY];
    const submissionLocale = typeof rawSubmissionLocale === "string" && supportedLanguages.has(rawSubmissionLocale) ? rawSubmissionLocale : null;
    const preferredLanguage = typeof rawPreferredLanguage === "string" && supportedLanguages.has(rawPreferredLanguage) ? rawPreferredLanguage : submissionLocale;

    const { error: updateError } = await sb
      .from("marketplace_cases")
      .update({
        manual_review_required: triage.manualReviewRequired || unresolvedReferral,
        heritage_flag: triage.heritageFlag,
        declared_value_band: triage.declaredValueBand,
        // Stable codes, never sentences. `admin_notes` stays what a human
        // wrote: an earlier version stuffed generated French in there and the
        // back-office split it back apart on newlines — prose used as an API.
        triage_flags: unresolvedReferral ? [...triage.flags, "unresolved_workshop_referral"] : triage.flags,
        triaged_at: new Date().toISOString(),
        ...(requestedFineBinderyProfile ? { submission_locale: submissionLocale, preferred_language: preferredLanguage } : {}),
        ...(workshopIntent
          ? {
              acquisition_origin: fromFineBinderyProfile ? "FINEBINDERY_PROFILE" : "BINDER_REFERRED",
              referred_binder_id: referral?.binderId ?? null,
            }
          : {}),
      })
      .eq("id", row.id)
      .is("triaged_at", null);
    if (updateError) throw updateError;
    triaged += 1;

    if (referral) {
      {
        const { error: matchError } = await sb.from("marketplace_case_matches").upsert({
          case_id: row.id,
          binder_id: referral.binderId,
          state: "invited",
          invited_at: new Date().toISOString(),
        }, { onConflict: "case_id,binder_id", ignoreDuplicates: true });
        if (matchError) throw matchError;
      }
      await sb.from("marketplace_events").insert({
        case_id: row.id,
        binder_id: referral.binderId,
        event_type: fromFineBinderyProfile ? "finebindery_profile_request_attributed" : "binder_referral_attributed",
        metadata: fromFineBinderyProfile
          ? { source: PROFILE_REQUEST_SOURCE }
          : boundWorkshopId ? { source: FERRIERE_SITE_SOURCE } : {},
      });
      // L'atelier rattaché apprend la demande par e-mail ; n'échoue jamais le tri.
      await notifyWorkshopOfNewRequest(sb, { caseId: row.id, binderId: referral.binderId });
    }
  }
  return triaged;
}
