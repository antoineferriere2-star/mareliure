import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { isMaReliure } from "./brand";
import { canonicalRedirectUrl } from "./marketplace/brand/wwwRedirect";
import { maintenanceResponse } from "./maintenance";
import { bufferMissionHtml } from "./lib/bufferMissionHtml";
import { withPrivateSpaceRobots } from "./lib/privateSpaceRobots";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    if (isMaReliure) {
      const target = canonicalRedirectUrl(request.url);
      if (target) return Response.redirect(target, 301);
    }
    // Pause des pages publiques (MAINTENANCE_MODE=public), espaces connectés et webhooks ouverts.
    const paused = maintenanceResponse(request, env, new URL(request.url).hostname.includes("finebindery"));
    if (paused) return paused;
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      // Page de Mission rendue en entier, rendu relancé si React plante en flux (bufferMissionHtml.ts).
      const rendered = await bufferMissionHtml(request, await normalizeCatastrophicSsrResponse(response), () => handler.fetch(new Request(request), env, ctx));
      // Espaces connectés : jamais indexés (privateSpaceRobots.ts).
      return withPrivateSpaceRobots(new URL(request.url).pathname, rendered);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
