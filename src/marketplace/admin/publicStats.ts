/**
 * Chiffres publics d'un site, pour le widget d'audience (route /api/stats.json).
 *
 * Volontairement réduits à deux compteurs agrégés, sans aucune donnée personnelle :
 * - visiteurs : empreintes `visitor_hash` distinctes **par jour** (salées par jour, aucun cookie) ;
 *   le total sur 7 jours est la somme des jours, car une même personne ne se reconnaît pas d'un
 *   jour à l'autre ;
 * - inscriptions : ateliers créés sur le domaine du site (`signup_brand`), ateliers de test exclus.
 * Les devis et les factures n'y figurent pas : ils restent au tableau de bord privé.
 */
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { viewBrand } from "./trafficSummary";

export const PUBLIC_STATS_DAYS = 7;

export interface PublicStatsView { path: string; visitor_hash: string | null; created_at: string }
export interface PublicStatsBinder { created_at: string; signup_brand: string | null; is_demo: boolean | null }

export interface PublicStats {
  site: "MaReliure" | "FineBindery";
  generated_at: string;
  visitors_7d: number;
  /** `null` quand les inscriptions n'ont pas pu être lues (le reste reste servi). */
  signups_7d: number | null;
  days: { date: string; visitors: number; signups: number | null }[];
}

export const publicSiteName = (brand: MarketplaceBrand): PublicStats["site"] =>
  brand === "FINE_BINDERY" ? "FineBindery" : "MaReliure";

/** Les 7 jours (UTC, comme l'empreinte des visiteurs), du plus ancien à aujourd'hui. */
export function publicStatsDays(now: Date): string[] {
  return Array.from({ length: PUBLIC_STATS_DAYS }, (_, index) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (PUBLIC_STATS_DAYS - 1 - index)))
      .toISOString().slice(0, 10));
}

export function buildPublicStats(
  views: PublicStatsView[],
  binders: PublicStatsBinder[] | null,
  options: { brand: MarketplaceBrand; now: Date },
): PublicStats {
  const dates = publicStatsDays(options.now);
  const visitorsByDay = new Map(dates.map((date) => [date, new Set<string>()]));
  for (const view of views) {
    if (!view.visitor_hash || viewBrand(view.path) !== options.brand) continue;
    visitorsByDay.get(view.created_at.slice(0, 10))?.add(view.visitor_hash);
  }
  const signupsByDay = binders === null ? null : new Map(dates.map((date) => [date, 0]));
  if (signupsByDay) {
    for (const binder of binders ?? []) {
      if (binder.is_demo || binder.signup_brand !== options.brand) continue;
      const date = binder.created_at.slice(0, 10);
      if (signupsByDay.has(date)) signupsByDay.set(date, signupsByDay.get(date)! + 1);
    }
  }
  const days = dates.map((date) => ({
    date,
    visitors: visitorsByDay.get(date)!.size,
    signups: signupsByDay ? signupsByDay.get(date)! : null,
  }));
  return {
    site: publicSiteName(options.brand),
    generated_at: options.now.toISOString(),
    visitors_7d: days.reduce((sum, day) => sum + day.visitors, 0),
    signups_7d: signupsByDay ? days.reduce((sum, day) => sum + (day.signups ?? 0), 0) : null,
    days,
  };
}
