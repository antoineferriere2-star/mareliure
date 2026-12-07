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
import { useMemo } from "react";
import { useFineBinderyWorkspace } from "./FineBinderyWorkspaceContext";
import { HTML_LOCALE, type FineBinderyLocale } from "./fineBinderyLocale";

import { workshopText, type WorkshopTextVars } from "./workshopTextCore";

export { hasWorkshopText, workshopText, type WorkshopTextEntry, type WorkshopTextVars } from "./workshopTextCore";
export { wt } from "./workshopTextMarker";

/** `t.locale` : la balise BCP 47 des dates et nombres de l'espace (fr-FR pour Ma Reliure). */
export type WorkshopT = ((fr: string, vars?: WorkshopTextVars) => string) & { readonly locale: string };

export function useWorkshopText(): WorkshopT {
  const { isFineBindery, locale } = useFineBinderyWorkspace();
  const effective: FineBinderyLocale = isFineBindery ? locale : "fr";
  return useMemo(
    () => Object.assign((fr: string, vars?: WorkshopTextVars) => workshopText(effective, isFineBindery, fr, vars), { locale: HTML_LOCALE[effective] }),
    [effective, isFineBindery],
  );
}
