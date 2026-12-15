import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { isMaReliure } from "@/brand";
import { resolveMarketplaceBrandForRequest } from "@/marketplace/brand/resolveRequestBrand.server";

/**
 * `/favicon.ico` sans chemin, tel que le demandent les robots et les vieux navigateurs.
 *
 * Un fichier `public/favicon.ico` serait servi avant le Worker, donc le même sur
 * mareliure.fr et finebindery.com (c'était l'icône du gabarit). Le head déclare déjà
 * l'icône de chaque marque (`/icons/<marque>/`, voir __root.tsx) ; cette route renvoie
 * vers le même fichier, choisi selon le domaine.
 */
export function faviconPathFor(host: string | null): string {
  if (!isMaReliure) return "/icons/metre/favicon.ico";
  const brand = resolveMarketplaceBrandForRequest(host, process.env.MARKETPLACE_BRAND_OVERRIDE);
  return brand === "FINE_BINDERY" ? "/icons/finebindery/favicon.ico" : "/icons/mareliure/favicon.ico";
}

export const Route = createFileRoute("/favicon.ico")({
  server: {
    handlers: {
      GET: async ({ request }) =>
        new Response(null, {
          status: 301,
          headers: { Location: faviconPathFor(request.headers.get("host")), "Cache-Control": "public, max-age=86400" },
        }),
    },
  },
});
