import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";

const brand = vi.hoisted(() => ({ isMaReliure: true }));
vi.mock("@/brand", () => ({
  get isMaReliure() {
    return brand.isMaReliure;
  },
}));

const { faviconPathFor } = await import("./favicon[.]ico");

beforeEach(() => {
  brand.isMaReliure = true;
  vi.unstubAllEnvs();
});
afterEach(() => vi.unstubAllEnvs());

describe("/favicon.ico par domaine", () => {
  it("donne l'icône de Ma Reliure sur mareliure.fr", () => {
    expect(faviconPathFor("www.mareliure.fr")).toBe("/icons/mareliure/favicon.ico");
  });

  it("donne l'icône de Fine Bindery sur finebindery.com — jamais celle de Ma Reliure", () => {
    expect(faviconPathFor("finebindery.com")).toBe("/icons/finebindery/favicon.ico");
  });

  it("garde l'icône d'origine sur le déploiement Métré", () => {
    brand.isMaReliure = false;
    expect(faviconPathFor("metre-pro.com")).toBe("/icons/metre/favicon.ico");
  });

  it("respecte MARKETPLACE_BRAND_OVERRIDE", () => {
    vi.stubEnv("MARKETPLACE_BRAND_OVERRIDE", "FINE_BINDERY");
    expect(faviconPathFor("localhost:8080")).toBe("/icons/finebindery/favicon.ico");
  });

  it("pointe vers des fichiers qui existent, et aucun favicon.ico n'est servi avant le Worker", () => {
    for (const host of ["mareliure.fr", "finebindery.com"]) expect(existsSync(`public${faviconPathFor(host)}`)).toBe(true);
    brand.isMaReliure = false;
    expect(existsSync(`public${faviconPathFor(null)}`)).toBe(true);
    expect(existsSync("public/favicon.ico")).toBe(false);
  });
});
