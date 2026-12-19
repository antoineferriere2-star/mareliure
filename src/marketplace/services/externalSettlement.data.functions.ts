import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "@/build/services/adminAuth.server";
import { fail } from "@/build/services/serverError";
import { requireWorkshopAccess, requireWritableWorkshopAccess } from "./workshopAccess.server";

import { wt } from "@/marketplace/i18n/workshopTextMarker";
const id = z.object({ id: z.string().uuid() }).strict();
const evidence = z.string().trim().min(8).max(500);
export const PAYMENT_METHODS = ["virement", "cheque", "especes", "carte", "autre"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
const optional = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);
/** Pourquoi l'accord du circuit externe ne peut pas encore être enregistré (audit #53, C1/C2). */
export type OwnContractBlocker = "seller_identity_missing" | "validity_expired" | "send_first";
export interface OwnContract {
  eligible: boolean; version: string; revision: string; currency: string; totalCents: number; feeCents: number; evidence: string | null;
  /** Client propre sans acompte : le circuit « règlement externe déclaré » s'applique. */
  circuitApplies: boolean;
  /** L'acceptation passe obligatoirement par un accord référencé. */
  agreementRequired: boolean;
  blocker: OwnContractBlocker | null;
}
/** Raison pour laquelle une facture n'a pas de suivi des règlements (aucun accord fabriqué après coup). */
export type SettlementUnavailableReason =
  | "not_issued" | "historical_before_circuits" | "network" | "unverified_contact" | "review_required" | "deposit" | "accepted_without_agreement";
export interface SettlementState {
  eligible: boolean; currency: string; totalCents: number; netCents: number; disputed: boolean;
  reason: SettlementUnavailableReason | null;
  events: {
    id: string; kind: string; amount_cents: number; currency: string; created_at: string;
    /** Absents des écritures antérieures à la phase 1 : `autre`, la note portant l'ancien justificatif libre. */
    payment_method?: PaymentMethod; payment_reference?: string | null; evidence: string | null;
  }[];
}
export type AgreementIdentityState =
  | "complete" | "completed_by_attestation" | "attestation_required" | "profile_identifier_missing" | "seller_changed";
export interface AgreementIdentity {
  agreement: boolean;
  state?: AgreementIdentityState;
  attestation?: { text: string; at: string } | null;
}

async function scope(userId: string) {
  const sb = await admin();
  return { sb, binderId: await requireWorkshopAccess(sb, userId) };
}
async function scopeWrite(userId: string) {
  const sb = await admin();
  return { sb, binderId: await requireWritableWorkshopAccess(sb, userId) };
}
export const getOwnContract = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scope(context.userId);
    const result = await sb.rpc("marketplace_own_contract", { p_quote: data.id, p_binder: binderId, p_actor: context.userId });
    if (result.error) fail(409, wt("Conditions du règlement indisponibles."));
    return result.data as unknown as OwnContract;
  });
export const acceptOwnQuote = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.extend({ evidence, revision: z.string().regex(/^[a-f0-9]{32}$/) }).strict().parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scopeWrite(context.userId);
    const result = await sb.rpc("marketplace_accept_own_quote", { p_quote: data.id, p_binder: binderId, p_actor: context.userId, p_evidence: data.evidence, p_revision: data.revision });
    if (result.error) fail(409, wt("Accord non enregistré. Vérifiez le devis envoyé, son origine et la référence de l'accord client."));
    return { ok: true };
  });
/** État de l'identité vendeur d'un accord déjà enregistré (audit #53, C1). */
export const getAgreementIdentity = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scope(context.userId);
    const result = await sb.rpc("marketplace_own_agreement_identity", { p_quote: data.id, p_binder: binderId, p_actor: context.userId });
    if (result.error) fail(409, wt("Identité du vendeur indisponible."));
    return result.data as unknown as AgreementIdentity;
  });
/**
 * Attestation explicite : l'identifiant ajouté au profil complète l'identité du MÊME vendeur.
 * L'accord reste intact ; un changement de vendeur exige un nouveau devis et un nouvel accord.
 */
export const completeAgreementIdentity = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.extend({ attestation: evidence }).strict().parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scopeWrite(context.userId);
    const result = await sb.rpc("marketplace_complete_own_agreement_identity", { p_quote: data.id, p_binder: binderId, p_actor: context.userId, p_attestation: data.attestation });
    if (result.error) fail(409, wt("Attestation non enregistrée : l'identité du vendeur a changé ou le profil n'a pas d'identifiant d'entreprise."));
    return { ok: true };
  });
export const getExternalSettlements = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => id.parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scope(context.userId);
    const result = await sb.rpc("marketplace_external_settlement_state", { p_invoice: data.id, p_binder: binderId, p_actor: context.userId });
    if (result.error) fail(409, wt("Suivi des règlements indisponible."));
    return result.data as unknown as SettlementState;
  });
/**
 * Volontairement ouvert à un atelier suspendu (décision du 19/12/2026) : il peut encore facturer un
 * travail déjà réalisé, il doit donc pouvoir déclarer le règlement reçu, sinon la facture resterait
 * impayée et relancée. Lecture seule ailleurs ; voir suspendedWorkshopReadOnly.test.ts.
 */
export const recordExternalSettlement = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ id: z.string().uuid(), invoiceId: z.string().uuid(),
    kind: z.enum(["receipt", "refund", "dispute_open", "dispute_close"]), amountCents: z.number().int().min(0).max(2147483647),
    method: z.enum(PAYMENT_METHODS), reference: optional(120), note: optional(500),
  }).strict().refine((value) => value.reference || value.note, { message: "Référence ou note requise", path: ["reference"] })
    .parse(data)).handler(async ({ context, data }) => {
    const { sb, binderId } = await scope(context.userId);
    const result = await sb.rpc("marketplace_record_external_settlement", { p_id: data.id, p_invoice: data.invoiceId,
      p_binder: binderId, p_actor: context.userId, p_kind: data.kind, p_amount: data.amountCents,
      p_method: data.method, p_reference: data.reference, p_note: data.note });
    if (result.error) fail(409, wt("Écriture non enregistrée : vérifiez le solde, le litige et l'unicité de la référence. Aucun mouvement bancaire n'a été déclenché."));
    return { ok: true };
  });
