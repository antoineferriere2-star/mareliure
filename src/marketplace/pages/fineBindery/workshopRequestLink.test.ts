import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Rendu hors routeur : la mesure des visites de l'en-tête (qui lit la route courante) n'a rien à mesurer ici.
vi.mock("@/build/pages/public/usePageViewTracking", () => ({ usePageViewTracking: () => undefined }));

import { FineBinderyWorkshopPage } from "./PublicWorkshopPages";

const profile = {
  slug: "atelier-du-quai", workshopName: "Atelier du Quai", professionalName: "Claire Morel", city: "Lyon", postalCode: null, countryCode: "FR",
  professionalEmail: null, professionalPhone: null, websiteUrl: null, instagramUrl: null, bio: "Relieuse d'art.", training: null, philosophy: null,
  languages: [], skills: [], techniqueKeys: [], materialKeys: [], logoUrl: null, workshopPhotoUrl: null, portfolio: [],
  request: { source: "finebindery_profile", referralSlug: "atelier-du-quai" },
};

describe("lien « Parler de mon projet » de la vitrine Ma Reliure", () => {
  it("est clair sur le bandeau sombre, et garde sa couleur de lien ailleurs", () => {
    const html = renderToStaticMarkup(createElement(FineBinderyWorkshopPage, { profile: profile as never, locale: "fr", brand: "mareliure" }));
    const links = html.match(/<a [^>]*href="\/a\/atelier-du-quai"[^>]*>/g) ?? [];
    expect(links).toHaveLength(2);
    expect(links[0]).toContain("mr-link");
    expect(links[1]).toContain("text-mr-paper");
    expect(links[1]).not.toContain("mr-link");
  });
});
