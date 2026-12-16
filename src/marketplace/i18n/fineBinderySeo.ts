import { EDITORIAL_FONT_PRELOAD } from "@/marketplace/pages/landing/content";
import { FINE_BINDERY_ORGANIZATION_ID, faqPageSchema, jsonLdScript } from "@/lib/structured-data";
import { fineBinderyHeadCopy } from "./fineBinderyHeadCopy";
import { fineBinderyAlternates, HTML_LOCALE, type FineBinderyLocale } from "./fineBinderyLocale";

const OG_LOCALE: Record<FineBinderyLocale, string> = { en: "en_GB", fr: "fr_FR", de: "de_DE", it: "it_IT", es: "es_ES" };

export function fineBinderyLocalizedHead(locale: FineBinderyLocale, options: { title: string; description: string; pathWithoutLocale?: string; type?: "website" | "profile"; image?: string | null; noindex?: boolean }) {
  const suffix = options.pathWithoutLocale ? `/${options.pathWithoutLocale}` : "";
  const canonical = `https://finebindery.com/${locale}${suffix}`;
  return {
    meta: [
      { title: options.title }, { name: "description", content: options.description }, { name: "robots", content: options.noindex ? "noindex, follow" : "index, follow" },
      { property: "og:type", content: options.type ?? "website" }, { property: "og:site_name", content: "Fine Bindery" },
      { property: "og:title", content: options.title }, { property: "og:description", content: options.description },
      { property: "og:url", content: canonical }, { property: "og:locale", content: OG_LOCALE[locale] },
      // Pas d og:locale:alternate : le HeadContent de TanStack déduplique les meta par property, seule
      // la dernière langue sortait (es_ES, constaté le 8 décembre 2026) ; les hreflang portent les langues.
      { name: "twitter:title", content: options.title }, { name: "twitter:description", content: options.description },
      ...(options.image ? [{ property: "og:image", content: options.image }] : []),
    ],
    links: [
      { rel: "canonical", href: canonical },
      ...fineBinderyAlternates(options.pathWithoutLocale).map((item) => ({ rel: "alternate", hrefLang: item.locale, href: item.href })),
      // Même police éditoriale que Ma Reliure : sans préchargement, le titre principal attendait la
      // Fraunces ~3,9 s (Lighthouse mobile, finebindery.com/fr, 12 octobre 2026).
      EDITORIAL_FONT_PRELOAD,
    ],
  };
}

/** L'accueil affiche ses questions fréquentes : le balisage reprend le même tableau, dans la langue de la page. */
export function fineBinderyHomeHead(locale: FineBinderyLocale) {
  const copy = fineBinderyHeadCopy(locale);
  return {
    ...fineBinderyLocalizedHead(locale, { title: copy.seo.homeTitle, description: copy.seo.homeDescription }),
    scripts: [jsonLdScript(fineBinderySoftwareSchema(locale)), jsonLdScript(faqPageSchema(copy.faq))],
  };
}

/**
 * Le logiciel et son seul tarif, affiché sur chaque accueil : 19,90 € HT par mois, en euros quelle que
 * soit la langue (décision du 6 décembre 2026). Même offre que `mareliureSoftwareSchema`.
 */
export function fineBinderySoftwareSchema(locale: FineBinderyLocale) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": "https://finebindery.com/#software",
    name: "Fine Bindery",
    url: `https://finebindery.com/${locale}`,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    inLanguage: HTML_LOCALE[locale],
    description: fineBinderyHeadCopy(locale).seo.homeDescription,
    publisher: { "@id": FINE_BINDERY_ORGANIZATION_ID },
    offers: {
      "@type": "Offer",
      url: `https://finebindery.com/${locale}#pricing`,
      price: "19.90",
      priceCurrency: "EUR",
      priceSpecification: { "@type": "UnitPriceSpecification", price: "19.90", priceCurrency: "EUR", valueAddedTaxIncluded: false, billingDuration: "P1M" },
    },
  };
}

/**
 * Fil d'Ariane localisé : l'accueil de la langue, puis l'annuaire.
 * Tant qu'aucun atelier n'est publié, l'annuaire n'est qu'une page d'attente
 * d'une centaine de mots, dans cinq langues : `noindex` pour ne pas présenter
 * aux moteurs cinq pages vides. Elle redevient indexable dès le premier atelier.
 */
export function fineBinderyDirectoryHead(locale: FineBinderyLocale, options: { empty?: boolean } = {}) {
  const copy = fineBinderyHeadCopy(locale);
  const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "Fine Bindery", item: `https://finebindery.com/${locale}` },
    { "@type": "ListItem", position: 2, name: copy.workshops, item: `https://finebindery.com/${locale}/professionals` },
  ] };
  return { ...fineBinderyLocalizedHead(locale, { title: copy.seo.directoryTitle, description: copy.seo.directoryDescription, pathWithoutLocale: "professionals", noindex: options.empty }), scripts: [jsonLdScript(breadcrumb)] };
}

export function fineBinderyDocumentLanguage(locale: FineBinderyLocale): string { return HTML_LOCALE[locale]; }
