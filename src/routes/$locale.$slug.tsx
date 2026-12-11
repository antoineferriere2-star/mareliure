import { createFileRoute, notFound } from "@tanstack/react-router";
import { FineBinderyWorkshopNotFound, FineBinderyWorkshopPage } from "@/marketplace/pages/fineBindery/PublicWorkshopPages";
import { getPublicFineBinderyProfile } from "@/marketplace/services/fineBinderyProfile.data.functions";
import { fineBinderyHeadCopy } from "@/marketplace/i18n/fineBinderyHeadCopy";
import { fineBinderyLocalizedHead } from "@/marketplace/i18n/fineBinderySeo";
import { isFineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";
import { DISCIPLINES } from "@/marketplace/pages/fineBindery/disciplines";
import { jsonLdScript } from "@/lib/structured-data";

export const Route = createFileRoute("/$locale/$slug")({
  beforeLoad: ({ params }) => { if (!isFineBinderyLocale(params.locale) || ["professionals", "project", ...DISCIPLINES.map((d) => d.slug as string)].includes(params.slug)) throw notFound(); },
  // Vitrine absente : vraie 404 (elle répondait 200 + noindex, une « soft 404 » pour Google).
  loader: async ({ params }) => {
    if (params.slug.length < 3 || params.slug.length > 64) throw notFound();
    const profile = await getPublicFineBinderyProfile({ data: { slug: params.slug } });
    if (!profile) throw notFound();
    return profile;
  },
  head: ({ loaderData, params }) => {
    if (!isFineBinderyLocale(params.locale)) return {};
    if (!loaderData) return { meta: [{ title: `${fineBinderyHeadCopy(params.locale).profileNotFound} — Fine Bindery` }, { name: "robots", content: "noindex, nofollow" }] };
    const copy = fineBinderyHeadCopy(params.locale);
    return { ...fineBinderyLocalizedHead(params.locale, { title: copy.seo.profileTitle(loaderData.workshopName), description: copy.seo.profileDescription(loaderData.workshopName, loaderData.city), pathWithoutLocale: params.slug, type: "profile", image: loaderData.workshopPhotoUrl ?? loaderData.logoUrl }), scripts: [jsonLdScript({ "@context": "https://schema.org", "@type": "ProfessionalService", name: loaderData.workshopName, url: `https://finebindery.com/${params.locale}/${params.slug}`, description: loaderData.bio, founder: loaderData.professionalName, address: { "@type": "PostalAddress", addressLocality: loaderData.city, postalCode: loaderData.postalCode ?? undefined, addressCountry: loaderData.countryCode }, knowsLanguage: loaderData.languages, sameAs: [loaderData.websiteUrl, loaderData.instagramUrl].filter(Boolean) })] };
  },
  component: LocalizedWorkshop,
  notFoundComponent: LocalizedWorkshopNotFound,
});

function LocalizedWorkshopNotFound() {
  const { locale } = Route.useParams();
  return isFineBinderyLocale(locale) ? <FineBinderyWorkshopNotFound locale={locale} /> : null;
}

function LocalizedWorkshop() {
  const { locale } = Route.useParams(); const profile = Route.useLoaderData();
  if (!isFineBinderyLocale(locale)) return null;
  return profile ? <FineBinderyWorkshopPage profile={profile} locale={locale} /> : <FineBinderyWorkshopNotFound locale={locale} />;
}
