/**
 * L'accusé de réception envoyé au client après sa réponse en ligne à un devis.
 *
 * Il part à l'adresse à laquelle le lien a été envoyé, à défaut à celle du client portée par
 * le devis ; sans adresse, rien ne part (la page affiche déjà la réponse enregistrée). En cas d'accord, le devis accepté est joint : le
 * client garde une trace durable de ce qu'il a accepté. Une seule fois par devis : la
 * réponse est unique, la clé d'idempotence aussi.
 */
import type { Supa } from "@/build/services/adminAuth.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import { MARKETPLACE_BRAND_CONFIGS, type MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { renderDocumentPdf } from "@/marketplace/quotes/documentPdf";
import { INTL_LOCALE, type PublicQuoteLocale } from "@/marketplace/quotes/publicQuoteText";
import { getQuote } from "./binderQuotes.server";

export interface QuoteResponseReceiptInput {
  binderId: string;
  quoteId: string;
  decision: "accepted" | "refused";
  signerName: string;
  /** Horodatage ISO de la réponse, tel qu'enregistré en base. */
  respondedAt: string;
  locale: PublicQuoteLocale;
  brand: MarketplaceBrand;
  /** L'adresse qui a reçu le lien, si elle est connue. */
  to?: string | null;
}

export type QuoteResponseReceiptResult = { sent: true; to: string } | { sent: false; reason: "no_client_email" };

const fileName = (number: string) => `devis-${number.replace(/[^A-Za-z0-9_-]+/g, "-")}.pdf`;

export async function sendQuoteResponseReceipt(sb: Supa, input: QuoteResponseReceiptInput): Promise<QuoteResponseReceiptResult> {
  const doc = await getQuote(sb, input.binderId, input.quoteId);
  const to = input.to?.trim() || doc.client.email?.trim();
  if (!to) return { sent: false, reason: "no_client_email" };
  const intl = INTL_LOCALE[input.locale];
  const total = new Intl.NumberFormat(intl, { style: "currency", currency: doc.currency }).format(doc.totalTtcCents / 100);
  const respondedAt = new Intl.DateTimeFormat(intl, { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(input.respondedAt));
  const attachments = input.decision === "accepted" ? [{ filename: fileName(doc.number), content: (await renderDocumentPdf(doc)).base64 }] : undefined;
  await sendTemplateEmail("quote-response-receipt", to, {
    brand: input.brand,
    replyTo: doc.issuer.email?.trim() || undefined,
    attachments,
    idempotencyKey: `quote-response-receipt-${input.quoteId}`,
    templateData: {
      locale: input.locale,
      decision: input.decision,
      workshopName: doc.issuer.workshopName ?? doc.issuer.legalName ?? doc.issuer.binderName ?? "",
      signerName: input.signerName,
      number: doc.number,
      total,
      respondedAt,
      brandName: MARKETPLACE_BRAND_CONFIGS[input.brand].contactIdentity.senderName,
    },
  });
  return { sent: true, to };
}
