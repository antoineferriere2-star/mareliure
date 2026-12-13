/**
 * Ce que le client de l'atelier voit de son devis, derrière le lien reçu par e-mail. Une vue
 * dédiée, construite champ par champ : jamais l'identifiant d'un atelier, d'un client ou d'une
 * ligne, ni l'e-mail ou le téléphone du client, ni un chemin de fichier.
 */
import type { DocumentView } from "./quoteViews";

export type PublicQuoteDecision = "accepted" | "refused";

export interface PublicQuoteResponse {
  decision: PublicQuoteDecision;
  signerName: string;
  respondedAt: string;
}

export interface PublicQuoteView {
  workshopName: string;
  number: string;
  issueDate: string;
  validUntil: string;
  clientName: string;
  bookTitle: string | null;
  currency: string;
  items: { label: string; description: string | null; quantity: number; unit: string | null; unitPriceCents: number; totalHtCents: number }[];
  discountCents: number;
  totalHtCents: number;
  totalVatCents: number;
  totalTtcCents: number;
  vatMention: string | null;
  depositCents: number;
  paymentTerms: string | null;
  notes: string | null;
  /** « open » : le client peut répondre. Sinon, la raison pour laquelle il ne le peut plus. */
  state: "open" | "accepted" | "refused" | "expired" | "withdrawn";
  response: PublicQuoteResponse | null;
}

export function publicQuoteState(
  status: string,
  validUntil: string,
  today: string,
  response: PublicQuoteResponse | null,
): PublicQuoteView["state"] {
  if (response) return response.decision;
  if (status === "accepted" || status === "refused") return status;
  if (status !== "sent") return "withdrawn";
  return validUntil < today ? "expired" : "open";
}

export function publicQuoteView(doc: DocumentView, response: PublicQuoteResponse | null, today: string): PublicQuoteView {
  return {
    workshopName: doc.issuer.workshopName ?? doc.issuer.legalName ?? doc.issuer.binderName ?? "",
    number: doc.number,
    issueDate: doc.issueDate,
    validUntil: doc.validUntil ?? doc.issueDate,
    clientName: doc.client.name,
    bookTitle: doc.book.title,
    currency: doc.currency,
    items: doc.items.map((item) => ({
      label: item.label,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      unitPriceCents: item.unitPriceCents,
      totalHtCents: item.totalHtCents,
    })),
    discountCents: doc.discountCents,
    totalHtCents: doc.totalHtCents,
    totalVatCents: doc.totalVatCents,
    totalTtcCents: doc.totalTtcCents,
    vatMention: doc.vatMention,
    depositCents: doc.depositCents,
    paymentTerms: doc.paymentTerms,
    notes: doc.notes,
    state: publicQuoteState(doc.status, doc.validUntil ?? doc.issueDate, today, response),
    response,
  };
}
