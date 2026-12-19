import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Les pages Ma Reliure (accueil, tarifs, démonstration, métiers, pages légales…) n'envoyaient aucune
// vue depuis la refonte du 22/11 : la fréquentation et le widget /api/stats.json affichaient 0 visiteur.
// La mesure vit désormais dans l'en-tête commun ; une page qui le porte ne doit pas la doubler.
const ROOT = resolve(process.cwd(), "src");
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const full = join(dir, name);
  return statSync(full).isDirectory() ? files(full) : full.endsWith(".tsx") && !full.includes(".test.") ? [full] : [];
});
const source = (file: string) => readFileSync(file, "utf8");

describe("mesure des visites des pages Ma Reliure", () => {
  it("l'en-tête commun envoie la vue", () => {
    const chrome = source(join(ROOT, "marketplace/pages/landing/LandingChrome.tsx"));
    const header = chrome.slice(chrome.indexOf("export function LandingHeader"));
    expect(header.slice(0, header.indexOf("return ("))).toContain("usePageViewTracking();");
  });

  it("aucune page qui porte l'en-tête ne compte la vue une seconde fois", () => {
    const doubled = files(ROOT)
      .filter((file) => !file.endsWith("LandingChrome.tsx"))
      .filter((file) => source(file).includes("<LandingHeader") && source(file).includes("usePageViewTracking("))
      .map((file) => file.slice(ROOT.length + 1).replace(/\\/g, "/"));
    expect(doubled).toEqual([]);
  });

  it("l'accueil, les tarifs et la démonstration portent bien cet en-tête", () => {
    for (const page of ["ReliureLanding.tsx", "TarifsPage.tsx", "DemonstrationPage.tsx"]) {
      expect(source(join(ROOT, "marketplace/pages", page))).toContain("<LandingHeader");
    }
  });
});
