import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { hasWorkshopText, workshopText } from "./workshopText";
import { WORKSHOP_TEXT_ENTRIES } from "./workshopText/entries";

const ROOT = resolve(process.cwd(), "src/marketplace");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/** Every string literal written inside the first argument of a `t(…)` call. */
function translatedLiterals(source: string): string[] {
  const found: string[] = [];
  const call = /(?<![\w.$])w?t\(/g;
  let match: RegExpExecArray | null;
  while ((match = call.exec(source))) {
    let depth = 0;
    for (let i = match.index + match[0].length; i < source.length; i++) {
      const c = source[i];
      if (c === '"') {
        let j = i + 1;
        let text = "";
        while (source[j] !== '"') {
          if (source[j] === "\\") { text += source[j + 1]; j += 2; } else text += source[j++];
        }
        found.push(text);
        i = j;
      } else if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}") { if (depth === 0) break; depth--; }
      else if (c === "," && depth === 0) break;
      else if (c === "`") throw new Error(`t(\`…\`) n'est pas traduisible : ${source.slice(match.index, match.index + 80)}`);
    }
  }
  return found;
}

const FILES = sources(ROOT).filter((file) => !file.endsWith("workshopText.ts") && /useWorkshopText|\bwt\(/.test(readFileSync(file, "utf8")));

describe("textes de l'espace atelier", () => {
  it("chaque t(\"…\") a ses quatre traductions", () => {
    const missing = FILES.flatMap((file) =>
      translatedLiterals(readFileSync(file, "utf8")).filter((text) => !hasWorkshopText(text)).map((text) => `${file.slice(ROOT.length)} : ${text}`),
    );
    expect(missing).toEqual([]);
  });

  it("aucune clé en double, aucune traduction vide, mêmes variables partout", () => {
    const keys = WORKSHOP_TEXT_ENTRIES.map((entry) => entry[0]);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
    for (const entry of WORKSHOP_TEXT_ENTRIES) {
      const vars = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
      for (const text of entry) {
        expect(text.trim(), entry[0]).not.toBe("");
        expect(vars(text), `${entry[0]} → ${text}`).toBe(vars(entry[0]));
      }
    }
  });

  it("aucune traduction étrangère ne garde « Ma Reliure »", () => {
    for (const entry of WORKSHOP_TEXT_ENTRIES) for (const text of entry.slice(1)) expect(text, entry[0]).not.toMatch(/Ma Reliure/);
  });

  it("Ma Reliure garde son texte d'origine ; Fine Bindery traduit et renomme", () => {
    expect(workshopText("fr", false, "Revenir au tarif Ma Reliure")).toBe("Revenir au tarif Ma Reliure");
    expect(workshopText("fr", true, "Revenir au tarif Ma Reliure")).toBe("Revenir au tarif Fine Bindery");
    expect(workshopText("de", true, "Mon tarif")).toBe("Mein Preis");
    expect(workshopText("es", true, "Prestations sélectionnées ({n})", { n: 3 })).toBe("Servicios seleccionados (3)");
    expect(workshopText("it", true, "Texte inconnu")).toBe("Texte inconnu");
  });
});

describe("listes affichées au travers de t(…)", () => {
  it("les unités de prestation", async () => {
    const { REFERENCE_UNITS } = await import("@/marketplace/reference/units");
    expect(REFERENCE_UNITS.map((unit) => unit.label).filter((label) => !hasWorkshopText(label))).toEqual([]);
  });

  it("le libellé du prix de l’abonnement", async () => {
    const { SUBSCRIPTION_LABEL } = await import("@/marketplace/offer/workshopOffer");
    expect(hasWorkshopText(SUBSCRIPTION_LABEL)).toBe(true);
  });
});
