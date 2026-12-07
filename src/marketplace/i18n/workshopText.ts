/**
 * Textes de l'espace atelier en cinq langues, le français servant de clé.
 *
 * Pourquoi le français comme clé : l'espace atelier est écrit en français pour
 * Ma Reliure, et Ma Reliure ne doit pas bouger. `t("Mes photos")` rend donc
 * exactement le texte d'origine côté Ma Reliure, et sa traduction côté Fine
 * Bindery. Chaque entrée porte ses cinq langues côte à côte (voir
 * `workshopText/*.ts`) : une traduction manquante se voit à la relecture, et le
 * test `workshopText.test.ts` refuse tout `t("…")` sans traduction.
 *
 * Variables : `t("{n} photos sur {max}", { n: 2, max: 6 })`.
 * Sur Fine Bindery en français, « Ma Reliure » devient « Fine Bindery ».
 */
import { useCallback } from "react";
import { useFineBinderyWorkspace } from "./FineBinderyWorkspaceContext";
import type { FineBinderyLocale } from "./fineBinderyLocale";
import { WORKSHOP_TEXT_ENTRIES } from "./workshopText/entries";

/** [français, anglais, allemand, italien, espagnol] */
export type WorkshopTextEntry = readonly [fr: string, en: string, de: string, it: string, es: string];
export type WorkshopTextVars = Record<string, string | number>;

const COLUMN: Record<Exclude<FineBinderyLocale, "fr">, 1 | 2 | 3 | 4> = { en: 1, de: 2, it: 3, es: 4 };

const DICTIONARY: Map<string, WorkshopTextEntry> = new Map(WORKSHOP_TEXT_ENTRIES.map((entry) => [entry[0], entry]));

export function hasWorkshopText(fr: string): boolean {
  return DICTIONARY.has(fr);
}

function fill(text: string, vars?: WorkshopTextVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/**
 * `locale` vaut "fr" pour Ma Reliure ; `fineBindery` dit si l'espace est celui
 * de Fine Bindery (seul cas où « Ma Reliure » est remplacé, en français).
 */
export function workshopText(locale: FineBinderyLocale, fineBindery: boolean, fr: string, vars?: WorkshopTextVars): string {
  if (locale === "fr") {
    const text = fill(fr, vars);
    return fineBindery ? text.replace(/Ma Reliure/g, "Fine Bindery") : text;
  }
  const entry = DICTIONARY.get(fr);
  return fill(entry ? entry[COLUMN[locale]] : fr, vars);
}

export { wt } from "./workshopTextMarker";

export type WorkshopT = (fr: string, vars?: WorkshopTextVars) => string;

export function useWorkshopText(): WorkshopT {
  const { isFineBindery, locale } = useFineBinderyWorkspace();
  const effective: FineBinderyLocale = isFineBindery ? locale : "fr";
  return useCallback((fr: string, vars?: WorkshopTextVars) => workshopText(effective, isFineBindery, fr, vars), [effective, isFineBindery]);
}
