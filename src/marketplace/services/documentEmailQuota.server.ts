/**
 * Un atelier écrit à l'adresse qu'il saisit, avec son propre texte : sans plafond, un compte
 * détourné enverrait en masse depuis le domaine de la marque, et ferait classer indésirables les
 * messages de tous les autres. Le plafond est large pour un atelier, étroit pour un abus.
 *
 * Compté dans `build_runtime_rate`, la table de limitation déjà en place : aucune adresse de
 * destinataire n'y est gardée.
 */
import type { Supa } from "@/build/services/adminAuth.server";
import { BinderQuotesError } from "./binderQuotes.server";

export const DOCUMENT_EMAILS_PER_DAY = 30;
const ACTION = "workshop_document_email";

/** Réserve un envoi sur les dernières 24 heures, ou le refuse. */
export async function reserveDocumentEmail(sb: Supa, binderId: string, now: Date = new Date()): Promise<void> {
  const key = `workshop:${binderId}`;
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await sb
    .from("build_runtime_rate")
    .select("*", { count: "exact", head: true })
    .eq("ip_hash", key)
    .eq("action", ACTION)
    .gte("created_at", since);
  if (error) throw new BinderQuotesError("failed");
  if ((count ?? 0) >= DOCUMENT_EMAILS_PER_DAY) throw new BinderQuotesError("email_limit");
  const inserted = await sb.from("build_runtime_rate").insert({ ip_hash: key, action: ACTION });
  if (inserted.error) throw new BinderQuotesError("failed");
}
