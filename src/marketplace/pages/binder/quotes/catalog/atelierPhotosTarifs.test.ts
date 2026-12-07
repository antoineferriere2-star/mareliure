import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { inlinePriceDecision, inlinePriceDraft, statusAfterPriceSync } from "./InlinePriceInput";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("tarif saisi directement dans la grille", () => {
  it("enregistre un nouveau montant, au centime, virgule ou point", () => {
    expect(inlinePriceDecision("85", 7000)).toEqual({ kind: "save", cents: 8500 });
    expect(inlinePriceDecision("85,50", 7000)).toEqual({ kind: "save", cents: 8550 });
    expect(inlinePriceDecision(" 1 200.5 € ", null)).toEqual({ kind: "save", cents: 120050 });
  });
  it("ne fait rien si le prix ne change pas ou si une prestation sur étude reste vide", () => {
    expect(inlinePriceDecision("70", 7000)).toEqual({ kind: "unchanged" });
    expect(inlinePriceDecision("", null)).toEqual({ kind: "unchanged" });
  });
  it("refuse une saisie illisible ou un prix effacé", () => {
    expect(inlinePriceDecision("abc", 7000)).toEqual({ kind: "invalid" });
    expect(inlinePriceDecision("-5", 7000)).toEqual({ kind: "invalid" });
    expect(inlinePriceDecision("", 7000)).toEqual({ kind: "invalid" });
  });
  it("affiche le prix enregistré au format de saisie", () => {
    expect(inlinePriceDraft(8550)).toBe("85,50");
    expect(inlinePriceDraft(7000)).toBe("70");
    expect(inlinePriceDraft(null)).toBe("");
  });
  it("un prix rétabli ailleurs efface l'erreur affichée, pas la confirmation d'envoi", () => {
    expect(statusAfterPriceSync("invalid")).toBe("idle");
    expect(statusAfterPriceSync("failed")).toBe("idle");
    expect(statusAfterPriceSync("saved")).toBe("saved");
    expect(statusAfterPriceSync("saving")).toBe("saving");
    expect(statusAfterPriceSync("idle")).toBe("idle");
  });
  it("la colonne « Mon tarif » est un champ, sur ordinateur comme sur mobile", () => {
    const editor = read("src/marketplace/pages/binder/quotes/catalog/PricingCatalogEditor.tsx");
    expect(editor.match(/<InlinePriceInput item=\{item\} onSaved=\{onSaved\} \/>/g)).toHaveLength(2);
    expect(editor).toContain("Autres options");
  });
});

describe("photos d'opération de l'atelier", () => {
  const builder = read("src/marketplace/pages/binder/quotes/QuoteBuilderPage.tsx");
  it("une photo ajoutée sur une ligne de devis rejoint la photothèque par défaut", () => {
    expect(builder).toContain("keepAsExample: true }");
    expect(builder).toContain("Réutiliser dans mes prochains devis");
  });
  it("un échec d'ajout à Mes photos est annoncé, jamais absorbé", () => {
    expect(builder).not.toContain(".catch(() => undefined)");
    expect(builder).toContain("photoLibraryProblem: full ? \"full\" : \"failed\"");
    expect(builder).toContain("Photo non ajoutée à Mes photos : elle contient déjà 6 photos");
    expect(builder).toContain("Photo non ajoutée à Mes photos. Le devis est conservé en brouillon");
  });
  it("photothèque pleine : un code dédié, et la case décochée pour que le devis reste enregistrable", () => {
    const server = read("src/marketplace/services/binderOperationPhotos.server.ts");
    expect(server).toContain('throw new BinderQuotesError("photo_library_full")');
    expect(builder).toMatch(/if \(full\) setPendingPhotos\([^\n]*keepAsExample: false/);
  });
});
