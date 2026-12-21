/**
 * L'entête, le pied de page et le bouton d'entrée dans le Project Intake.
 *
 * Ces trois éléments reviennent à plusieurs endroits de la page ; les isoler
 * évite qu'un lien change à un endroit et pas à l'autre — le genre d'écart qui
 * ne se voit qu'en production.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BOOKBINDING_PUBLIC_TOKEN } from "@/build/constants";
import { MARELIURE_BRAND } from "@/marketplace/config";
import { isMaReliure } from "@/brand";
import { ANCHORS } from "./content";
import { MARELIURE_CONTACT_EMAIL } from "@/marketplace/legal/legalEntity";
import { actionClass } from "./actions";
import { usePageViewTracking } from "@/build/pages/public/usePageViewTracking";

/**
 * Le lien d'évitement : premier élément atteint au clavier, invisible tant
 * qu'il n'a pas le focus. Il saute l'entête et sa navigation pour aller au
 * <main id="contenu"> de la page — sans lui, chaque page imposait de traverser
 * tout le menu à chaque visite (WCAG 2.4.1).
 */
export function SkipLink({ label }: { label: string }) {
  return (
    <a
      href="#contenu"
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:bg-mr-paper focus:px-4 focus:py-2.5 focus:text-[0.9375rem] focus:font-semibold focus:text-mr-ink"
    >
      {label}
    </a>
  );
}

/**
 * Un seul conteneur pour toutes les pages éditoriales. Les variations se
 * font en colonnes — jamais une seconde largeur ailleurs dans le produit.
 */
export const SHELL = "mx-auto w-full max-w-[80rem] px-5 sm:px-8";

/**
 * L'ouverture d'une section : surtitre, titre, chapô.
 *
 * Alignée à gauche partout. Centrer un titre est le réflexe qui fait ressembler
 * une page à un gabarit — le lecteur perd le bord sur lequel son œil revient.
 * Partagée entre la landing et toute autre page éditoriale (partenaires
 * relieurs) : une seconde définition aurait fini par diverger silencieusement.
 */
export function SectionHead({
  eyebrow,
  title,
  lead,
  tone = "ink",
  folio,
  className = "",
  as: Heading = "h2",
}: {
  eyebrow: string;
  title: ReactNode;
  lead?: ReactNode;
  tone?: "ink" | "paper";
  /** Chiffre romain du chapitre. Avec lui, la section s'ouvre sur le double filet, pleine largeur. */
  folio?: string;
  className?: string;
  /** h1 pour l'ouverture d'une page dont c'est le titre principal ; h2 partout ailleurs. */
  as?: "h1" | "h2";
}) {
  if (folio) {
    return (
      <div className={className}>
        <SectionRule folio={folio} tone={tone} />
        <SectionHead eyebrow={eyebrow} title={title} lead={lead} tone={tone} className="mt-8" as={Heading} />
      </div>
    );
  }
  return (
    <div className={`max-w-[46rem] ${className}`}>
      <p className="mr-eyebrow">{eyebrow}</p>
      <Heading className={`mr-title mt-4 ${tone === "paper" ? "text-mr-paper" : "text-mr-ink"}`}>
        {title}
      </Heading>
      {lead && <p className="mr-lead mt-5">{lead}</p>}
    </div>
  );
}

/**
 * L'ouverture d'un chapitre : le folio, puis le double filet du doreur sur
 * toute la largeur. Décoratif pour un lecteur d'écran — le titre qui suit
 * porte la structure.
 */
export function SectionRule({ folio, tone = "ink" }: { folio: string; tone?: "ink" | "paper" }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-5">
      <span className={`mr-folio ${tone === "paper" ? "text-mr-paper/80" : "text-mr-bordeaux"}`}>{folio}</span>
      <span className="mr-filet flex-1" />
    </div>
  );
}

/**
 * La Mission Métré, atteinte par sa route typée — le même `/m/:publicToken`
 * que toutes les autres Missions. Il n'existe pas de runtime spécifique à la
 * reliure, et il ne doit jamais en exister un.
 */
const INTAKE_PARAMS = { publicToken: BOOKBINDING_PUBLIC_TOKEN } as const;

export const INTAKE_LABEL = "Présenter mon livre";

/**
 * Le bouton unique de la page.
 *
 * Angles nets plutôt que pilule : la pilule est le bouton par défaut de toutes
 * les landings SaaS, et c'est précisément ce dont cette page doit se
 * distinguer. La sans-serif reste, elle — un bouton n'est pas un titre.
 */
export function IntakeCta({
  variant = "solid",
  size = "default",
  onInk = false,
}: {
  variant?: "solid" | "outline";
  /** `compact` pour l'entête, où le bouton accompagne la lecture au lieu de l'ouvrir. */
  size?: "default" | "compact";
  /** Posé sur une section d'encre : le bouton s'inverse. */
  onInk?: boolean;
}) {
  // Les classes viennent de `actions.tsx` : un seul système de boutons pour
  // tous les sites publics, une seule classe de taille par variante.
  return (
    <Link
      to="/m/$publicToken"
      params={INTAKE_PARAMS}
      className={actionClass(variant === "solid" ? "primary" : "secondary", size, onInk)}
    >
      {INTAKE_LABEL}
    </Link>
  );
}

/** La même Mission, en lien de texte : pour une page dont le bouton principal sert un autre public. */
export function IntakeTextLink({ children }: { children: ReactNode }) {
  return (
    <Link to="/m/$publicToken" params={INTAKE_PARAMS} className="mr-link mr-tap">
      {children}
    </Link>
  );
}

/**
 * Où vit la landing sur ce déploiement.
 *
 * Sur Ma Reliure c'est la racine ; sur Métré Build la landing reliure est une
 * page parmi d'autres. La distinction compte dès qu'une seconde page publique
 * existe : depuis `/tarifs`, une ancre nue comme `#savoir-faire` ne désigne
 * rien et le lien ne fait rien. Préfixée par la landing, elle y ramène.
 *
 * `isMaReliure` est une constante de compilation : la branche non retenue est
 * retirée du bundle.
 */
const LANDING_PATH = isMaReliure ? "/" : "/reliure";

/**
 * Les ancres sont absolues plutôt que relatives. Sur la landing elles se
 * comportent exactement comme avant ; ailleurs elles y reviennent au lieu de
 * rester inertes.
 */
export const FEATURES_ANCHOR = "fonctionnalites";
export const FAQ_ANCHOR = "faq";
/** Bouton principal : on ne « démarre » plus un projet, on crée son compte atelier. */
export const WORKSHOP_SIGNUP_LABEL = "Créer mon compte atelier";
/** Le même bouton sur petit écran : l’essai de 14 jours, sans carte bancaire. */
export const WORKSHOP_SIGNUP_SHORT_LABEL = "Essai gratuit";
export const WORKSHOP_SIGNUP_HREF = "/auth?space=atelier&mode=inscription";

const NAV = [
  { href: `${LANDING_PATH}#${ANCHORS.howItWorks}`, label: "Comment ça marche" },
  { href: `${LANDING_PATH}#${FEATURES_ANCHOR}`, label: "Fonctionnalités" },
  { href: "/demonstration", label: "Démonstration" },
  { href: "/tarifs", label: "Tarifs" },
  { href: `${LANDING_PATH}#${FAQ_ANCHOR}`, label: "FAQ" },
] as const;

/**
 * Le nom, en serif, avec le filet bordeaux qui sert de signature à la marque.
 * Le laiton a été retiré de la palette (un seul accent) : le filet porte donc
 * l'accent unique, et reste le seul de l'entête pour rester un accent.
 */
function Wordmark({ tone = "ink" }: { tone?: "ink" | "paper" }) {
  return (
    <span className="inline-flex flex-col leading-none">
      <span
        className={`mr-title text-[1.35rem] sm:text-[1.5rem] ${
          tone === "paper" ? "text-mr-paper" : "text-mr-ink"
        }`}
      >
        {MARELIURE_BRAND}
      </span>
      <span aria-hidden="true" className="mt-1.5 h-px w-8 bg-mr-bordeaux" />
    </span>
  );
}

/**
 * Entête légèrement collante : elle suit la lecture pour que le bouton reste
 * atteignable, sans se transformer en barre translucide. Fond plein, un filet
 * en dessous, rien d'autre.
 *
 * Sur mobile, pas de menu hamburger : un panneau à ouvrir pour quelques
 * liens volerait la place de ce que la personne est venue faire. Mais le prix
 * est la première question avant de confier un livre, et sur téléphone
 * « Tarifs » n'était atteignable qu'au bas d'une page de onze mille pixels.
 * D'où, sous `lg`, une seconde rangée fine : Tarifs à gauche, l'accès au
 * compte à droite — le bouton garde la première rangée pour lui seul.
 */
const HEADER_LINK =
  "mr-tap mr-small shrink-0 text-mr-graphite underline-offset-[6px] transition-colors hover:text-mr-ink hover:underline";

/**
 * `workshop` : en-tête du parcours atelier (bouton « Créer mon espace atelier » au lieu de « Présenter mon
 * livre ») ; `cta={false}` le retire, pour la page même où l'on crée cet espace.
 */
export function LandingHeader({ workshop = false, cta = true }: { workshop?: boolean; cta?: boolean }) {
  // Toutes les pages Ma Reliure portent cet en-tête : il compte la vue (fréquentation du pilotage et
  // widget d'audience /api/stats.json). Les pages non publiques (connexion, espace atelier) sont
  // écartées au calcul par viewBrand. Une page ne doit pas appeler usePageViewTracking en plus.
  usePageViewTracking();
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-mr-rule/70 bg-mr-paper">
        <SkipLink label="Aller au contenu" />
        <div className="mx-auto flex max-w-[78rem] items-center justify-between gap-6 px-5 py-3 sm:px-8 lg:py-5">
          {/* Absolu pour la même raison que les ancres : depuis /tarifs, `#top`
            ne ramènerait pas à l'accueil, il ne ferait rien. */}
          <a
            href={`${LANDING_PATH}#top`}
            className="shrink-0"
            aria-label={`${MARELIURE_BRAND} — accueil`}
          >
            <Wordmark />
          </a>

          <nav aria-label="Navigation principale" className="hidden lg:block">
            <ul className="flex items-center gap-9">
              {NAV.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="mr-tap mr-small text-mr-graphite underline-offset-[6px] transition-colors hover:text-mr-ink hover:underline"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-4 sm:gap-5">
            {/* Hors du <nav> repliable : contrairement aux ancres de la
              landing, retrouver son espace doit rester possible même sur
              mobile — c'est le seul chemin vers /auth depuis le site public.
              `<a href>`, pas `<Link to>`, comme le reste de la navigation
              secondaire de ce fichier (NAV, SERVICE_LINKS) : landingHonesty.test.ts
              garde `/m/$publicToken` comme seule porte *typée* de la landing —
              une page d'accès au compte n'est pas une seconde Mission. */}
            {/* Masqué par son conteneur : `.mr-tap` impose `display` et l'emporterait sur `hidden`. */}
            <span className="hidden lg:inline">
              <a href="/auth" className={HEADER_LINK}>
                Se connecter
              </a>
            </span>
            {!cta ? null : (
              // Sur mobile, le libellé complet passait sur deux lignes et l’en-tête collant
              // montait à 129 px (16 % de l’écran) : un libellé court, sur une ligne (21/12/2026).
              <a
                href={WORKSHOP_SIGNUP_HREF}
                className={`${actionClass("primary", "compact")} whitespace-nowrap`}
              >
                <span className="sm:hidden">{WORKSHOP_SIGNUP_SHORT_LABEL}</span>
                <span className="hidden sm:inline">{WORKSHOP_SIGNUP_LABEL}</span>
              </a>
            )}
          </div>
        </div>
      </header>
      {/* Hors de l’en-tête collant : sur mobile, elle défile avec la page au lieu de garder
        un second bandeau à l’écran (21/12/2026). */}
      <nav
        aria-label="Navigation mobile"
        className="border-b border-mr-rule/70 bg-mr-paper lg:hidden"
      >
        <div className="mx-auto flex max-w-[78rem] items-center justify-between gap-6 px-5 py-1 sm:px-8">
          <a href="/demonstration" className={HEADER_LINK}>
            Démonstration
          </a>
          <a href="/tarifs" className={HEADER_LINK}>
            Tarifs
          </a>
          <a href="/auth" className={HEADER_LINK}>
            Se connecter
          </a>
        </div>
      </nav>
    </>
  );
}

/**
 * Le pied de page.
 *
 * Institutionnel plutôt que « designer » : quelqu'un qui envisage de confier
 * un livre auquel il tient y cherche des preuves d'existence, pas une
 * signature graphique. D'où quatre colonnes nommées, un texte à 15 px et non
 * à 12, et aucune ligne sous le seuil de contraste — l'ancien pied de page
 * tombait à 2,6:1, ce qui revenait à écrire les mentions légales à l'encre
 * sympathique.
 *
 * Les entrées non liées sont annoncées, pas cliquables. Un lien mort ou un
 * renvoi vers une page Métré Build en anglais coûterait plus cher que l'aveu.
 */
const SERVICE_LINKS = [
  { href: `${LANDING_PATH}#${ANCHORS.howItWorks}`, label: "Comment ça marche" },
  { href: `${LANDING_PATH}#${FEATURES_ANCHOR}`, label: "Fonctionnalités" },
  { href: "/demonstration", label: "Démonstration" },
  { href: "/tarifs", label: "Tarifs" },
  { href: "/facture-electronique", label: "Facture électronique" },
  { href: `${LANDING_PATH}#${FAQ_ANCHOR}`, label: "FAQ" },
  { href: WORKSHOP_SIGNUP_HREF, label: WORKSHOP_SIGNUP_LABEL },
] as const;

/**
 * Les pages légales, désormais toutes publiées — y compris les conditions
 * générales de vente (chantier GTM du 18 septembre 2026, §9) : certaines de
 * leurs clauses restent marquées LEGAL REVIEW REQUIRED tant qu'un juriste ne
 * les a pas validées, mais l'incohérence "seront publiées plus tard" a
 * disparu du site.
 */
const LEGAL_LINKS = [
  { href: "/mentions-legales", label: "Mentions légales" },
  { href: "/confidentialite", label: "Confidentialité" },
  { href: "/conditions", label: "Conditions d'utilisation" },
  { href: "/conditions-generales-de-vente", label: "Conditions générales de vente" },
  { href: `mailto:${MARELIURE_CONTACT_EMAIL}`, label: "Contact" },
] as const;

export function LandingFooter() {
  return (
    <footer className="bg-mr-paper-warm">
      {/* Le double filet ferme le livre comme il ouvre chaque chapitre. */}
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <span aria-hidden="true" className="mr-filet text-mr-ink" />
      </div>
      <div className="mx-auto max-w-[80rem] px-5 py-16 sm:px-8 sm:py-20">
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Wordmark />
            <p className="mr-small mt-6 max-w-[20rem] text-mr-graphite">
              Devis et factures, pour les relieurs et les ateliers de restauration.
            </p>
          </div>

          <nav aria-label="Le service">
            <p className="mr-eyebrow text-mr-graphite">Le service</p>
            <ul className="mr-small mt-5 space-y-3">
              {SERVICE_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="mr-tap text-mr-graphite underline-offset-4 hover:text-mr-ink hover:underline"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <p className="mr-eyebrow text-mr-graphite">Informations</p>
            <ul className="mr-small mt-5 space-y-3 text-mr-graphite">
              {LEGAL_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="mr-tap text-mr-graphite underline-offset-4 hover:text-mr-ink hover:underline"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p className="mr-small mt-14 border-t border-mr-rule pt-8 text-mr-graphite">
          {MARELIURE_BRAND} — le logiciel de devis et factures des relieurs et ateliers de
          restauration.
        </p>
      </div>
    </footer>
  );
}
