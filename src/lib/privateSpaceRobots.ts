/**
 * Espaces connectés jamais indexés, quel que soit le rendu.
 *
 * Ces routes sont rendues côté navigateur (ssr:false) : le HTML servi est la coquille vide de
 * l'application, sans balise robots. robots.txt interdit /atelier/ mais pas /atelier lui-même,
 * qui répondait 200 sans aucune consigne (audit du 8 décembre 2026). L'en-tête X-Robots-Tag
 * vaut pour toute réponse, quelle que soit la page.
 */
const PRIVATE_SPACE_PREFIXES = [
  "/atelier",
  "/activer-mon-atelier",
  "/admin",
  "/build",
  "/portal",
  "/marketplace",
  "/mes-livres",
  "/auth",
] as const;

export function isPrivateSpacePath(pathname: string): boolean {
  const path = pathname.toLowerCase();
  return PRIVATE_SPACE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** La même réponse, avec `X-Robots-Tag: noindex, nofollow` sur un espace connecté. */
export function withPrivateSpaceRobots(pathname: string, response: Response): Response {
  if (!isPrivateSpacePath(pathname) || response.headers.has("x-robots-tag")) return response;
  const headers = new Headers(response.headers);
  headers.set("x-robots-tag", "noindex, nofollow");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
