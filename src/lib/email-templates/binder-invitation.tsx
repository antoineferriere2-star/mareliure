// Invitation à rejoindre un atelier (§7 du cahier des charges du 11 septembre
// 2026). Ma Reliure en français ; un atelier Fine Bindery reçoit l'invitation
// à sa marque, dans sa langue, avec un lien vers finebindery.com où vit sa
// session. Métré Build n'a pas d'ateliers.
// Le jeton en clair n'apparaît que dans le lien — jamais journalisé, jamais
// renvoyé par une autre voie que cet e-mail (voir inviteBinderMember).
import * as React from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { canonicalHome } from "@/marketplace/brand/brandConfig";
import { MARELIURE_CANONICAL_ORIGIN } from "@/marketplace/config";
import type { TemplateEntry } from "./registry";

type Locale = "fr-FR" | "en-US" | "de-DE" | "it-IT" | "es-ES";

interface BinderInvitationEmailProps {
  workshopName?: string;
  invitationToken?: string;
  /** "FINE_BINDERY" : marque, lien et langue de Fine Bindery ; sinon Ma Reliure. */
  brand?: string;
  locale?: Locale;
}

const COPY: Record<Locale, {
  fallbackWorkshop: string;
  join: (workshop: string, brand: string) => string;
  heading: (workshop: string) => string;
  before: (brand: string) => string;
  after: string;
  button: string;
  ignore: string;
}> = {
  "fr-FR": {
    fallbackWorkshop: "votre atelier",
    join: (workshop, brand) => `Rejoignez ${workshop} sur ${brand}`,
    heading: (workshop) => `Rejoignez ${workshop}`,
    before: (brand) => `${brand} vous invite à activer votre accès à l'espace atelier de `,
    after: ". Ce lien est personnel et valable 7 jours ; il ne sert qu'une fois.",
    button: "Activer mon accès",
    ignore: "Vous n'attendiez pas cette invitation ? Vous pouvez ignorer ce message : aucun accès ne sera ouvert sans confirmation.",
  },
  "en-US": {
    fallbackWorkshop: "your workshop",
    join: (workshop, brand) => `Join ${workshop} on ${brand}`,
    heading: (workshop) => `Join ${workshop}`,
    before: (brand) => `${brand} invites you to activate your access to the workshop space of `,
    after: ". This link is personal, valid for 7 days and works only once.",
    button: "Activate my access",
    ignore: "Not expecting this invitation? You can ignore this message: no access is opened without confirmation.",
  },
  "de-DE": {
    fallbackWorkshop: "Ihre Werkstatt",
    join: (workshop, brand) => `Ihr Zugang zu ${workshop} auf ${brand}`,
    heading: (workshop) => `Ihr Zugang zu ${workshop}`,
    before: (brand) => `${brand} lädt Sie ein, Ihren Zugang zum Werkstattbereich von `,
    after: " zu aktivieren. Dieser Link ist persönlich, 7 Tage gültig und nur einmal verwendbar.",
    button: "Meinen Zugang aktivieren",
    ignore: "Sie haben diese Einladung nicht erwartet? Dann können Sie diese Nachricht ignorieren: Ohne Bestätigung wird kein Zugang eröffnet.",
  },
  "it-IT": {
    fallbackWorkshop: "il vostro laboratorio",
    join: (workshop, brand) => `Unitevi a ${workshop} su ${brand}`,
    heading: (workshop) => `Unitevi a ${workshop}`,
    before: (brand) => `${brand} vi invita ad attivare il vostro accesso allo spazio laboratorio di `,
    after: ". Questo link è personale, valido 7 giorni e si usa una sola volta.",
    button: "Attiva il mio accesso",
    ignore: "Non vi aspettavate questo invito? Potete ignorare questo messaggio: nessun accesso viene aperto senza conferma.",
  },
  "es-ES": {
    fallbackWorkshop: "su taller",
    join: (workshop, brand) => `Únase a ${workshop} en ${brand}`,
    heading: (workshop) => `Únase a ${workshop}`,
    before: (brand) => `${brand} le invita a activar su acceso al espacio de taller de `,
    after: ". Este enlace es personal, válido durante 7 días y solo se puede usar una vez.",
    button: "Activar mi acceso",
    ignore: "¿No esperaba esta invitación? Puede ignorar este mensaje: no se abre ningún acceso sin confirmación.",
  },
};

function audience(data: { brand?: unknown; locale?: unknown }) {
  const fineBindery = data.brand === "FINE_BINDERY";
  const locale: Locale = fineBindery && typeof data.locale === "string" && data.locale in COPY ? (data.locale as Locale) : "fr-FR";
  return {
    brandName: fineBindery ? "Fine Bindery" : "Ma Reliure",
    origin: fineBindery ? canonicalHome("FINE_BINDERY").replace(/\/+$/, "") : MARELIURE_CANONICAL_ORIGIN,
    locale,
    t: COPY[locale],
  };
}

const BinderInvitationEmail = ({
  workshopName,
  invitationToken = "",
  brand,
  locale,
}: BinderInvitationEmailProps) => {
  const { brandName, origin, locale: lang, t } = audience({ brand, locale });
  const workshop = workshopName ?? t.fallbackWorkshop;
  const acceptUrl = `${origin}/invitation-atelier/${invitationToken}`;
  return (
    <Html lang={lang}>
      <Head />
      <Preview>{t.join(workshop, brandName)}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text style={eyebrow}>{brandName}</Text>
          <Heading style={heading}>{t.heading(workshop)}</Heading>
          <Text style={paragraph}>
            {t.before(brandName)}
            <strong>{workshop}</strong>
            {t.after}
          </Text>
          <Section style={{ marginTop: "8px" }}>
            <Button href={acceptUrl} style={button}>
              {t.button}
            </Button>
          </Section>
          <Text style={footer}>{t.ignore}</Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template: TemplateEntry = {
  component: BinderInvitationEmail,
  subject: (data) => {
    const { brandName, t } = audience(data);
    return t.join(typeof data.workshopName === "string" ? data.workshopName : t.fallbackWorkshop, brandName);
  },
  displayName: "Binder Invitation",
  previewData: { workshopName: "Atelier Ferrière", invitationToken: "preview-token" },
};

const main = { backgroundColor: "#fbfaf7", fontFamily: "Arial, Helvetica, sans-serif" };
const container = { margin: "0 auto", padding: "40px 20px", maxWidth: "560px" };
const eyebrow = {
  fontSize: "12px",
  letterSpacing: "1.6px",
  textTransform: "uppercase" as const,
  color: "#17130f",
  margin: "0 0 6px",
  fontWeight: 700,
};
const heading = { fontSize: "22px", color: "#17130f", margin: "0 0 16px" };
const paragraph = { fontSize: "15px", lineHeight: "24px", color: "#3c352d" };
const button = {
  backgroundColor: "#17130f",
  color: "#fbfaf7",
  borderRadius: "2px",
  padding: "12px 22px",
  fontSize: "14px",
  fontWeight: 700,
  textDecoration: "none",
  display: "inline-block",
};
const footer = { fontSize: "13px", color: "#6d655a", marginTop: "28px" };
