/**
 * Quand renvoyer un document devient une relance : un devis envoyé resté sans réponse une semaine,
 * ou une facture dont l'échéance est passée et qui n'est pas soldée. Pur : l'écran et le serveur
 * lisent la même règle.
 */
import { addDays } from "./quoteStatus";
import type { DocumentView } from "./quoteViews";

/** Avant ce délai, un client n'a pas eu le temps de répondre. */
export const QUOTE_REMINDER_AFTER_DAYS = 7;

export type DocumentReminder =
  | { kind: "quote"; validUntil: string }
  | { kind: "invoice"; dueDate: string; remainingCents: number };

export function reminderFor(doc: DocumentView, today: string): DocumentReminder | null {
  if (doc.kind === "quote") {
    if (doc.status !== "sent" || !doc.validUntil || doc.validUntil < today) return null;
    if (addDays(doc.issueDate, QUOTE_REMINDER_AFTER_DAYS) > today) return null;
    return { kind: "quote", validUntil: doc.validUntil };
  }
  const dueDate = doc.invoiceCompliance?.dueDate;
  if (doc.status !== "issued" || !doc.payment || doc.payment.status === "paid") return null;
  if (!dueDate || dueDate >= today) return null;
  const paid = Math.max(doc.payment.amountPaidCents, doc.payment.depositPaidCents);
  const credited = (doc.creditNotes ?? []).reduce((total, note) => total + note.totalTtcCents, 0);
  const remainingCents = doc.totalTtcCents - paid - credited;
  return remainingCents > 0 ? { kind: "invoice", dueDate, remainingCents } : null;
}
