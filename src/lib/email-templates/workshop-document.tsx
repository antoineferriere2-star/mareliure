// Le devis ou la facture qu'un atelier envoie à son client, PDF joint. Le message
// est celui de l'atelier : la marque s'efface, et la réponse du client arrive à
// l'atelier (replyTo posé par documentEmail.server.ts), jamais à Ma Reliure.
import * as React from "react";
import { Body, Container, Head, Html, Preview, Text } from "@react-email/components";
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
}

const COPY: Record<Locale, {
  subject: Record<"quote" | "invoice", (number: string, workshop: string) => string>;
  hello: (name: string) => string;
  body: Record<"quote" | "invoice", (workshop: string, number: string, total: string) => string>;
  reply: Record<"quote" | "invoice", (workshop: string) => string>;
  sentWith: (brand: string) => string;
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
  },
};

function copyFor(locale: unknown) {
  return COPY[locale as Locale] ?? COPY.fr;
}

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
}: WorkshopDocumentEmailProps) {
  const copy = copyFor(locale);
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{copy.subject[kind](number, workshopName)}</Preview>
      <Body style={{ backgroundColor: "#ffffff", fontFamily: "Georgia, serif" }}>
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "24px" }}>
          <Text style={paragraph}>{copy.hello(clientName)}</Text>
          <Text style={paragraph}>{copy.body[kind](workshopName, number, total)}</Text>
          {message ? <Text style={{ ...paragraph, whiteSpace: "pre-line" }}>{message}</Text> : null}
          <Text style={paragraph}>{copy.reply[kind](workshopName)}</Text>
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
    copyFor(data.locale).subject[data.kind === "invoice" ? "invoice" : "quote"](String(data.number ?? ""), String(data.workshopName ?? "")),
  displayName: "Devis ou facture envoyé par un atelier",
  previewData: { kind: "quote", locale: "fr", workshopName: "Atelier Exemple", clientName: "Camille Martin", number: "D-2026-001", total: "240,00 €" },
} satisfies TemplateEntry;
