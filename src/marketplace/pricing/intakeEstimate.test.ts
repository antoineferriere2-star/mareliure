import { describe, expect, it } from "vitest";
import { buildCaseProfile } from "@/marketplace/cases/caseProfile";
import { buildBinderPricingCatalog } from "./binderPricingCatalog";
import { WORK_ITEMS } from "./catalog";
import { buildIntakeEstimate } from "./intakeEstimate";

/** Un catalogue de test : tout au forfait à 100 €, sauf les surcharges. */
function catalog(overrides: Record<string, { cents: number | null; mode: "fixed" | "unit" | "starting_from" | "manual_review"; unit?: string }> = {}) {
  return buildBinderPricingCatalog(
    WORK_ITEMS.map((work) => {
      const o = overrides[work.key];
      return {
        pricing_key: work.key,
        default_unit_price_cents: o ? o.cents : 10_000,
        unit: o?.unit ?? "ouvrage",
        pricing_mode: o?.mode ?? ("fixed" as const),
      };
    }),
    [],
  );
}

const halfLeather = { intention: "belle_reliure", materiau: "demi_cuir", hauteur: 22, nature: "livre_courant" };
const run = (answers: Record<string, unknown>, items = catalog(), vatRegime: "VAT_LIABLE" | "FRANCHISE" = "VAT_LIABLE") =>
  buildIntakeEstimate({ profile: buildCaseProfile(answers as never), catalog: items, vatRegime, vatRateBps: 2000, locale: "fr" });
const flat = (text: string) => text.replace(/\s/g, " ");

describe("le prix calculé à la fin du Project Intake", () => {
  it("additionne les travaux au tarif de l'atelier, TVA comprise", () => {
    const result = run(halfLeather);
    expect(result.estimate).not.toBeNull();
    if (!result.estimate) return;
    expect(result.totalCents).toBe(12_000);
    expect(result.startingFrom).toBe(false);
    expect(result.estimate.lines).toHaveLength(1);
    expect(flat(result.estimate.total.value)).toBe("120,00 € (TTC)");
  });

  it("n'ajoute pas de TVA en franchise", () => {
    const result = run(halfLeather, catalog(), "FRANCHISE");
    expect(result.estimate && flat(result.estimate.total.value)).toBe("100,00 € (TVA non applicable)");
  });

  it("multiplie les nerfs par le nombre demandé", () => {
    const result = run(
      { ...halfLeather, finitions: ["nerfs"], nerfs: 4 },
      catalog({ nerfs: { cents: 1_000, mode: "unit", unit: "nerf" } }),
    );
    expect(result.estimate && result.totalCents).toBe(16_800);
  });

  it("annonce un minimum quand un prix commence « à partir de »", () => {
    const result = run(halfLeather, catalog({ demi_cuir: { cents: 10_000, mode: "starting_from" } }));
    expect(result.estimate && flat(result.estimate.total.value)).toBe("à partir de 120,00 € (TTC)");
  });

  it("annonce un minimum pour un grand format", () => {
    const result = run({ ...halfLeather, hauteur: 34 });
    expect(result.estimate && result.startingFrom).toBe(true);
  });

  it("ne donne aucun total si un seul travail est sur étude", () => {
    expect(run(halfLeather, catalog({ demi_cuir: { cents: null, mode: "manual_review" } }))).toEqual({ estimate: null, reason: "unpriced_work" });
  });

  it.each([
    ["ouvrage ancien", { ...halfLeather, nature: "livre_ancien" }],
    ["moisissure", { ...halfLeather, etat: ["moisissure"] }],
    ["très grand format", { ...halfLeather, hauteur: 50 }],
  ])("ne chiffre pas sans voir : %s", (_name, answers) => {
    const result = run(answers);
    expect(result.estimate).toBeNull();
  });

  it.each([
    ["matière inconnue", { intention: "belle_reliure", hauteur: 22, finitions: ["titre"] }],
    ["visiteur indécis", { intention: "ne_sais_pas", hauteur: 22 }],
    ["aucune réponse", {}],
  ])("ne chiffre pas une demande incomplète : %s", (_name, answers) => {
    expect(run(answers)).toEqual({ estimate: null, reason: "incomplete_answers" });
  });
});
