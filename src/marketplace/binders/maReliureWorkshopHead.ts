/** Ce que les moteurs lisent d'une page atelier sur mareliure.fr. */
import { jsonLdScript, MARELIURE_SITE_URL } from "@/lib/structured-data";

const DESCRIPTION_MAX = 155;

export type WorkshopHeadInput = {
  slug: string;
  workshopName: string;
  professionalName: string;
  city: string;
  postalCode: string | null;
  countryCode: string | null;
  bio: string;
  websiteUrl: string | null;
  instagramUrl: string | null;
  workshopPhotoUrl: string | null;
  logoUrl: string | null;
};

/** La présentation écrite par l'atelier, coupée entre deux mots. */
export function workshopDescription(bio: string): string {
  const text = bio.replace(/\s+/g, " ").trim();
  if (text.length <= DESCRIPTION_MAX) return text;
  const cut = text.slice(0, DESCRIPTION_MAX);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

export function maReliureWorkshopHead(profile: WorkshopHeadInput) {
  const url = `${MARELIURE_SITE_URL}/ateliers/${profile.slug}`;
  const title = `${profile.workshopName}, atelier de reliure à ${profile.city} — Ma Reliure`;
  const description = workshopDescription(profile.bio);
  const image = profile.workshopPhotoUrl ?? profile.logoUrl;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "profile" },
      { property: "og:site_name", content: "Ma Reliure" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:locale", content: "fr_FR" },
      ...(image ? [{ property: "og:image", content: image }] : []),
    ],
    // La même vitrine est servie sur les deux domaines : l'adresse de référence est celle-ci.
    links: [{ rel: "canonical", href: url }],
    scripts: [
      jsonLdScript({
        "@context": "https://schema.org",
        "@type": "ProfessionalService",
        name: profile.workshopName,
        url,
        description: profile.bio,
        founder: profile.professionalName,
        address: {
          "@type": "PostalAddress",
          addressLocality: profile.city,
          postalCode: profile.postalCode ?? undefined,
          addressCountry: profile.countryCode ?? undefined,
        },
        sameAs: [profile.websiteUrl, profile.instagramUrl].filter(Boolean),
      }),
    ],
  };
}
