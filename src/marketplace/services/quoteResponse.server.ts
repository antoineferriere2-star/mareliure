/**
 * L'accord d'un devis en ligne. L'atelier envoie son devis par e-mail avec un lien ; le client
 * lit le devis et l'accepte ou le refuse en donnant son nom. Le lien est un secret (seule son
 * empreinte est conservée) et la réponse, unique, se fait d'un bloc en base
 * (`marketplace_respond_to_quote`).
 *
 * Tout ce module est tolérant à l'absence des tables : tant que la migration n'est pas posée,
 * l'e-mail part sans lien et le devis se lit comme avant.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Supa } from "@/build/services/adminAuth.server";
import { generateAccessToken, hashAccessToken } from "@/build/services/dossierAccessToken.server";
import { canonicalHome, type MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { publicQuoteView, type PublicQuoteDecision, type PublicQuoteResponse, type PublicQuoteView } from "@/marketplace/quotes/publicQuote";
import { todayInParis } from "@/marketplace/quotes/quoteStatus";
import { BinderQuotesError, getQuote } from "./binderQuotes.server";

const LINK_TTL_DAYS = 90;

/** Les types générés ignorent encore ces tables : le client est lu sans schéma, ici seulement. */
const untyped = (sb: Supa) => sb as unknown as SupabaseClient;

export type PublicQuoteErrorCode = "link_unavailable" | "quote_closed" | "quote_expired" | "agreement_required" | "failed";

export class PublicQuoteError extends Error {
  constructor(readonly code: PublicQuoteErrorCode) {
    super(code);
  }
}

export function publicQuoteUrl(brand: MarketplaceBrand, token: string, locale: string): string {
  return `${canonicalHome(brand)}devis/${token}?l=${encodeURIComponent(locale)}`;
}

/**
 * Un lien neuf pour ce devis, avec l'adresse à laquelle il part. `null` si la base ne sait pas
 * encore en garder : le courriel part sans. Tant que la colonne de l'adresse manque, le lien est
 * gardé sans elle (l'accusé de réception retombe alors sur l'adresse du devis).
 */
export async function createQuoteLink(
  sb: Supa, binderId: string, quoteId: string, brand: MarketplaceBrand, locale: string, recipientEmail?: string | null,
): Promise<string | null> {
  const token = generateAccessToken();
  const row = {
    quote_id: quoteId,
    binder_id: binderId,
    token_hash: hashAccessToken(token),
    expires_at: new Date(Date.now() + LINK_TTL_DAYS * 86_400_000).toISOString(),
  };
  const recipient = recipientEmail?.trim() || null;
  const withRecipient: Record<string, string> = recipient ? { ...row, recipient_email: recipient } : row;
  let { error } = await untyped(sb).from("marketplace_binder_quote_links").insert(withRecipient);
  if (error && recipient && String(error.message).includes("recipient_email")) {
    ({ error } = await untyped(sb).from("marketplace_binder_quote_links").insert(row));
  }
  if (error) {
    console.error("quote_link_unavailable", { quoteId, error: error.message });
    return null;
  }
  return publicQuoteUrl(brand, token, locale);
}

type ResponseRow = { decision: PublicQuoteDecision; signer_name: string; responded_at: string };

function asResponse(row: ResponseRow | null): PublicQuoteResponse | null {
  return row ? { decision: row.decision, signerName: row.signer_name, respondedAt: row.responded_at } : null;
}

/** La réponse déjà donnée, pour l'afficher à l'atelier. `null` aussi si la table n'existe pas encore. */
export async function quoteResponseOf(sb: Supa, binderId: string, quoteId: string): Promise<PublicQuoteResponse | null> {
  const { data, error } = await untyped(sb)
    .from("marketplace_binder_quote_responses")
    .select("decision, signer_name, responded_at")
    .eq("quote_id", quoteId)
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) return null;
  return asResponse(data as ResponseRow | null);
}

/** L'adresse à laquelle ce lien a été envoyé, si la base la connaît. */
export async function linkRecipient(sb: Supa, token: string): Promise<string | null> {
  const { data, error } = await untyped(sb)
    .from("marketplace_binder_quote_links")
    .select("recipient_email")
    .eq("token_hash", hashAccessToken(token))
    .maybeSingle();
  if (error || !data) return null;
  return (data.recipient_email as string | null)?.trim() || null;
}

async function linkedQuote(sb: Supa, token: string): Promise<{ binderId: string; quoteId: string }> {
  const { data, error } = await untyped(sb)
    .from("marketplace_binder_quote_links")
    .select("binder_id, quote_id, expires_at")
    .eq("token_hash", hashAccessToken(token))
    .maybeSingle();
  if (error || !data || new Date(data.expires_at as string) < new Date()) throw new PublicQuoteError("link_unavailable");
  return { binderId: data.binder_id as string, quoteId: data.quote_id as string };
}

export async function loadPublicQuote(sb: Supa, token: string): Promise<{ view: PublicQuoteView; quoteId: string; binderId: string }> {
  const { binderId, quoteId } = await linkedQuote(sb, token);
  const doc = await getQuote(sb, binderId, quoteId).catch((error) => {
    if (error instanceof BinderQuotesError && error.code === "not_found") throw new PublicQuoteError("link_unavailable");
    throw error;
  });
  const response = await quoteResponseOf(sb, binderId, quoteId);
  return { view: publicQuoteView(doc, response, todayInParis()), quoteId, binderId };
}

export async function respondToQuote(
  sb: Supa,
  token: string,
  decision: PublicQuoteDecision,
  signerName: string,
): Promise<{ binderId: string; quoteId: string; decision: PublicQuoteDecision }> {
  const { data, error } = await untyped(sb).rpc("marketplace_respond_to_quote", {
    p_token_hash: hashAccessToken(token),
    p_decision: decision,
    p_signer_name: signerName.trim(),
  });
  if (error) {
    const message = String(error.message);
    for (const code of ["link_unavailable", "quote_closed", "quote_expired"] as const) {
      if (message.includes(code)) throw new PublicQuoteError(code);
    }
    if (message.includes("own_agreement_required")) throw new PublicQuoteError("agreement_required");
    console.error("quote_response_failed", { error: message });
    throw new PublicQuoteError("failed");
  }
  const row = (Array.isArray(data) ? data[0] : data) as { quote_id: string; binder_id: string; decision: PublicQuoteDecision } | undefined;
  if (!row) throw new PublicQuoteError("failed");
  return { binderId: row.binder_id, quoteId: row.quote_id, decision: row.decision };
}
