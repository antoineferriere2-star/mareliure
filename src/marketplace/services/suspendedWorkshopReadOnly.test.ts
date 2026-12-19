import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Décision du 07/12/2026 : un atelier suspendu ou refusé garde ses outils privés en lecture seule.
 * Toute nouvelle fonction d'écriture de ces modules doit passer par `runWrite`. Exceptions décidées
 * par Antoine : facturer un travail déjà réalisé (devis → facture, brouillon, émission) et les avoirs,
 * puis, depuis le 19/12/2026, déclarer les règlements reçus sur ces factures.
 */
const ALLOWED_WHEN_SUSPENDED = new Set([
  "convertMyQuoteToInvoice", "updateMyInvoiceDraft", "issueMyInvoice",
  "createMyFullCreditNote", "createMyPartialCreditNote",
]);
const MODULES = ["binderQuotes", "binderWorks", "binderPricingCatalog", "binderReferenceCatalog"];

function postFunctions(module: string) {
  const source = readFileSync(resolve(process.cwd(), `src/marketplace/services/${module}.data.functions.ts`), "utf8");
  return source.split("\nexport const ").slice(1)
    .filter((block) => block.includes('method: "POST"'))
    .map((block) => ({ name: block.split(" ")[0], writes: block.includes("runWrite(") }));
}

describe("atelier suspendu : outils privés en lecture seule", () => {
  it.each(MODULES)("%s : chaque écriture refuse un atelier suspendu", (module) => {
    const open = postFunctions(module).filter((fn) => !fn.writes && !ALLOWED_WHEN_SUSPENDED.has(fn.name)).map((fn) => fn.name);
    expect(open).toEqual([]);
  });
  it("l'accord client sur un devis propre est une modification", () => {
    const source = readFileSync(resolve(process.cwd(), "src/marketplace/services/externalSettlement.data.functions.ts"), "utf8");
    for (const name of ["acceptOwnQuote", "completeAgreementIdentity"]) {
      const block = source.split(`export const ${name} =`)[1].split("\nexport const ")[0];
      expect(block).toContain("scopeWrite(context.userId)");
    }
  });
  it("déclarer un règlement reçu reste possible pour un atelier suspendu (décision du 19/12/2026)", () => {
    const source = readFileSync(resolve(process.cwd(), "src/marketplace/services/externalSettlement.data.functions.ts"), "utf8");
    const block = source.split("export const recordExternalSettlement =")[1].split("\nexport const ")[0];
    expect(block).toContain("await scope(context.userId)");
    expect(block).not.toContain("scopeWrite(");
  });
});
