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
}

const COPY: Record<Locale, {
  subject: Record<"quote" | "invoice", (number: string, workshop: string) => string>;
  hello: (name: string) => string;
  body: Record<"quote" | "invoice", (workshop: string, number: string, total: string) => string>;
  reply: Record<"quote" | "invoice", (workshop: string) => string>;
  sentWith: (brand: string) => string;
  reminderSubject: Record<"quote" | "invoice", (number: string, workshop: string) => string>;
  reminderBody: {
    quote: (workshop: string, number: string, total: string, date: string) => string;
    invoice: (workshop: string, number: string, total: string, date: string, remaining: string) => string;
  };
}> = {
  fr: {
    subject: { quote: (n, w) => `Devis ${n} — ${w}`, invoice: (n, w) => `Facture ${n} — ${w}` },
    hello: (name) => `Bonjour ${name},`,
    body: {
      quote: (w, n, total) => `${w} vous transmet le devis ${n}, d'un montant de ${total}. Vous le trouverez en pièce jointe.`,
      invoice: (w, n, total) => `${w} vous transmet la facture ${n}, d'un montant de ${total}. Vous la trouverez en pièce jointe.`,
    },
    reply: {
      quote: (w) => `Pour une question ou pour donner votre accord, répondez à cet e-mail : votre réponse arrive directement à ${w}.`,
      invoice: (w) => `Pour une question, répondez à cet e-mail : votre réponse arrive directement à ${w}.`,
    },
    sentWith: (brand) => `Envoyé avec ${brand}.`,
    reminderSubject: { quote: (n, w) => `Rappel : devis ${n} — ${w}`, invoice: (n, w) => `Rappel : facture ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} revient vers vous au sujet du devis ${n}, d'un montant de ${total}, valable jusqu'au ${date}. Vous le trouverez de nouveau en pièce jointe.`,
      invoice: (w, n, total, date, remaining) => `Sauf erreur, la facture ${n}, d'un montant de ${total}, arrivée à échéance le ${date}, n'est pas soldée : il reste ${remaining} à régler. Vous la trouverez de nouveau en pièce jointe. Si votre règlement est déjà parti, ne tenez pas compte de ce message.`,
    },
  },
  en: {
    subject: { quote: (n, w) => `Quote ${n} — ${w}`, invoice: (n, w) => `Invoice ${n} — ${w}` },
    hello: (name) => `Hello ${name},`,
    body: {
      quote: (w, n, total) => `${w} has sent you quote ${n}, for ${total}. You will find it attached.`,
      invoice: (w, n, total) => `${w} has sent you invoice ${n}, for ${total}. You will find it attached.`,
    },
    reply: {
      quote: (w) => `To ask a question or to accept, reply to this e-mail: your answer goes straight to ${w}.`,
      invoice: (w) => `If you have a question, reply to this e-mail: your answer goes straight to ${w}.`,
    },
    sentWith: (brand) => `Sent with ${brand}.`,
    reminderSubject: { quote: (n, w) => `Reminder: quote ${n} — ${w}`, invoice: (n, w) => `Reminder: invoice ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} is following up on quote ${n}, for ${total}, valid until ${date}. You will find it attached again.`,
      invoice: (w, n, total, date, remaining) => `Unless we are mistaken, invoice ${n}, for ${total}, due on ${date}, has not been settled: ${remaining} remains to be paid. You will find it attached again. If your payment is already on its way, please disregard this message.`,
    },
  },
  de: {
    subject: { quote: (n, w) => `Angebot ${n} — ${w}`, invoice: (n, w) => `Rechnung ${n} — ${w}` },
    hello: (name) => `Guten Tag ${name},`,
    body: {
      quote: (w, n, total) => `${w} sendet Ihnen das Angebot ${n} über ${total}. Sie finden es im Anhang.`,
      invoice: (w, n, total) => `${w} sendet Ihnen die Rechnung ${n} über ${total}. Sie finden sie im Anhang.`,
    },
    reply: {
      quote: (w) => `Bei Fragen oder zur Annahme antworten Sie einfach auf diese E-Mail: Ihre Antwort geht direkt an ${w}.`,
      invoice: (w) => `Bei Fragen antworten Sie einfach auf diese E-Mail: Ihre Antwort geht direkt an ${w}.`,
    },
    sentWith: (brand) => `Gesendet mit ${brand}.`,
    reminderSubject: { quote: (n, w) => `Erinnerung: Angebot ${n} — ${w}`, invoice: (n, w) => `Zahlungserinnerung: Rechnung ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} möchte an das Angebot ${n} über ${total} erinnern, gültig bis zum ${date}. Sie finden es erneut im Anhang.`,
      invoice: (w, n, total, date, remaining) => `Sofern wir uns nicht irren, ist die Rechnung ${n} über ${total}, fällig am ${date}, noch nicht ausgeglichen: Offen sind ${remaining}. Sie finden sie erneut im Anhang. Falls Ihre Zahlung bereits unterwegs ist, betrachten Sie diese Nachricht bitte als gegenstandslos.`,
    },
  },
  it: {
    subject: { quote: (n, w) => `Preventivo ${n} — ${w}`, invoice: (n, w) => `Fattura ${n} — ${w}` },
    hello: (name) => `Buongiorno ${name},`,
    body: {
      quote: (w, n, total) => `${w} le invia il preventivo ${n}, per un importo di ${total}. Lo trova in allegato.`,
      invoice: (w, n, total) => `${w} le invia la fattura ${n}, per un importo di ${total}. La trova in allegato.`,
    },
    reply: {
      quote: (w) => `Per una domanda o per accettare, risponda a questa e-mail: la risposta arriva direttamente a ${w}.`,
      invoice: (w) => `Per una domanda, risponda a questa e-mail: la risposta arriva direttamente a ${w}.`,
    },
    sentWith: (brand) => `Inviato con ${brand}.`,
    reminderSubject: { quote: (n, w) => `Promemoria: preventivo ${n} — ${w}`, invoice: (n, w) => `Sollecito: fattura ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} le ricorda il preventivo ${n}, per un importo di ${total}, valido fino al ${date}. Lo trova di nuovo in allegato.`,
      invoice: (w, n, total, date, remaining) => `Salvo errore, la fattura ${n}, per un importo di ${total}, scaduta il ${date}, non risulta saldata: restano da pagare ${remaining}. La trova di nuovo in allegato. Se il pagamento è già partito, non tenga conto di questo messaggio.`,
    },
  },
  es: {
    subject: { quote: (n, w) => `Presupuesto ${n} — ${w}`, invoice: (n, w) => `Factura ${n} — ${w}` },
    hello: (name) => `Hola ${name}:`,
    body: {
      quote: (w, n, total) => `${w} le envía el presupuesto ${n}, por un importe de ${total}. Lo encontrará adjunto.`,
      invoice: (w, n, total) => `${w} le envía la factura ${n}, por un importe de ${total}. La encontrará adjunta.`,
    },
    reply: {
      quote: (w) => `Para cualquier pregunta o para aceptar, responda a este correo: su respuesta llega directamente a ${w}.`,
      invoice: (w) => `Para cualquier pregunta, responda a este correo: su respuesta llega directamente a ${w}.`,
    },
    sentWith: (brand) => `Enviado con ${brand}.`,
    reminderSubject: { quote: (n, w) => `Recordatorio: presupuesto ${n} — ${w}`, invoice: (n, w) => `Recordatorio: factura ${n} — ${w}` },
    reminderBody: {
      quote: (w, n, total, date) => `${w} le recuerda el presupuesto ${n}, por un importe de ${total}, válido hasta el ${date}. Lo encontrará de nuevo adjunto.`,
      invoice: (w, n, total, date, remaining) => `Salvo error, la factura ${n}, por un importe de ${total}, vencida el ${date}, no está saldada: quedan ${remaining} por pagar. La encontrará de nuevo adjunta. Si su pago ya está en camino, no tenga en cuenta este mensaje.`,
    },
  },
};

function copyFor(locale: unknown) {
  return COPY[locale as Locale] ?? COPY.fr;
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
}: WorkshopDocumentEmailProps) {
  const copy = copyFor(locale);
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{(reminder ? copy.reminderSubject : copy.subject)[kind](number, workshopName)}</Preview>
      <Body style={{ backgroundColor: "#ffffff", fontFamily: "Georgia, serif" }}>
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "24px" }}>
          <Text style={paragraph}>{copy.hello(clientName)}</Text>
          <Text style={paragraph}>
            {!reminder
              ? copy.body[kind](workshopName, number, total)
              : kind === "quote"
                ? copy.reminderBody.quote(workshopName, number, total, reminder.date)
                : copy.reminderBody.invoice(workshopName, number, total, reminder.date, reminder.remaining ?? total)}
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
  subject: (data: Record<string, unknown>) => {
    const copy = copyFor(data.locale);
    return (data.reminder ? copy.reminderSubject : copy.subject)[data.kind === "invoice" ? "invoice" : "quote"](
      String(data.number ?? ""),
      String(data.workshopName ?? ""),
    );
  },
  displayName: "Devis ou facture envoyé par un atelier",
  previewData: { kind: "quote", locale: "fr", workshopName: "Atelier Exemple", clientName: "Camille Martin", number: "D-2026-001", total: "240,00 €" },
} satisfies TemplateEntry;
