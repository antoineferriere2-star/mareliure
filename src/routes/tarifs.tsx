import { createFileRoute } from "@tanstack/react-router";
import { TarifsPage } from "@/marketplace/pages/TarifsPage";
import { MARELIURE_CANONICAL_HOME } from "@/marketplace/config";
import { EDITORIAL_FONT_PRELOAD } from "@/marketplace/pages/landing/content";
import { breadcrumbSchema, faqPageSchema, jsonLdScript, mareliureSoftwareSchema, MARELIURE_SITE_URL } from "@/lib/structured-data";
import { RELIEUR_PRICING_FAQ } from "@/marketplace/pages/landing/relieurContent";

/**
 * `/tarifs` — le prix de l'abonnement Ma Reliure (pivot du 22 novembre 2026).
 *
 * Le seul montant publié est celui de l'abonnement, affiché sur la page : il est
 * déclaré aux moteurs par `mareliureSoftwareSchema`, jamais un prix de reliure.
 */
const TITLE = "Tarifs du logiciel de devis et factures pour relieurs — Ma Reliure";
const DESCRIPTION =
  "Ma Reliure, le logiciel de devis et factures des relieurs et ateliers de restauration : un seul abonnement à 19,90 € HT par mois, essai gratuit de 14 jours sans carte bancaire, sans engagement.";

export const Route = createFileRoute("/tarifs")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Ma Reliure" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${MARELIURE_CANONICAL_HOME}tarifs` },
      { property: "og:locale", content: "fr_FR" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "canonical", href: `${MARELIURE_CANONICAL_HOME}tarifs` },
      EDITORIAL_FONT_PRELOAD,
    ],
    scripts: [
      jsonLdScript(breadcrumbSchema([{ name: "Tarifs", path: "/tarifs" }], MARELIURE_SITE_URL, "Accueil")),
      jsonLdScript(mareliureSoftwareSchema),
      jsonLdScript(faqPageSchema(RELIEUR_PRICING_FAQ)),
    ],
  }),
  component: TarifsPage,
});
