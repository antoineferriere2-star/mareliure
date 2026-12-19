import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { isMaReliure } from "@/brand";
import { admin } from "@/build/services/adminAuth.server";
import { resolveMarketplaceBrandForRequest } from "@/marketplace/brand/resolveRequestBrand.server";
import { buildPublicStats, publicStatsDays, type PublicStatsBinder, type PublicStatsView } from "@/marketplace/admin/publicStats";

/**
 * `/api/stats.json` : visiteurs et inscriptions des 7 derniers jours du site appelé
 * (mareliure.fr → MaReliure, finebindery.com → FineBindery), pour le widget d'audience.
 *
 * Publique et sans jeton (un widget iPhone ne garde aucun secret) : elle ne sert donc que des
 * compteurs agrégés, jamais une ligne ni une donnée personnelle, et ni devis ni factures.
 * Mise en cache 5 minutes pour qu'un appel répété ne relise pas la base.
 */
const PAGE = 1000;

const json = (status: number, body: unknown, cache: string) => new Response(JSON.stringify(body), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, "Access-Control-Allow-Origin": "*" },
});

export async function handlePublicStats(request: Request, now = new Date()): Promise<Response> {
  if (!isMaReliure) return json(404, { error: "Not found" }, "no-store");
  const brand = resolveMarketplaceBrandForRequest(request.headers.get("host"), process.env.MARKETPLACE_BRAND_OVERRIDE);
  const since = `${publicStatsDays(now)[0]}T00:00:00.000Z`;
  try {
    const sb = await admin();
    const views: PublicStatsView[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from("build_page_views").select("path, visitor_hash, created_at")
        .gte("created_at", since).order("id", { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw new Error("build_page_views: " + error.message);
      views.push(...((data ?? []) as PublicStatsView[]));
      if (!data || data.length < PAGE) break;
    }
    // Les inscriptions ne bloquent jamais l'audience : une lecture en échec les rend `null`.
    const { data: binders, error: bindersError } = await sb.from("marketplace_binders")
      .select("created_at, signup_brand, is_demo").gte("created_at", since);
    if (bindersError) console.error("public_stats_signups_unreadable", bindersError.message);
    const stats = buildPublicStats(views, bindersError ? null : (binders ?? []) as PublicStatsBinder[], { brand, now });
    return json(200, stats, "public, max-age=300");
  } catch (error) {
    console.error("public_stats_failed", error instanceof Error ? error.message : error);
    return json(503, { error: "Statistiques indisponibles." }, "no-store");
  }
}

export const Route = createFileRoute("/api/stats.json")({
  server: { handlers: { GET: async ({ request }) => handlePublicStats(request) } },
});
