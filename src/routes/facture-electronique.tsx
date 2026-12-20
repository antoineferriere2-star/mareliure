import { createFileRoute } from "@tanstack/react-router";
import { FactureElectroniquePage } from "@/marketplace/pages/FactureElectroniquePage";
import { MARELIURE_CANONICAL_HOME } from "@/marketplace/config";
import { EDITORIAL_FONT_PRELOAD } from "@/marketplace/pages/landing/content";
import { breadcrumbSchema, faqPageSchema, jsonLdScript, MARELIURE_SITE_URL } from "@/lib/structured-data";
import { FACTURE_ELECTRONIQUE_FAQ } from "@/marketplace/pages/landing/factureElectroniqueContent";

/**
 * `/facture-electronique` — le calendrier de la réforme vu depuis un atelier de
 * reliure, et ce que Ma Reliure fait déjà (20 décembre 2026).
 */
const TITLE = "Facture électronique : ce qui change pour un relieur — Ma Reliure";
const DESCRIPTION =
  "Réception depuis le 1er septembre 2026, émission par une plateforme agréée à partir du 1er septembre 2027 pour les petites entreprises et les micro-entrepreneurs : ce qui change pour un atelier de reliure, selon ses clients.";

export const Route = createFileRoute("/facture-electronique")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "article" },
      { property: "og:site_name", content: "Ma Reliure" },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${MARELIURE_CANONICAL_HOME}facture-electronique` },
      { property: "og:locale", content: "fr_FR" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    links: [
      { rel: "canonical", href: `${MARELIURE_CANONICAL_HOME}facture-electronique` },
      EDITORIAL_FONT_PRELOAD,
    ],
    scripts: [
      jsonLdScript(breadcrumbSchema([{ name: "Facture électronique", path: "/facture-electronique" }], MARELIURE_SITE_URL, "Accueil")),
      jsonLdScript(faqPageSchema(FACTURE_ELECTRONIQUE_FAQ)),
    ],
  }),
  component: FactureElectroniquePage,
});
