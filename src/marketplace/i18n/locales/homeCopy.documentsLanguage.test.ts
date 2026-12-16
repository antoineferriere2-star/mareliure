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
