// L'accusé de réception que le client reçoit après avoir répondu en ligne à un devis.
// En cas d'accord, le devis accepté est joint : le client garde sur un support durable ce
// qu'il a accepté, à quel prix, quand et sous quel nom. La réponse à cet e-mail arrive à
// l'atelier (replyTo posé par quoteResponseReceipt.server.ts).
import * as React from "react";
import { Body, Container, Head, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

type Locale = "fr" | "en" | "de" | "it" | "es";
type Decision = "accepted" | "refused";

interface QuoteResponseReceiptProps {
  locale?: Locale;
  decision?: Decision;
  workshopName?: string;
  signerName?: string;
  number?: string;
  total?: string;
  /** Date et heure de la réponse, déjà mises en forme dans la langue du client. */
  respondedAt?: string;
  brandName?: string;
}

const COPY: Record<Locale, {
  subject: Record<Decision, (number: string, workshop: string) => string>;
  hello: (name: string) => string;
  body: Record<Decision, (workshop: string, number: string, total: string, date: string, signer: string) => string>;
  next: Record<Decision, (workshop: string) => string>;
  sentWith: (brand: string) => string;
}> = {
  fr: {
    subject: { accepted: (n, w) => `Votre accord pour le devis ${n} — ${w}`, refused: (n, w) => `Votre réponse au devis ${n} — ${w}` },
    hello: (name) => `Bonjour ${name},`,
    body: {
      accepted: (w, n, t, d, s) => `Nous vous confirmons votre accord pour le devis ${n} de ${w}, d'un montant de ${t} TTC, donné en ligne le ${d} sous le nom « ${s} ». Le devis accepté est joint à cet e-mail : conservez-le.`,
      refused: (w, n, t, d, s) => `Nous vous confirmons votre refus du devis ${n} de ${w}, d'un montant de ${t} TTC, donné en ligne le ${d} sous le nom « ${s} ».`,
    },
    next: {
      accepted: (w) => `${w} a été prévenu et reviendra vers vous pour la suite. Une question ? Répondez simplement à cet e-mail.`,
      refused: (w) => `${w} a été prévenu. Si vous souhaitez en reparler, répondez simplement à cet e-mail.`,
    },
    sentWith: (brand) => `Envoyé avec ${brand}.`,
  },
  en: {
    subject: { accepted: (n, w) => `Your acceptance of quote ${n} — ${w}`, refused: (n, w) => `Your reply to quote ${n} — ${w}` },
    hello: (name) => `Hello ${name},`,
    body: {
      accepted: (w, n, t, d, s) => `This confirms that you accepted quote ${n} from ${w}, for ${t} including VAT, online on ${d} under the name “${s}”. The accepted quote is attached to this e-mail: please keep it.`,
      refused: (w, n, t, d, s) => `This confirms that you declined quote ${n} from ${w}, for ${t} including VAT, online on ${d} under the name “${s}”.`,
    },
    next: {
      accepted: (w) => `${w} has been notified and will get back to you about the next steps. A question? Simply reply to this e-mail.`,
      refused: (w) => `${w} has been notified. If you would like to discuss it again, simply reply to this e-mail.`,
    },
    sentWith: (brand) => `Sent with ${brand}.`,
  },
  de: {
    subject: { accepted: (n, w) => `Ihre Annahme des Angebots ${n} — ${w}`, refused: (n, w) => `Ihre Antwort auf das Angebot ${n} — ${w}` },
    hello: (name) => `Guten Tag ${name},`,
    body: {
      accepted: (w, n, t, d, s) => `Hiermit bestätigen wir Ihre Annahme des Angebots ${n} von ${w} über ${t} inkl. MwSt., online erteilt am ${d} unter dem Namen „${s}“. Das angenommene Angebot liegt dieser E-Mail bei: Bitte bewahren Sie es auf.`,
      refused: (w, n, t, d, s) => `Hiermit bestätigen wir Ihre Ablehnung des Angebots ${n} von ${w} über ${t} inkl. MwSt., online erteilt am ${d} unter dem Namen „${s}“.`,
    },
    next: {
      accepted: (w) => `${w} wurde benachrichtigt und meldet sich bei Ihnen zum weiteren Vorgehen. Eine Frage? Antworten Sie einfach auf diese E-Mail.`,
      refused: (w) => `${w} wurde benachrichtigt. Wenn Sie noch einmal darüber sprechen möchten, antworten Sie einfach auf diese E-Mail.`,
    },
    sentWith: (brand) => `Gesendet mit ${brand}.`,
  },
  it: {
    subject: { accepted: (n, w) => `La sua accettazione del preventivo ${n} — ${w}`, refused: (n, w) => `La sua risposta al preventivo ${n} — ${w}` },
    hello: (name) => `Buongiorno ${name},`,
    body: {
      accepted: (w, n, t, d, s) => `Le confermiamo l'accettazione del preventivo ${n} di ${w}, per un importo di ${t} IVA inclusa, data online il ${d} a nome «${s}». Il preventivo accettato è allegato a questa e-mail: la conservi.`,
      refused: (w, n, t, d, s) => `Le confermiamo il rifiuto del preventivo ${n} di ${w}, per un importo di ${t} IVA inclusa, dato online il ${d} a nome «${s}».`,
    },
    next: {
      accepted: (w) => `${w} è stato avvisato e la ricontatterà per il seguito. Una domanda? Risponda semplicemente a questa e-mail.`,
      refused: (w) => `${w} è stato avvisato. Se desidera riparlarne, risponda semplicemente a questa e-mail.`,
    },
    sentWith: (brand) => `Inviato con ${brand}.`,
  },
  es: {
    subject: { accepted: (n, w) => `Su aceptación del presupuesto ${n} — ${w}`, refused: (n, w) => `Su respuesta al presupuesto ${n} — ${w}` },
    hello: (name) => `Hola ${name}:`,
    body: {
      accepted: (w, n, t, d, s) => `Le confirmamos su aceptación del presupuesto ${n} de ${w}, por un importe de ${t} con IVA, dada en línea el ${d} a nombre de «${s}». El presupuesto aceptado va adjunto a este correo: consérvelo.`,
      refused: (w, n, t, d, s) => `Le confirmamos su rechazo del presupuesto ${n} de ${w}, por un importe de ${t} con IVA, dado en línea el ${d} a nombre de «${s}».`,
    },
    next: {
      accepted: (w) => `Se ha avisado a ${w}, que se pondrá en contacto con usted para los siguientes pasos. ¿Una pregunta? Responda simplemente a este correo.`,
      refused: (w) => `Se ha avisado a ${w}. Si desea volver a hablarlo, responda simplemente a este correo.`,
    },
    sentWith: (brand) => `Enviado con ${brand}.`,
  },
};

const copyFor = (locale: unknown) => COPY[locale as Locale] ?? COPY.fr;
const decisionOf = (value: unknown): Decision => (value === "refused" ? "refused" : "accepted");
const paragraph = { fontSize: "15px", lineHeight: "24px", color: "#2b211a" } as const;

function QuoteResponseReceiptEmail({
  locale = "fr",
  decision = "accepted",
  workshopName = "",
  signerName = "",
  number = "",
  total = "",
  respondedAt = "",
  brandName = "Ma Reliure",
}: QuoteResponseReceiptProps) {
  const copy = copyFor(locale);
  const d = decisionOf(decision);
  return (
    <Html lang={locale}>
      <Head />
      <Preview>{copy.subject[d](number, workshopName)}</Preview>
      <Body style={{ backgroundColor: "#ffffff", fontFamily: "Georgia, serif" }}>
        <Container style={{ maxWidth: "560px", margin: "0 auto", padding: "24px" }}>
          <Text style={paragraph}>{copy.hello(signerName)}</Text>
          <Text style={paragraph}>{copy.body[d](workshopName, number, total, respondedAt, signerName)}</Text>
          <Text style={paragraph}>{copy.next[d](workshopName)}</Text>
          <Text style={paragraph}>{workshopName}</Text>
          <Text style={{ fontSize: "12px", color: "#857a6e" }}>{copy.sentWith(brandName)}</Text>
        </Container>
      </Body>
    </Html>
  );
}

export const template = {
  component: QuoteResponseReceiptEmail,
  subject: (data: Record<string, unknown>) =>
    copyFor(data.locale).subject[decisionOf(data.decision)](String(data.number ?? ""), String(data.workshopName ?? "")),
  displayName: "Accusé de réception d'une réponse en ligne à un devis",
  previewData: {
    locale: "fr", decision: "accepted", workshopName: "Atelier Exemple", signerName: "Camille Martin",
    number: "D-2026-001", total: "240,00 €", respondedAt: "12 décembre 2026 à 10:00",
  },
} satisfies TemplateEntry;
