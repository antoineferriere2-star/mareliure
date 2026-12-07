/**
 * La marque et la langue d'un e-mail adressé à un atelier, côté serveur.
 *
 * La langue de l'espace atelier se choisit dans le navigateur (Fine Bindery) ;
 * le serveur ne la connaît pas. Il connaît le pays de l'atelier
 * (`marketplace_binders.country_code`) : un atelier établi en Allemagne lit
 * l'allemand, en Italie l'italien, en Espagne l'espagnol, dans un pays
 * francophone le français, ailleurs l'anglais.
 *
 * Ma Reliure ne bouge pas : un atelier français sans marque précisée reste sur
 * Ma Reliure, en français. Un atelier hors des pays francophones est un atelier
 * Fine Bindery (Ma Reliure ne vend qu'en France).
 */
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { ENGINE_LOCALE, type FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";

const LANGUAGE_BY_COUNTRY: Record<string, FineBinderyLocale> = {
  FR: "fr", BE: "fr", LU: "fr", MC: "fr",
  DE: "de", AT: "de", CH: "de", LI: "de",
  IT: "it", SM: "it", VA: "it",
  ES: "es", AD: "es",
};

/** Langue d'un atelier d'après son pays ; un pays inconnu ou absent compte comme la France. */
export function workshopLanguage(countryCode: string | null | undefined): FineBinderyLocale {
  if (!countryCode) return "fr";
  return LANGUAGE_BY_COUNTRY[countryCode.trim().toUpperCase()] ?? "en";
}

export type WorkshopAudience = {
  brand: MarketplaceBrand;
  /** Langue du texte : toujours "fr" sur Ma Reliure. */
  language: FineBinderyLocale;
  /** Langue passée aux gabarits d'e-mail (`fr-FR`, `de-DE`…). */
  emailLocale: (typeof ENGINE_LOCALE)[FineBinderyLocale];
};

export function workshopAudience(countryCode: string | null | undefined, brand?: MarketplaceBrand): WorkshopAudience {
  const spoken = workshopLanguage(countryCode);
  const resolved: MarketplaceBrand = brand ?? (spoken === "fr" ? "MA_RELIURE" : "FINE_BINDERY");
  const language: FineBinderyLocale = resolved === "FINE_BINDERY" ? spoken : "fr";
  return { brand: resolved, language, emailLocale: ENGINE_LOCALE[language] };
}
