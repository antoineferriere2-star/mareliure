import { describe, expect, it } from "vitest";
import { maReliureWorkshopHead, workshopDescription } from "./maReliureWorkshopHead";

const profile = {
  slug: "atelier-martin",
  workshopName: "Atelier Martin",
  professionalName: "Camille Martin",
  city: "Tours",
  postalCode: "37000",
  countryCode: "FR",
  bio: "Reliure et restauration de livres anciens, dans un atelier ouvert sur rendez-vous.",
  websiteUrl: null,
  instagramUrl: null,
  workshopPhotoUrl: null,
  logoUrl: null,
};

describe("page atelier sur Ma Reliure", () => {
  it("annonce le nom, la ville et l'adresse de référence", () => {
    const head = maReliureWorkshopHead(profile);
    expect(head.meta[0]).toEqual({ title: "Atelier Martin, atelier de reliure à Tours — Ma Reliure" });
    expect(head.links).toEqual([{ rel: "canonical", href: "https://mareliure.fr/ateliers/atelier-martin" }]);
    expect(JSON.parse(head.scripts[0].children)).toMatchObject({ "@type": "ProfessionalService", name: "Atelier Martin" });
  });

  it("n'annonce une image que s'il y en a une", () => {
    const images = (input: Parameters<typeof maReliureWorkshopHead>[0]) =>
      maReliureWorkshopHead(input).meta.filter((tag) => "property" in tag && tag.property === "og:image");
    expect(images(profile)).toHaveLength(0);
    expect(images({ ...profile, logoUrl: "https://example.invalid/logo.jpg" })).toHaveLength(1);
  });

  it("coupe une longue présentation entre deux mots", () => {
    const description = workshopDescription("Reliure d'art et restauration. ".repeat(20));
    expect(description.length).toBeLessThanOrEqual(156);
    expect(description.endsWith("…")).toBe(true);
    expect(description).not.toMatch(/\s…$/);
  });

  it("garde une présentation courte telle quelle", () => {
    expect(workshopDescription("  Reliure\nà la main.  ")).toBe("Reliure à la main.");
  });
});
