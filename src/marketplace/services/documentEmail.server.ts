/**
 * Envoyer un devis ou une facture au client de l'atelier, PDF joint.
 *
 * Le destinataire reçoit un message au nom de l'atelier, et sa réponse arrive à
 * l'adresse e-mail du profil de facturation : sans elle, rien ne part. Un devis
 * encore en brouillon passe « Envoyé » une fois l'e-mail accepté par le
 * prestataire — jamais avant.
 */
import type { Supa } from "@/build/services/adminAuth.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import type { InvoiceVariant } from "@/lib/email-templates/workshop-document";
import { MARKETPLACE_BRAND_CONFIGS, type MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { renderDocumentPdf } from "@/marketplace/quotes/documentPdf";
import { reminderFor } from "@/marketplace/quotes/documentReminder";
import type { DocumentView } from "@/marketplace/quotes/quoteViews";
import { todayInParis } from "@/marketplace/quotes/quoteStatus";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
import { BinderQuotesError, getInvoice, getQuote, setQuoteStatus } from "./binderQuotes.server";
import { issuedPdfBase64 } from "./issuedDocumentPdf.server";
import { createQuoteLink } from "./quoteResponse.server";
import { reserveDocumentEmail } from "./documentEmailQuota.server";

export type EmailLocale = "fr" | "en" | "de" | "it" | "es";

export interface DocumentEmailInput {
  kind: "quote" | "invoice";
  id: string;
  to: string;
  message: string;
  locale: EmailLocale;
  /** Relance : devis sans réponse ou facture échue. Refusée si le document ne s'y prête pas. */
  reminder?: boolean;
}

const SENDABLE_QUOTE_STATUSES = ["draft", "sent", "accepted"];
const INTL_LOCALE: Record<EmailLocale, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", it: "it-IT", es: "es-ES" };

const fileName = (prefix: string, number: string) => `${prefix}-${number.replace(/[^A-Za-z0-9_-]+/g, "-")}.pdf`;

/** La même saisie le même jour ne part qu'une fois (double clic, nouvelle tentative). */
async function sendKey(input: DocumentEmailInput, day: string): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([input.id, input.to, input.message, input.locale, day, Boolean(input.reminder)]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `workshop-document-${Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export async function sendDocumentEmail(
  sb: Supa,
  binderId: string,
  input: DocumentEmailInput,
  brand: MarketplaceBrand,
): Promise<{ sentTo: string }> {
  const doc: DocumentView =
    input.kind === "quote" ? await getQuote(sb, binderId, input.id) : await getInvoice(sb, binderId, input.id);
  if (input.kind === "quote" && !SENDABLE_QUOTE_STATUSES.includes(doc.status)) throw new BinderQuotesError("conflict");
  if (input.kind === "invoice" && doc.status === "draft") throw new BinderQuotesError("conflict");
  const reminder = input.reminder ? reminderFor(doc, todayInParis()) : null;
  if (input.reminder && !reminder) throw new BinderQuotesError("conflict");
  const money = (cents: number) =>
    new Intl.NumberFormat(INTL_LOCALE[input.locale], { style: "currency", currency: doc.currency }).format(cents / 100);
  const day = (iso: string) =>
    new Intl.DateTimeFormat(INTL_LOCALE[input.locale], { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const replyTo = doc.issuer.email?.trim();
  if (!replyTo) throw new BinderQuotesError("profile_incomplete", [wt("E-mail de l'atelier")]);

  // Une facture d'acompte, ou la facture de solde qui la déduit, se nomme comme telle dans l'e-mail
  // et dans le nom du PDF : le client doit voir d'un coup d'œil laquelle des deux il reçoit.
  const invoiceKind: InvoiceVariant | null =
    input.kind === "quote" ? null : doc.invoiceKind === "deposit" ? "deposit" : doc.depositDeduction ? "final" : "standard";
  const attachment =
    input.kind === "quote"
      ? { filename: fileName("devis", doc.number), content: (await renderDocumentPdf(doc)).base64 }
      : {
          filename: fileName(invoiceKind === "deposit" ? "facture-acompte" : invoiceKind === "final" ? "facture-solde" : "facture", doc.number),
          content: await issuedPdfBase64(sb, binderId, doc as Parameters<typeof issuedPdfBase64>[2]),
        };

  await reserveDocumentEmail(sb, binderId);
  // Un devis qui attend encore une réponse porte le lien pour la donner ; sans lien possible, il part comme avant.
  const respondUrl =
    input.kind === "quote" && (doc.status === "draft" || doc.status === "sent")
      ? await createQuoteLink(sb, binderId, input.id, brand, input.locale, input.to)
      : null;
  try {
    await sendTemplateEmail("workshop-document", input.to, {
      brand,
      replyTo,
      attachments: [attachment],
      idempotencyKey: await sendKey(input, todayInParis()),
      templateData: {
        kind: input.kind,
        locale: input.locale,
        workshopName: doc.issuer.workshopName ?? doc.issuer.legalName ?? doc.issuer.binderName ?? "",
        clientName: doc.client.name,
        number: doc.number,
        total: money(doc.totalTtcCents),
        ...(reminder?.kind === "invoice" ? { reminder: { date: day(reminder.dueDate), remaining: money(reminder.remainingCents) } } : {}),
        ...(reminder?.kind === "quote" ? { reminder: { date: day(reminder.validUntil) } } : {}),
        message: input.message,
        ...(invoiceKind ? { invoiceKind } : {}),
        ...(respondUrl ? { respondUrl } : {}),
        brandName: MARKETPLACE_BRAND_CONFIGS[brand].contactIdentity.senderName,
      },
    });
  } catch (error) {
    console.error("document_email_failed", { kind: input.kind, id: input.id, error: String(error) });
    throw new BinderQuotesError("email_failed");
  }

  if (input.kind === "quote" && doc.status === "draft") await setQuoteStatus(sb, binderId, input.id, "sent");
  return { sentTo: input.to };
}
