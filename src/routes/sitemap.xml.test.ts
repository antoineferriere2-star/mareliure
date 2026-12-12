import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// La résolution HTTP réelle (fetch /sitemap.xml) dépend de la façon dont
// Nitro propage process.env aux routes server.handlers en dev — repli
// documenté sur un test direct de la logique pure plutôt qu'un aller-retour
// HTTP local fragile.
const brand = vi.hoisted(() => ({ isMaReliure: true }));
vi.mock("@/brand", () => ({
  get isMaReliure() {
    return brand.isMaReliure;
  },
}));

const { sitemapFor, withWorkshopEntries } = await import("./sitemap[.]xml");

beforeEach(() => {
  brand.isMaReliure = true;
  vi.unstubAllEnvs();
});
afterEach(() => vi.unstubAllEnvs());

describe("sitemapFor", () => {
  it("sert les URL de metre-pro.com sur le déploiement Métré, quel que soit le Host", () => {
    brand.isMaReliure = false;
    const { baseUrl, entries } = sitemapFor("finebindery.com");
    expect(baseUrl).toBe("https://metre-pro.com");
    expect(entries.some((e) => e.path === "/pricing")).toBe(true);
  });

  it("sert les pages de Ma Reliure sur mareliure.fr", () => {
    const { baseUrl, entries } = sitemapFor("mareliure.fr");
    expect(baseUrl).toBe("https://mareliure.fr");
    expect(entries.map((e) => e.path)).toEqual([
      "/",
      "/tarifs",
      "/demonstration",
      "/candidature-atelier",
      "/mentions-legales",
      "/confidentialite",
      "/conditions",
      "/conditions-generales-de-vente",
    ]);
  });

  it("sert les pages de Fine Bindery sur finebindery.com, jamais les pages de Ma Reliure", () => {
    const { baseUrl, entries } = sitemapFor("www.finebindery.com");
    expect(baseUrl).toBe("https://finebindery.com");
    expect(entries.map((e) => e.path)).toEqual([
      "/en", "/en/fine-binding", "/en/book-restoration", "/en/collector-rebinding", "/en/bespoke-commissions",
      "/fr", "/fr/fine-binding", "/fr/book-restoration", "/fr/collector-rebinding", "/fr/bespoke-commissions",
      "/de", "/de/fine-binding", "/de/book-restoration", "/de/collector-rebinding", "/de/bespoke-commissions",
      "/it", "/it/fine-binding", "/it/book-restoration", "/it/collector-rebinding", "/it/bespoke-commissions",
      "/es", "/es/fine-binding", "/es/book-restoration", "/es/collector-rebinding", "/es/bespoke-commissions",
      "/legal-notice",
      "/privacy-policy",
      "/terms-of-use",
      "/terms-of-sale",
    ]);
  });

  it("retombe sur Ma Reliure pour un Host marketplace inconnu (localhost, prévisualisation)", () => {
    expect(sitemapFor("localhost:8080").baseUrl).toBe("https://mareliure.fr");
  });

  it("respecte MARKETPLACE_BRAND_OVERRIDE, comme le reste de la résolution de marque", () => {
    vi.stubEnv("MARKETPLACE_BRAND_OVERRIDE", "FINE_BINDERY");
    expect(sitemapFor("localhost:8080").baseUrl).toBe("https://finebindery.com");
  });
});

describe("les pages atelier au plan du site", () => {
  const profiles = [{ slug: "atelier-martin" }];

  it("figurent sur mareliure.fr à leur adresse /ateliers", () => {
    const { baseUrl, entries } = sitemapFor("mareliure.fr");
    const paths = withWorkshopEntries(baseUrl, entries, profiles).map((e) => e.path);
    expect(paths).toContain("/ateliers/atelier-martin");
    expect(paths).toHaveLength(entries.length + 1);
  });

  it("figurent sur finebindery.com dans les cinq langues", () => {
    const { baseUrl, entries } = sitemapFor("finebindery.com");
    const paths = withWorkshopEntries(baseUrl, entries, profiles).map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["/en/atelier-martin", "/fr/atelier-martin", "/es/atelier-martin"]));
    expect(paths).not.toContain("/ateliers/atelier-martin");
  });
});

describe("la date des plans du site", () => {
  it("n'est jamais l'époque Unix (horloge d'un Worker figée hors requête)", async () => {
    const { LAST_MODIFIED } = await import("./sitemap[.]xml");
    expect(LAST_MODIFIED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(LAST_MODIFIED > "2026-01-01").toBe(true);
  });
});

describe("la date de construction", () => {
  it("est injectée par Vite et reconnue par le contrôle de format du plan du site", () => {
    const source = readFileSync(join(process.cwd(), "src/routes/sitemap[.]xml.ts"), "utf8");
    expect(source).toContain(String.raw`/^\d{4}-\d{2}-\d{2}$/.test(BUILD_DATE)`);
    expect(readFileSync(join(process.cwd(), "vite.config.ts"), "utf8")).toContain('"import.meta.env.VITE_BUILD_DATE"');
  });
});
