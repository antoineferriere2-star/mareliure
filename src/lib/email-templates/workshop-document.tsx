// Le devis ou la facture qu'un atelier envoie à son client, PDF joint. Le message
// est celui de l'atelier : la marque s'efface, et la réponse du client arrive à
// l'atelier (replyTo posé par documentEmail.server.ts), jamais à Ma Reliure.
import * as React from "react";
import { Body, Button, Container, Head, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

type Locale = "fr" | "en" | "de" | "it" | "es";

interface WorkshopDocumentEmailProps {
  kind?: "quote" | "invoice";
  locale?: Locale;
  workshopName?: string;
  clientName?: string;
  number?: string;
  total?: string;
  message?: string;
  brandName?: string;
  /** Présent : c'est une relance. `remaining` : le reste dû d'une facture. */
  reminder?: { date: string; remaining?: string };
  /** Devis seulement : la page où le client lit le devis et l'accepte ou le refuse. */
  respondUrl?: string;
  /** Facture seulement : facture ordinaire, facture d'acompte, ou facture de solde qui déduit l'acompte. */
  invoiceKind?: InvoiceVariant;
}

export type InvoiceVariant = "standard" | "deposit" | "final";
/** Le nom de la facture, en tête de phrase (cap) et en cours de phrase (low). */
type Noun = { cap: string; low: string };

const COPY: Record<Locale, {
  nouns: Record<InvoiceVariant, Noun>;
  subject: { quote: (number: string, workshop: string) => string; invoice: (number: string, workshop: string, noun: Noun) => string };
  hello: (name: string) => string;
  body: { quote: (workshop: string, number: string, total: string) => string; invoice: (workshop: string, number: string, total: string, noun: Noun) => string };
  reply: Record<"quote" | "invoice", (workshop: string) => string>;
  sentWith: (brand: string) => string;
  reminderSubject: { quote: (number: string, workshop: string) => string; invoice: (number: string, workshop: string, noun: Noun) => string };
  reminderBody: {
    quote: (workshop: string, number: string, total: string, date: string) => string;
    invoice: (workshop: string, number: string, total: string, date: string, remaining: string, noun: Noun) => string;
  };
}> = {
  fr: {
    nouns: { standard: { cap: "Facture", low: "facture" }, deposit: { cap: "Facture d'acompte", low: "facture d'acompte" }, final: { cap: "Facture de solde", low: "facture de solde" } },
    subject: { quote: (n, w) => `Devis ${n} — ${w}`, invoice: (n, w, k) => `${k.cap} ${n} — ${w}` },
    hello: (name) => `Bonjour ${name},`,
    body: {
      quote: (w, n, total) => `${w} vous transmet le devis ${n}, d'un montant de ${total}. Vous le trouverez en pièce jointe.`,
      invoice: (w, n, total, k) => `${w} vous transmet la ${k.low} ${n}, d'un montant de ${total}. Vous la trouverez en pièce jointe.`,
    },
    reply: {
      quote: (w) => `Pour une question ou pour donner votre accord, répondez à cet e-mail : votre réponse arrive directement à ${w}.`,
      invoice: (w) => `Pour une question, répondez à cet e-mail : votre réponse arrive directement à ${w}.`,
    },
    sentWith: (brand) => `Envoyé avec ${brand}.`,
    reminderSubject: { quote: (n, w) => `Rappel : devis ${n} — ${w}`, invoice: (n, w, k) => `Rappel : ${k.low} ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} revient vers vous au sujet du devis ${n}, d'un montant de ${total}, valable jusqu'au ${date}. Vous le trouverez de nouveau en pièce jointe.`,
      invoice: (w, n, total, date, remaining, k) => `Sauf erreur, la ${k.low} ${n}, d'un montant de ${total}, arrivée à échéance le ${date}, n'est pas soldée : il reste ${remaining} à régler. Vous la trouverez de nouveau en pièce jointe. Si votre règlement est déjà parti, ne tenez pas compte de ce message.`,
    },
  },
  en: {
    nouns: { standard: { cap: "Invoice", low: "invoice" }, deposit: { cap: "Deposit invoice", low: "deposit invoice" }, final: { cap: "Final invoice", low: "final invoice" } },
    subject: { quote: (n, w) => `Quote ${n} — ${w}`, invoice: (n, w, k) => `${k.cap} ${n} — ${w}` },
    hello: (name) => `Hello ${name},`,
    body: {
      quote: (w, n, total) => `${w} has sent you quote ${n}, for ${total}. You will find it attached.`,
      invoice: (w, n, total, k) => `${w} has sent you ${k.low} ${n}, for ${total}. You will find it attached.`,
    },
    reply: {
      quote: (w) => `To ask a question or to accept, reply to this e-mail: your answer goes straight to ${w}.`,
      invoice: (w) => `If you have a question, reply to this e-mail: your answer goes straight to ${w}.`,
    },
    sentWith: (brand) => `Sent with ${brand}.`,
    reminderSubject: { quote: (n, w) => `Reminder: quote ${n} — ${w}`, invoice: (n, w, k) => `Reminder: ${k.low} ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} is following up on quote ${n}, for ${total}, valid until ${date}. You will find it attached again.`,
      invoice: (w, n, total, date, remaining, k) => `Unless we are mistaken, ${k.low} ${n}, for ${total}, due on ${date}, has not been settled: ${remaining} remains to be paid. You will find it attached again. If your payment is already on its way, please disregard this message.`,
    },
  },
  de: {
    nouns: { standard: { cap: "Rechnung", low: "Rechnung" }, deposit: { cap: "Anzahlungsrechnung", low: "Anzahlungsrechnung" }, final: { cap: "Schlussrechnung", low: "Schlussrechnung" } },
    subject: { quote: (n, w) => `Angebot ${n} — ${w}`, invoice: (n, w, k) => `${k.cap} ${n} — ${w}` },
    hello: (name) => `Guten Tag ${name},`,
    body: {
      quote: (w, n, total) => `${w} sendet Ihnen das Angebot ${n} über ${total}. Sie finden es im Anhang.`,
      invoice: (w, n, total, k) => `${w} sendet Ihnen die ${k.low} ${n} über ${total}. Sie finden sie im Anhang.`,
    },
    reply: {
      quote: (w) => `Bei Fragen oder zur Annahme antworten Sie einfach auf diese E-Mail: Ihre Antwort geht direkt an ${w}.`,
      invoice: (w) => `Bei Fragen antworten Sie einfach auf diese E-Mail: Ihre Antwort geht direkt an ${w}.`,
    },
    sentWith: (brand) => `Gesendet mit ${brand}.`,
    reminderSubject: { quote: (n, w) => `Erinnerung: Angebot ${n} — ${w}`, invoice: (n, w, k) => `Zahlungserinnerung: ${k.low} ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} möchte an das Angebot ${n} über ${total} erinnern, gültig bis zum ${date}. Sie finden es erneut im Anhang.`,
      invoice: (w, n, total, date, remaining, k) => `Sofern wir uns nicht irren, ist die ${k.low} ${n} über ${total}, fällig am ${date}, noch nicht ausgeglichen: Offen sind ${remaining}. Sie finden sie erneut im Anhang. Falls Ihre Zahlung bereits unterwegs ist, betrachten Sie diese Nachricht bitte als gegenstandslos.`,
    },
  },
  it: {
    nouns: { standard: { cap: "Fattura", low: "fattura" }, deposit: { cap: "Fattura d'acconto", low: "fattura d'acconto" }, final: { cap: "Fattura di saldo", low: "fattura di saldo" } },
    subject: { quote: (n, w) => `Preventivo ${n} — ${w}`, invoice: (n, w, k) => `${k.cap} ${n} — ${w}` },
    hello: (name) => `Buongiorno ${name},`,
    body: {
      quote: (w, n, total) => `${w} le invia il preventivo ${n}, per un importo di ${total}. Lo trova in allegato.`,
      invoice: (w, n, total, k) => `${w} le invia la ${k.low} ${n}, per un importo di ${total}. La trova in allegato.`,
    },
    reply: {
      quote: (w) => `Per una domanda o per accettare, risponda a questa e-mail: la risposta arriva direttamente a ${w}.`,
      invoice: (w) => `Per una domanda, risponda a questa e-mail: la risposta arriva direttamente a ${w}.`,
    },
    sentWith: (brand) => `Inviato con ${brand}.`,
    reminderSubject: { quote: (n, w) => `Promemoria: preventivo ${n} — ${w}`, invoice: (n, w, k) => `Sollecito: ${k.low} ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} le ricorda il preventivo ${n}, per un importo di ${total}, valido fino al ${date}. Lo trova di nuovo in allegato.`,
      invoice: (w, n, total, date, remaining, k) => `Salvo errore, la ${k.low} ${n}, per un importo di ${total}, scaduta il ${date}, non risulta saldata: restano da pagare ${remaining}. La trova di nuovo in allegato. Se il pagamento è già partito, non tenga conto di questo messaggio.`,
    },
  },
  es: {
    nouns: { standard: { cap: "Factura", low: "factura" }, deposit: { cap: "Factura de anticipo", low: "factura de anticipo" }, final: { cap: "Factura final", low: "factura final" } },
    subject: { quote: (n, w) => `Presupuesto ${n} — ${w}`, invoice: (n, w, k) => `${k.cap} ${n} — ${w}` },
    hello: (name) => `Hola ${name}:`,
    body: {
      quote: (w, n, total) => `${w} le envía el presupuesto ${n}, por un importe de ${total}. Lo encontrará adjunto.`,
      invoice: (w, n, total, k) => `${w} le envía la ${k.low} ${n}, por un importe de ${total}. La encontrará adjunta.`,
    },
    reply: {
      quote: (w) => `Para cualquier pregunta o para aceptar, responda a este correo: su respuesta llega directamente a ${w}.`,
      invoice: (w) => `Para cualquier pregunta, responda a este correo: su respuesta llega directamente a ${w}.`,
    },
    sentWith: (brand) => `Enviado con ${brand}.`,
    reminderSubject: { quote: (n, w) => `Recordatorio: presupuesto ${n} — ${w}`, invoice: (n, w, k) => `Recordatorio: ${k.low} ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} le recuerda el presupuesto ${n}, por un importe de ${total}, válido hasta el ${date}. Lo encontrará de nuevo adjunto.`,
      invoice: (w, n, total, date, remaining, k) => `Salvo error, la ${k.low} ${n}, por un importe de ${total}, vencida el ${date}, no está saldada: quedan ${remaining} por pagar. La encontrará de nuevo adjunta. Si su pago ya está en camino, no tenga en cuenta este mensaje.`,
    },
  },
};

function copyFor(locale: unknown) {
  return COPY[locale as Locale] ?? COPY.fr;
}

function variantOf(value: unknown): InvoiceVariant {
  return value === "deposit" || value === "final" ? value : "standard";
}

/** L'objet de l'e-mail, aussi repris en aperçu dans la boîte du client. */
function subjectOf(locale: unknown, kind: unknown, number: string, workshop: string, reminder: boolean, invoiceKind: unknown): string {
  const copy = copyFor(locale);
  const lines = reminder ? copy.reminderSubject : copy.subject;
  return kind === "invoice" ? lines.invoice(number, workshop, copy.nouns[variantOf(invoiceKind)]) : lines.quote(number, workshop);
}

const RESPOND: Record<Locale, { cta: string; text: (workshop: string) => string }> = {
  fr: { cta: "Consulter le devis et répondre", text: (w) => `Vous pouvez lire le devis, l'accepter ou le refuser en ligne : votre réponse est transmise à ${w}. Une question ? Répondez simplement à cet e-mail.` },
  en: { cta: "View the quote and reply", text: (w) => `You can read the quote, then accept or decline it online: your answer is passed on to ${w}. A question? Simply reply to this e-mail.` },
  de: { cta: "Angebot ansehen und antworten", text: (w) => `Sie können das Angebot online lesen, annehmen oder ablehnen: Ihre Antwort geht an ${w}. Eine Frage? Antworten Sie einfach auf diese E-Mail.` },
  it: { cta: "Vedi il preventivo e rispondi", text: (w) => `Potete leggere il preventivo, accettarlo o rifiutarlo online: la vostra risposta viene trasmessa a ${w}. Una domanda? Rispondete semplicemente a questa e-mail.` },
  es: { cta: "Ver el presupuesto y responder", text: (w) => `Puede leer el presupuesto y aceptarlo o rechazarlo en línea: su respuesta se transmite a ${w}. ¿Una pregunta? Responda simplemente a este correo.` },
};

const paragraph = { fontSize: "15px", lineHeight: "24px", color: "#2b211a" } as const;

function WorkshopDocumentEmail({
  kind = "quote",
  locale = "fr",
  workshopName = "",
  clientName = "",
  number = "",
  total = "",
  message = "",
  brandName = "Ma Reliure",
  reminder,
  respondUrl,
  invoiceKind,
}: WorkshopDocumentEmailProps) {
  const copy = copyFor(locale);
  const noun = copy.nouns[variantOf(invoiceKind)];
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{subjectOf(locale, kind, number, workshopName, Boolean(reminder), invoiceKind)}</Preview>
      <Body style={{ backgroundColor: "#ffffff", fontFamily: "Georgia, serif" }}>
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "24px" }}>
          <Text style={paragraph}>{copy.hello(clientName)}</Text>
          <Text style={paragraph}>
            {!reminder
              ? kind === "quote"
                ? copy.body.quote(workshopName, number, total)
                : copy.body.invoice(workshopName, number, total, noun)
              : kind === "quote"
                ? copy.reminderBody.quote(workshopName, number, total, reminder.date)
                : copy.reminderBody.invoice(workshopName, number, total, reminder.date, reminder.remaining ?? total, noun)}
          </Text>
          {message ? <Text style={{ ...paragraph, whiteSpace: "pre-line" }}>{message}</Text> : null}
          {respondUrl && kind === "quote" ? (
            <>
              <Text style={paragraph}>{(RESPOND[locale as Locale] ?? RESPOND.fr).text(workshopName)}</Text>
              <Button href={respondUrl} style={{ backgroundColor: "#7a2230", color: "#ffffff", padding: "12px 20px", borderRadius: "6px", fontSize: "15px", textDecoration: "none" }}>
                {(RESPOND[locale as Locale] ?? RESPOND.fr).cta}
              </Button>
            </>
          ) : (
            <Text style={paragraph}>{copy.reply[kind](workshopName)}</Text>
          )}
          <Text style={paragraph}>{workshopName}</Text>
          <Text style={{ fontSize: "12px", color: "#857a6e" }}>{copy.sentWith(brandName)}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const template = {
  component: WorkshopDocumentEmail,
  subject: (data: Record<string, unknown>) =>
    subjectOf(data.locale, data.kind, String(data.number ?? ""), String(data.workshopName ?? ""), Boolean(data.reminder), data.invoiceKind),
  displayName: "Devis ou facture envoyé par un atelier",
  previewData: { kind: "quote", locale: "fr", workshopName: "Atelier Exemple", clientName: "Camille Martin", number: "D-2026-001", total: "240,00 €" },
} satisfies TemplateEntry;
