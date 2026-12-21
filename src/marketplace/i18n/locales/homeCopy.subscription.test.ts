import { describe, expect, it } from "vitest";
import { FINE_BINDERY_HOME } from "./homeCopy";

/**
 * Les deux réponses sur l'abonnement reprennent les conditions ateliers (6 décembre 2026) :
 * résiliation en fin de période, documents émis toujours accessibles après l'arrêt.
 */
const END_OF_PERIOD = { en: /end of the current period/, fr: /fin de la période en cours/, de: /Ende des laufenden Zeitraums/, it: /fine del periodo in corso/, es: /final del periodo en curso/ } as const;
const DOCUMENTS_KEPT = { en: /remain available/, fr: /restent consultables/, de: /bleiben einsehbar/, it: /restano consultabili/, es: /siguen disponibles/ } as const;

describe("FAQ Fine Bindery : arrêter l'abonnement", () => {
  it.each(Object.keys(END_OF_PERIOD) as (keyof typeof END_OF_PERIOD)[])("%s", (locale) => {
    const answers = FINE_BINDERY_HOME[locale].faq.map((entry) => entry.answer);
    expect(answers.some((answer) => END_OF_PERIOD[locale].test(answer))).toBe(true);
    expect(answers.some((answer) => DOCUMENTS_KEPT[locale].test(answer))).toBe(true);
  });
});

describe("titre allemand sur mobile (21 décembre 2026)", () => {
  it("porte une césure explicite dans le mot composé qui débordait", () => {
    expect(FINE_BINDERY_HOME.de.title).toContain("Restaurierungs\u00ADwerkstätten");
  });
});
