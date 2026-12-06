/**
 * Les pages légales de Ma Reliure.
 *
 * Elles remplacent, dans le tunnel, des liens vers les pages de Métré Build en
 * anglais — la politique d'un autre service, dans une autre langue, sur
 * l'écran même où quelqu'un consentait au traitement de ses données.
 *
 * Deux règles de rédaction, qui comptent plus que le style :
 *
 * - **Rien d'inventé.** Chaque affirmation factuelle correspond à ce que le
 *   code fait : les prestataires sont ceux qu'il appelle, la durée de 90 jours
 *   est celle du lien de récapitulatif, l'empreinte d'IP est salée parce que
 *   le code la sale. Là où une décision n'a pas encore été prise — durées de
 *   conservation, liste détaillée des sous-traitants —, la page le dit.
 * - **Pas de promesse commerciale déguisée.** Les conditions d'utilisation
 *   décrivent le dépôt d'un projet, qui existe. La commande, le paiement et
 *   l'expédition, qui n'existent pas, relèveront de conditions de vente
 *   publiées avant leur ouverture.
 *
 * Ces textes gagneraient à être relus par un juriste : ils sont exacts, pas
 * encore révisés.
 */
import type { ComponentType, ReactNode } from "react";
import { LandingFooter, LandingHeader } from "../landing/LandingChrome";
import {
  FineBinderyFooter,
  FineBinderyHeader,
} from "@/marketplace/pages/fineBindery/FineBinderyChrome";
import {
  formatLegalPagesUpdatedAt,
  MARELIURE_CONTACT_EMAIL,
  MARELIURE_PROVIDERS,
  MARELIURE_PUBLISHER,
  SUMMARY_LINK_VALIDITY_DAYS,
} from "@/marketplace/legal/legalEntity";

const SHELL = "mx-auto w-full max-w-[46rem] px-5 sm:px-8";

interface LegalSection {
  heading: string;
  body: ReactNode[];
}

const Mail = () => (
  <a href={`mailto:${MARELIURE_CONTACT_EMAIL}`} className="mr-link">
    {MARELIURE_CONTACT_EMAIL}
  </a>
);

/** Chaque page renvoie aux autres, jamais à elle-même. */
const LEGAL_PAGES_FR = [
  { href: "/mentions-legales", label: "mentions légales" },
  { href: "/confidentialite", label: "confidentialité" },
  { href: "/conditions", label: "conditions d'utilisation" },
  { href: "/conditions-generales-de-vente", label: "conditions de vente" },
] as const;

/**
 * Fine Bindery's own English pages — distinct routes rather than the same
 * URL resolved by Host (unlike /auth): a legal page's URL carries its own
 * SEO identity, and a French slug ("mentions-legales") should never be the
 * canonical home for English legal text.
 */
const LEGAL_PAGES_EN = [
  { href: "/legal-notice", label: "legal notice" },
  { href: "/privacy-policy", label: "privacy policy" },
  { href: "/terms-of-use", label: "terms of use" },
  { href: "/terms-of-sale", label: "terms of sale" },
] as const;

type LegalPath = (typeof LEGAL_PAGES_FR)[number]["href"] | (typeof LEGAL_PAGES_EN)[number]["href"];

function LegalLayout({
  path,
  title,
  eyebrow,
  updatedLabel,
  seeAlso,
  intro,
  sections,
  brand = "MA_RELIURE",
}: {
  path: LegalPath;
  title: string;
  eyebrow: string;
  updatedLabel: string;
  seeAlso: string;
  intro: ReactNode;
  sections: LegalSection[];
  brand?: "MA_RELIURE" | "FINE_BINDERY";
}) {
  const siblings = (brand === "FINE_BINDERY" ? LEGAL_PAGES_EN : LEGAL_PAGES_FR).filter(
    (page) => page.href !== path,
  );
  return (
    <div className="mr-site min-h-screen bg-mr-paper text-mr-graphite">
      {brand === "FINE_BINDERY" ? <FineBinderyHeader locale="en" /> : <LandingHeader />}
      <main id="contenu" className={`${SHELL} py-14 sm:py-20`}>
        <p className="mr-eyebrow">{eyebrow}</p>
        <h1 className="mr-title mt-4 text-mr-ink">{title}</h1>
        <p className="mr-small mt-3">{updatedLabel}</p>
        <div className="mr-lead mt-8">{intro}</div>
        <div className="mt-12 space-y-10">
          {sections.map((section) => (
            <section key={section.heading} className="border-t border-mr-rule pt-6">
              <h2 className="mr-heading text-mr-ink">{section.heading}</h2>
              <div className="mr-body mt-3 space-y-3">
                {section.body.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
        <nav
          aria-label={brand === "FINE_BINDERY" ? "Other legal information" : "Autres informations légales"}
          className="mr-small mt-14 border-t border-mr-rule pt-6"
        >
          {seeAlso}{" "}
          {siblings.map((page, index) => (
            <span key={page.href}>
              {index > 0 ? " · " : null}
              <a href={page.href} className="mr-link">
                {page.label}
              </a>
            </span>
          ))}
        </nav>
      </main>
      {brand === "FINE_BINDERY" ? <FineBinderyFooter locale="en" /> : <LandingFooter />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confidentialité — deux volets (pivot du 22 novembre 2026)
// ---------------------------------------------------------------------------

const PRIVACY_SECTIONS: LegalSection[] = [
  {
    heading: "Qui est responsable de vos données",
    body: [
      `Ma Reliure est un outil de devis, de facturation et de suivi de clientèle pour les ateliers de reliure et de restauration, édité par ${MARELIURE_PUBLISHER.name}. Deux situations se distinguent.`,
      "Si vous avez écrit à un atelier, ou visité le site : lorsque vous envoyez une demande de projet à un atelier, l'atelier est responsable de vos données et décide de ce qu'il en fait. Oppe les traite pour son compte et sur ses instructions, uniquement pour faire fonctionner l'outil. Pour la mesure de fréquentation du site et la sécurité du service, Oppe est responsable du traitement.",
      "Si vous êtes un atelier : Oppe est responsable du traitement des données de votre compte, de votre abonnement et de votre usage de l'outil.",
      <>
        L'identité complète d'Oppe figure dans les{" "}
        <a href="/mentions-legales" className="mr-link">
          mentions légales
        </a>
        . Pour toute question ou demande : <Mail />.
      </>,
    ],
  },
  {
    heading: "Vous avez écrit à un atelier : ce que vous transmettez",
    body: [
      "Ce que vous décrivez de l'ouvrage et du projet — titre, auteur, nature, dimensions, état, travaux souhaités, valeur et budget indicatifs, délai —, les photos que vous ajoutez, et vos coordonnées : nom, adresse e-mail, téléphone, code postal et ville.",
      "Si vous créez un compte client : votre adresse e-mail et les informations nécessaires à la connexion.",
    ],
  },
  {
    heading: "Pourquoi, et sur quelle base",
    body: [
      "Permettre à l'atelier de répondre à votre demande, de chiffrer le travail et de vous suivre ; vous envoyer le récapitulatif de votre demande ; protéger le service contre les abus ; mesurer, de façon agrégée, l'usage du site.",
      "La base est votre consentement, recueilli avant l'envoi de votre demande, et les échanges précontractuels menés à votre demande. Vous pouvez retirer votre consentement à tout moment, sans effet sur ce qui a été fait avant ce retrait.",
    ],
  },
  {
    heading: "Qui y a accès",
    body: [
      "L'atelier destinataire et son équipe ; l'équipe technique d'Oppe, pour le support et la sécurité. Oppe ne transmet votre demande à aucun autre atelier. Vos données ne sont ni vendues ni louées.",
      "Les photos de votre livre ne sont jamais publiées par Oppe. Un atelier ne peut publier une réalisation qu'avec votre accord.",
    ],
  },
  {
    heading: "Les données techniques",
    body: [
      "Pour limiter les abus, votre adresse IP est transformée en une empreinte non réversible avant d'être enregistrée. Nous ne conservons pas l'adresse IP elle-même.",
      "Pour mesurer la fréquentation, chaque page consultée est enregistrée de façon anonyme : la page, le site de provenance, la langue, le type d'appareil et une empreinte renouvelée chaque jour. Cette mesure n'utilise aucun cookie.",
    ],
  },
  {
    heading: "Vous êtes un atelier : vos données",
    body: [
      "Identité et coordonnées professionnelles, informations légales (SIRET, adresse, numéro de TVA), identifiants de connexion, journaux d'usage, données de facturation de l'abonnement et contenus de votre vitrine.",
      "Elles servent à exécuter le contrat d'abonnement, à facturer et respecter les obligations comptables, à assurer la sécurité et prévenir la fraude, à améliorer le service (intérêt légitime) et à vous adresser les messages liés à votre compte. Elles sont conservées pendant l'abonnement, puis selon les durées légales applicables aux données comptables ; les autres durées sont en cours de fixation.",
      "Pour les données de vos propres clients, vous êtes responsable du traitement et Oppe est votre sous-traitant : vous garantissez la licéité de la collecte, informez vos clients (cette page peut y servir) et recueillez les consentements nécessaires, notamment avant de publier une photo. À la fin de l'abonnement, ces données sont supprimées ou restituées selon vos instructions.",
    ],
  },
  {
    heading: "Nos prestataires",
    body: [
      `L'application est hébergée par ${MARELIURE_PROVIDERS.webHost.name}. La base de données et les photos sont hébergées par ${MARELIURE_PROVIDERS.dataHost.name}, dans une région de l'${MARELIURE_PROVIDERS.dataHost.region}.`,
      `Les e-mails, dont le récapitulatif de votre demande, sont envoyés par le service de messagerie de ${MARELIURE_PROVIDERS.email.name}, depuis une adresse du domaine ${MARELIURE_PROVIDERS.email.senderDomain}.`,
      `Lorsque vous ajoutez une photo, elle peut être analysée par un modèle d'intelligence artificielle via ${MARELIURE_PROVIDERS.ai.name} ; certaines analyses internes y recourent aussi. L'intelligence artificielle ne décide jamais d'un prix : l'atelier relit et valide tout avant envoi.`,
      "Le paiement de l'abonnement d'un atelier est assuré par Stripe, lorsque l'abonnement payant est ouvert. Oppe n'encaisse aucun paiement des clients des ateliers.",
      "Certains de ces prestataires sont établis hors de l'Union européenne. La liste détaillée des sous-traitants et des garanties encadrant d'éventuels transferts sera publiée sur cette page.",
    ],
  },
  {
    heading: "Combien de temps nous les conservons",
    body: [
      `Le lien vers le récapitulatif de votre demande reste valable ${SUMMARY_LINK_VALIDITY_DAYS} jours.`,
      "Vos informations sont conservées par l'atelier le temps de la relation commerciale, puis selon ses obligations légales. Les durées définitives sont en cours de fixation et seront indiquées ici. Vous pouvez demander la suppression de vos données à tout moment.",
    ],
  },
  {
    heading: "Ce que le site enregistre dans votre navigateur",
    body: [
      "Un identifiant de session, pour que vous retrouviez une demande interrompue — « Envoyer une autre demande » l'efface ; un identifiant de visite, effacé à la fermeture de l'onglet, pour la mesure de fréquentation ; et, si vous avez un compte, les informations de connexion.",
      "Aucun cookie publicitaire ni de mesure d'audience tierce n'est utilisé.",
    ],
  },
  {
    heading: "Vos droits",
    body: [
      "Vous pouvez accéder à vos données, les rectifier, les faire effacer, en limiter le traitement, vous y opposer, en recevoir une copie dans un format réutilisable, retirer votre consentement et définir des directives sur leur sort après votre décès.",
      <>
        Si vous avez écrit à un atelier, adressez-vous d'abord à lui ; vous pouvez aussi écrire à{" "}
        <Mail />, qui transmettra. Vous pouvez adresser une réclamation à la CNIL,{" "}
        <a href="https://www.cnil.fr" className="mr-link" rel="noreferrer" target="_blank">
          www.cnil.fr
        </a>
        .
      </>,
    ],
  },
];

export function ConfidentialitePage() {
  return (
    <LegalLayout
      path="/confidentialite"
      title="Politique de confidentialité"
      eyebrow="Informations légales"
      updatedLabel={`Dernière mise à jour : ${formatLegalPagesUpdatedAt("fr-FR")}`}
      seeAlso="Voir aussi :"
      intro="Qui est responsable de vos données selon que vous avez écrit à un atelier ou que vous en êtes un, et comment garder la main dessus."
      sections={PRIVACY_SECTIONS}
    />
  );
}

// ---------------------------------------------------------------------------
// Conditions d'utilisation
// ---------------------------------------------------------------------------

const TERMS_SECTIONS: LegalSection[] = [
  {
    heading: "Objet",
    body: [
      `Ces conditions encadrent l'accès au site Ma Reliure, édité par ${MARELIURE_PUBLISHER.name}. Les mentions légales figurent sur le site.`,
    ],
  },
  {
    heading: "Deux usages du site",
    body: [
      <>
        Atelier : il crée un compte et utilise l'outil selon les{" "}
        <a href="/conditions-ateliers" className="mr-link">
          conditions ateliers
        </a>
        .
      </>,
      "Visiteur d'un atelier : lorsque vous envoyez une demande de projet depuis le site ou le lien d'un atelier, vous vous adressez directement à cet atelier. L'atelier est seul vendeur : c'est lui qui répond, établit un devis et facture. Ma Reliure fournit l'outil qui transmet la demande ; elle n'est pas partie au contrat et n'encaisse aucun paiement.",
    ],
  },
  {
    heading: "Aucun engagement",
    body: [
      <>
        L'envoi d'une demande de projet ne constitue ni une commande, ni une acceptation. Un prix
        n'est ferme qu'une fois indiqué dans le devis de l'atelier, dont les conditions de vente
        s'appliquent. Voir les{" "}
        <a href="/conditions-generales-de-vente" className="mr-link">
          conditions de vente
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Vos informations et vos photos",
    body: [
      "Vous ne transmettez que des informations exactes et des photos dont vous avez les droits. Les photos de votre livre ne sont jamais publiées par Ma Reliure ; un atelier ne peut publier une réalisation qu'avec votre accord.",
    ],
  },
  {
    heading: "Utilisation du site",
    body: [
      "Le site ne doit pas être utilisé de façon abusive : envois automatisés, contenus illicites, tentative d'accès aux comptes ou aux données d'autrui ou de perturbation du service.",
    ],
  },
  {
    heading: "Propriété intellectuelle",
    body: [
      `Les textes, le nom Ma Reliure et la présentation du site appartiennent à ${MARELIURE_PUBLISHER.name}. Les photographies des réalisations sont celles de l'Atelier Reliure Ferrière, à Orléans, reproduites avec son autorisation. Toute reproduction sans accord préalable est interdite.`,
    ],
  },
  {
    heading: "Disponibilité",
    body: [
      "Nous faisons notre possible pour que le site reste accessible, sans pouvoir garantir un fonctionnement ininterrompu ou exempt d'erreur.",
    ],
  },
  {
    heading: "Données personnelles",
    body: [
      <>
        Le traitement de vos données est décrit dans la{" "}
        <a href="/confidentialite" className="mr-link">
          politique de confidentialité
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Évolution et droit applicable",
    body: [
      "Ces conditions peuvent évoluer ; la version applicable est celle publiée sur cette page. Elles sont soumises au droit français, sous réserve des dispositions plus protectrices dont vous bénéficiez en tant que consommateur.",
      <>
        Pour toute question : <Mail />.
      </>,
    ],
  },
];

export function ConditionsPage() {
  return (
    <LegalLayout
      path="/conditions"
      title="Conditions d'utilisation"
      eyebrow="Informations légales"
      updatedLabel={`Dernière mise à jour : ${formatLegalPagesUpdatedAt("fr-FR")}`}
      seeAlso="Voir aussi :"
      intro="Ce que vous pouvez attendre du site, et qui est votre interlocuteur lorsque vous écrivez à un atelier."
      sections={TERMS_SECTIONS}
    />
  );
}

// ---------------------------------------------------------------------------
// Conditions de vente : l'atelier vend, Oppe ne vend plus rien au client final
// (pivot du 22 novembre 2026). La page reste en ligne pour les commandes
// antérieures et pour orienter les visiteurs.
// ---------------------------------------------------------------------------

const SALES_TERMS_SECTIONS_FR: LegalSection[] = [
  {
    heading: "Qui vend",
    body: [
      "Depuis le 22 novembre 2026, Ma Reliure ne vend plus de prestation au client final. Chaque atelier est seul vendeur : il fixe ses prix, ses délais et ses conditions, établit son devis et sa facture, et contracte directement avec vous.",
      `${MARELIURE_PUBLISHER.name} fournit l'outil qui transmet votre demande à l'atelier. Elle n'est partie à aucun contrat entre l'atelier et vous, n'encaisse aucun paiement et ne prélève aucun frais sur le prix de la prestation.`,
    ],
  },
  {
    heading: "Les conditions de vente applicables",
    body: [
      "Les conditions de vente qui s'appliquent à votre commande sont celles de l'atelier, indiquées sur son devis ou sa page. Elles précisent notamment le prix, le paiement, le délai, la garantie, le transport éventuel, le droit de rétractation lorsqu'il s'applique et les modalités de réclamation.",
      "Demandez-les à l'atelier avant d'accepter un devis. Le transport de votre livre, son assurance éventuelle et le choix du transporteur relèvent de l'atelier et de vous.",
    ],
  },
  {
    heading: "Commandes antérieures au 22 novembre 2026",
    body: [
      <>
        Une commande passée auprès de Ma Reliure avant cette date reste régie par les conditions
        applicables à sa date. Vous pouvez les obtenir en écrivant à <Mail />.
      </>,
    ],
  },
  {
    heading: "Données personnelles",
    body: [
      <>
        Le traitement de vos données est décrit dans la{" "}
        <a href="/confidentialite" className="mr-link">
          politique de confidentialité
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Droit applicable et litiges",
    body: [
      "Ces informations sont soumises au droit français, sous réserve des dispositions plus protectrices dont vous bénéficiez en tant que consommateur dans votre pays de résidence.",
      <>
        Pour toute question : <Mail />.
      </>,
    ],
  },
];

export function ConditionsVentePage() {
  return (
    <LegalLayout
      path="/conditions-generales-de-vente"
      title="Conditions de vente"
      eyebrow="Informations légales"
      updatedLabel={`Dernière mise à jour : ${formatLegalPagesUpdatedAt("fr-FR")}`}
      seeAlso="Voir aussi :"
      intro="Ma Reliure ne vend pas : c'est l'atelier auquel vous écrivez qui vend et dont les conditions s'appliquent."
      sections={SALES_TERMS_SECTIONS_FR}
    />
  );
}


// ---------------------------------------------------------------------------
// Mentions légales
// ---------------------------------------------------------------------------

const NOTICE_SECTIONS: LegalSection[] = [
  {
    heading: "Éditeur",
    body: [
      `Ma Reliure est un service édité par ${MARELIURE_PUBLISHER.name}, ${MARELIURE_PUBLISHER.legalFormInSentence} au capital de ${MARELIURE_PUBLISHER.capital}.`,
      `Siège social : ${MARELIURE_PUBLISHER.address}.`,
      `SIREN : ${MARELIURE_PUBLISHER.siren} — SIRET (siège) : ${MARELIURE_PUBLISHER.siret}. ${MARELIURE_PUBLISHER.rcs}. N° TVA intracommunautaire : ${MARELIURE_PUBLISHER.vat}.`,
      <>
        Contact : <Mail />.
      </>,
    ],
  },
  {
    heading: "Directeur de la publication",
    body: [`${MARELIURE_PUBLISHER.publicationDirector}, ${MARELIURE_PUBLISHER.publicationDirectorTitleFr} de ${MARELIURE_PUBLISHER.name}.`],
  },
  {
    heading: "Hébergement",
    body: [
      `Site : ${MARELIURE_PROVIDERS.webHost.name}, ${MARELIURE_PROVIDERS.webHost.address}.`,
      `Données et photos : ${MARELIURE_PROVIDERS.dataHost.name}, région ${MARELIURE_PROVIDERS.dataHost.region}.`,
    ],
  },
  {
    heading: "Crédits photographiques",
    body: ["Atelier Reliure Ferrière, Orléans."],
  },
];

export function MentionsLegalesPage() {
  return (
    <LegalLayout
      path="/mentions-legales"
      title="Mentions légales"
      eyebrow="Informations légales"
      updatedLabel={`Dernière mise à jour : ${formatLegalPagesUpdatedAt("fr-FR")}`}
      seeAlso="Voir aussi :"
      intro="Qui édite Ma Reliure et où le site est hébergé."
      sections={NOTICE_SECTIONS}
    />
  );
}

// ---------------------------------------------------------------------------
// Fine Bindery — English legal pages
//
// Same legal entity, same facts (OPPE SAS, its SIREN, its providers) —
// translated presentation, not a second company. "Fine Bindery" replaces
// "Ma Reliure" only where the text names the *service*, never the
// publisher. These are direct translations of the French originals above
// and should get the same legal review before being treated as the
// authoritative English text (§ the file's own opening note) — and,
// separately, may need review against consumer-protection law in the
// customer's own country, which a translation alone does not resolve.
// ---------------------------------------------------------------------------

const PRIVACY_SECTIONS_EN: LegalSection[] = [
  {
    heading: "Who is responsible for your data",
    body: [
      `Fine Bindery is a quoting, invoicing and customer-tracking tool for bookbinding and restoration workshops, published by ${MARELIURE_PUBLISHER.name}. Two situations need to be told apart.`,
      "If you wrote to a workshop, or visited the site: when you send a project request to a workshop, that workshop is responsible for your data and decides what to do with it. Oppe processes it on the workshop's behalf and on its instructions, solely to run the tool. For the measurement of site traffic and the security of the service, Oppe is the controller.",
      "If you are a workshop: Oppe is the controller of the data relating to your account, your subscription and your use of the tool.",
      <>
        Oppe's full identity is set out in the{" "}
        <a href="/legal-notice" className="mr-link">
          legal notice
        </a>
        . For any question or request: <Mail />.
      </>,
    ],
  },
  {
    heading: "You wrote to a workshop: what you send",
    body: [
      "What you describe about the book and the project — title, author, nature, dimensions, condition, work requested, indicative value and budget, timeline —, the photographs you add, and your contact details: name, email address, phone number, ZIP/postal code and city.",
      "If you create a customer account: your email address and the information required to sign in.",
    ],
  },
  {
    heading: "Why, and on what basis",
    body: [
      "To let the workshop respond to your request, price the work and follow up with you; to send you your request summary; to protect the service from abuse; to understand, in aggregate, how the site is used.",
      "The basis is your consent, collected before your request is sent, and the pre-contractual exchanges carried out at your request. You may withdraw your consent at any time, without effect on what was done before that withdrawal.",
    ],
  },
  {
    heading: "Who has access",
    body: [
      "The workshop that receives your request and its team; Oppe's technical team, for support and security. Oppe does not pass your request to any other workshop. Your data is neither sold nor rented.",
      "Oppe never publishes photographs of your book. A workshop may publish a piece of work only with your agreement.",
    ],
  },
  {
    heading: "Technical data",
    body: [
      "To limit abuse, your IP address is turned into a non-reversible fingerprint before being recorded. We do not retain the IP address itself.",
      "To measure traffic, each page visited is recorded anonymously: the page, the referring site, the language, the device type and a fingerprint renewed each day. This measurement uses no cookies.",
    ],
  },
  {
    heading: "You are a workshop: your data",
    body: [
      "Your professional identity and contact details, legal information (company number, address, VAT or sales-tax number), sign-in credentials, usage logs, subscription billing data and the content of your showcase.",
      "It is used to perform the subscription contract, to invoice and meet accounting obligations, to keep the service secure and prevent fraud, to improve the service (legitimate interest) and to send you messages about your account. It is kept for the duration of the subscription, then for the legal periods applying to accounting data; other retention periods are still being set.",
      "For your own customers' data, you are the controller and Oppe is your processor: you warrant that the data was lawfully collected, inform your customers (this page may be used for that purpose) and obtain any consent required, in particular before publishing a photograph. When the subscription ends, this data is deleted or returned according to your instructions.",
    ],
  },
  {
    heading: "Our providers",
    body: [
      `The application is hosted by ${MARELIURE_PROVIDERS.webHost.name}. The database and photographs are hosted by ${MARELIURE_PROVIDERS.dataHost.name}, in a region of the ${MARELIURE_PROVIDERS.dataHost.region}.`,
      `Emails, including your request summary, are sent through ${MARELIURE_PROVIDERS.email.name}'s email service, from an address on the ${MARELIURE_PROVIDERS.email.senderDomain} domain.`,
      `When you add a photograph, it may be analysed by an artificial intelligence model via ${MARELIURE_PROVIDERS.ai.name}; some internal analyses also use it. Artificial intelligence never sets a price: the workshop reviews and approves everything before it is sent.`,
      "A workshop's subscription is paid through Stripe, when the paid subscription is open. Oppe collects no payment from workshops' customers.",
      "Some of these providers are established outside the European Union. A detailed list of subprocessors and the safeguards governing any transfers will be published on this page.",
    ],
  },
  {
    heading: "How long we keep it",
    body: [
      `The link to your request summary remains valid for ${SUMMARY_LINK_VALIDITY_DAYS} days.`,
      "Your information is kept by the workshop for the duration of the commercial relationship, then according to its legal obligations. Final retention periods are still being set and will be shown here. You may request deletion of your data at any time.",
    ],
  },
  {
    heading: "What the site stores in your browser",
    body: [
      "A session identifier, so you can return to an interrupted request — \"Send another request\" clears it; a visit identifier, cleared when the tab is closed, for traffic measurement; and, if you have an account, your sign-in information.",
      "No advertising or third-party audience-measurement cookies are used.",
    ],
  },
  {
    heading: "Your rights",
    body: [
      "You may access your data, correct it, have it erased, restrict its processing, object to it, receive a copy in a reusable format, withdraw your consent, and set directives for its fate after your death.",
      <>
        If you wrote to a workshop, contact it first; you may also write to <Mail />, which will
        forward your request. Depending on your country of residence, you may also have the right
        to lodge a complaint with your local data protection authority — in France, the CNIL,{" "}
        <a href="https://www.cnil.fr" className="mr-link" rel="noreferrer" target="_blank">
          www.cnil.fr
        </a>
        .
      </>,
    ],
  },
];

export function PrivacyPage() {
  return (
    <LegalLayout
      brand="FINE_BINDERY"
      path="/privacy-policy"
      title="Privacy Policy"
      eyebrow="Legal information"
      updatedLabel={`Last updated: ${formatLegalPagesUpdatedAt("en-US")}`}
      seeAlso="See also:"
      intro="Who is responsible for your data depending on whether you wrote to a workshop or are one, and how to stay in control of it."
      sections={PRIVACY_SECTIONS_EN}
    />
  );
}

const TERMS_SECTIONS_EN: LegalSection[] = [
  {
    heading: "Purpose",
    body: [
      `These terms govern access to the Fine Bindery site, published by ${MARELIURE_PUBLISHER.name}. The legal notice is available on the site.`,
    ],
  },
  {
    heading: "Two ways of using the site",
    body: [
      "Workshop: it creates an account and uses the tool under the workshop terms provided to it at sign-up.",
      "Visitor of a workshop: when you send a project request from a workshop's site or link, you are addressing that workshop directly. The workshop is the sole seller: it replies, issues a quote and invoices. Fine Bindery provides the tool that passes the request on; it is not a party to the contract and collects no payment.",
    ],
  },
  {
    heading: "No commitment",
    body: [
      "Sending a project request constitutes neither an order nor an acceptance. A price only becomes firm once stated in the workshop's quote, and the workshop's terms of sale then apply.",
      <>
        See the{" "}
        <a href="/terms-of-sale" className="mr-link">
          Terms of Sale
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Your information and photographs",
    body: [
      "You undertake to provide accurate information and warrant that you hold the rights to the photographs you send. Fine Bindery never publishes photographs of your book; a workshop may publish a piece of work only with your agreement.",
    ],
  },
  {
    heading: "Use of the site",
    body: [
      "The site must not be used abusively: automated submissions, unlawful content, attempts to access other people's accounts or data, or attempts to disrupt the service.",
    ],
  },
  {
    heading: "Intellectual property",
    body: [
      `The text, the Fine Bindery name and the site's presentation belong to ${MARELIURE_PUBLISHER.name}. Photographs of finished work belong to Atelier Reliure Ferrière, in Orléans, France, reproduced with its permission. Any reproduction without prior agreement is prohibited.`,
    ],
  },
  {
    heading: "Availability",
    body: [
      "We do our best to keep the site accessible, but cannot guarantee uninterrupted or error-free operation.",
    ],
  },
  {
    heading: "Personal data",
    body: [
      <>
        The processing of your data is described in the{" "}
        <a href="/privacy-policy" className="mr-link">
          Privacy Policy
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Changes and governing law",
    body: [
      "These terms may change; the applicable version is the one published on this page. They are governed by French law, subject to any more protective provisions you benefit from as a consumer under your own country's law.",
      <>
        For any question: <Mail />.
      </>,
    ],
  },
];

export function TermsPage() {
  return (
    <LegalLayout
      brand="FINE_BINDERY"
      path="/terms-of-use"
      title="Terms of Use"
      eyebrow="Legal information"
      updatedLabel={`Last updated: ${formatLegalPagesUpdatedAt("en-US")}`}
      seeAlso="See also:"
      intro="What you can expect from the site, and who your counterpart is when you write to a workshop."
      sections={TERMS_SECTIONS_EN}
    />
  );
}

// ---------------------------------------------------------------------------
// Terms of Sale: the workshop sells, Oppe sells nothing to the end customer
// (pivot of 22 November 2026). Fine Bindery is a worldwide service: the
// workshop's own terms carry the price, tax and withdrawal rules of its
// country, so this page only says who sells and points to them.
// ---------------------------------------------------------------------------

const SALES_TERMS_SECTIONS_EN: LegalSection[] = [
  {
    heading: "Who sells",
    body: [
      "Since 22 November 2026, Fine Bindery no longer sells a service to the end customer. Each workshop is the sole seller: it sets its own prices, lead times and terms, issues its own quote and invoice, and contracts directly with you.",
      `${MARELIURE_PUBLISHER.name} provides the tool that passes your request on to the workshop. It is not a party to any contract between the workshop and you, collects no payment and takes no fee on the price of the service.`,
    ],
  },
  {
    heading: "The terms of sale that apply",
    body: [
      "The terms of sale that apply to your order are the workshop's, shown on its quote or its page. They set out in particular the price, payment, lead time, warranty, any shipping, the right of withdrawal where it applies, and how to make a complaint. Taxes are those of the workshop's own regime and country.",
      "Ask the workshop for them before accepting a quote. Shipping your book, any insurance and the choice of carrier are matters for the workshop and you.",
    ],
  },
  {
    heading: "Orders placed before 22 November 2026",
    body: [
      <>
        An order placed with Fine Bindery before that date remains governed by the terms that
        applied on that date. You can obtain them by writing to <Mail />.
      </>,
    ],
  },
  {
    heading: "Personal data",
    body: [
      <>
        The processing of your data is described in the{" "}
        <a href="/privacy-policy" className="mr-link">
          Privacy Policy
        </a>
        .
      </>,
    ],
  },
  {
    heading: "Governing law and disputes",
    body: [
      "This information is governed by French law, subject to any more protective provisions you benefit from as a consumer under the law of your country of residence.",
      <>
        For any question: <Mail />.
      </>,
    ],
  },
];

export function TermsOfSalePage() {
  return (
    <LegalLayout
      brand="FINE_BINDERY"
      path="/terms-of-sale"
      title="Terms of Sale"
      eyebrow="Legal information"
      updatedLabel={`Last updated: ${formatLegalPagesUpdatedAt("en-US")}`}
      seeAlso="See also:"
      intro="Fine Bindery does not sell: the workshop you write to sells, and its terms apply."
      sections={SALES_TERMS_SECTIONS_EN}
    />
  );
}

const NOTICE_SECTIONS_EN: LegalSection[] = [
  {
    heading: "Publisher",
    body: [
      `Fine Bindery is a service published by ${MARELIURE_PUBLISHER.name}, a French ${MARELIURE_PUBLISHER.legalForm} with a share capital of ${MARELIURE_PUBLISHER.capital}.`,
      `Registered office: ${MARELIURE_PUBLISHER.address}, France.`,
      `SIREN: ${MARELIURE_PUBLISHER.siren} — SIRET (head office): ${MARELIURE_PUBLISHER.siret}. ${MARELIURE_PUBLISHER.rcs}. Intra-EU VAT number: ${MARELIURE_PUBLISHER.vat}.`,
      <>
        Contact: <Mail />.
      </>,
    ],
  },
  {
    heading: "Publication director",
    body: [`${MARELIURE_PUBLISHER.publicationDirector}, ${MARELIURE_PUBLISHER.publicationDirectorTitleEn} of ${MARELIURE_PUBLISHER.name}.`],
  },
  {
    heading: "Hosting",
    body: [
      `Site: ${MARELIURE_PROVIDERS.webHost.name}, ${MARELIURE_PROVIDERS.webHost.address}.`,
      `Data and photographs: ${MARELIURE_PROVIDERS.dataHost.name}, ${MARELIURE_PROVIDERS.dataHost.region} region.`,
    ],
  },
  {
    heading: "Photo credits",
    body: ["Atelier Reliure Ferrière, Orléans, France."],
  },
];

export function LegalNoticePage() {
  return (
    <LegalLayout
      brand="FINE_BINDERY"
      path="/legal-notice"
      title="Legal Notice"
      eyebrow="Legal information"
      updatedLabel={`Last updated: ${formatLegalPagesUpdatedAt("en-US")}`}
      seeAlso="See also:"
      intro="Who publishes Fine Bindery, and where the site is hosted."
      sections={NOTICE_SECTIONS_EN}
    />
  );
}
