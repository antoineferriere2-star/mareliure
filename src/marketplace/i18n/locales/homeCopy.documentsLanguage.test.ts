import { describe, expect, it } from "vitest";
import { FINE_BINDERY_HOME } from "./homeCopy";

// Décision d'Antoine du 16/12/2026 : tant que les PDF ne sortent qu'en français, l'accueil Fine Bindery le dit.
const FRENCH: Record<keyof typeof FINE_BINDERY_HOME, RegExp> = {
  en: /French/, fr: /français/, de: /Französisch/, it: /francese/, es: /francés/,
};

describe("accueil Fine Bindery — langue des documents", () => {
  it.each(Object.keys(FINE_BINDERY_HOME) as (keyof typeof FINE_BINDERY_HOME)[])("(%s) annonce que les PDF sont en français", (locale) => {
    const copy = FINE_BINDERY_HOME[locale];
    expect(copy.faq.some((entry) => FRENCH[locale].test(entry.answer)), "FAQ").toBe(true);
    if (locale !== "fr") expect(copy.pricingIncluded.some((item) => FRENCH[locale].test(item)), "inclus").toBe(true);
  });
});

describe("accueil Fine Bindery — le devis d'exemple du héros", () => {
  it.each(Object.keys(FINE_BINDERY_HOME) as (keyof typeof FINE_BINDERY_HOME)[])("(%s) est décrit et légendé ; hors français, la légende dit la langue du document", (locale) => {
    const { alt, caption } = FINE_BINDERY_HOME[locale].heroDocument;
    expect(alt.length).toBeGreaterThan(60);
    expect(caption).toContain("Fine Bindery");
    if (locale !== "fr") expect(caption).toMatch(FRENCH[locale]);
  });
});
