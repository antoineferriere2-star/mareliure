import { createFileRoute, notFound } from "@tanstack/react-router";
import { maReliureWorkshopHead } from "@/marketplace/binders/maReliureWorkshopHead";
import { getPublicFineBinderyProfile } from "@/marketplace/services/fineBinderyProfile.data.functions";
import { FineBinderyWorkshopPage } from "@/marketplace/pages/fineBindery/PublicWorkshopPages";
export const Route = createFileRoute("/ateliers/$slug")({
  // Vitrine absente : vraie 404 (elle répondait 200 + noindex, une « soft 404 » pour Google).
  loader: async ({ params }) => {
    if (params.slug.length < 3 || params.slug.length > 64) throw notFound();
    const profile = await getPublicFineBinderyProfile({ data: { slug: params.slug } });
    if (!profile) throw notFound();
    return profile;
  },
  head: ({ loaderData }) =>
    loaderData
      ? maReliureWorkshopHead(loaderData)
      : { meta: [{ title: "Vitrine indisponible — Ma Reliure" }, { name: "robots", content: "noindex, nofollow" }] },
  component: Workshop,
  notFoundComponent: WorkshopNotFound,
});
function WorkshopNotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1>Cette vitrine est indisponible.</h1>
      <a href="/">Ma Reliure</a>
    </main>
  );
}
function Workshop() {
  const profile = Route.useLoaderData();
  return profile ? (
    <FineBinderyWorkshopPage profile={profile} locale="fr" brand="mareliure" />
  ) : (
    <main className="mx-auto max-w-xl px-5 py-16">
      <h1>Cette vitrine est indisponible.</h1>
      <a href="/">Ma Reliure</a>
    </main>
  );
}
