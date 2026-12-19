import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  views: [] as { path: string; visitor_hash: string | null; created_at: string }[],
  binders: [] as { created_at: string; signup_brand: string | null; is_demo: boolean }[],
  viewsError: null as { message: string } | null,
  bindersError: null as { message: string } | null,
  selects: [] as string[],
  adminFails: false,
}));

function query(table: string) {
  const builder = {
    select(columns: string) { state.selects.push(`${table}:${columns}`); return builder; },
    gte() { return builder; },
    order() { return builder; },
    range(from: number, to: number) {
      return Promise.resolve(state.viewsError ? { data: null, error: state.viewsError } : { data: state.views.slice(from, to + 1), error: null });
    },
    then(resolve: (value: unknown) => void) {
      resolve(state.bindersError ? { data: null, error: state.bindersError } : { data: state.binders, error: null });
    },
  };
  return builder;
}

vi.mock("@/build/services/adminAuth.server", () => ({
  admin: async () => { if (state.adminFails) throw new Error("Missing service key secret-name"); return { from: query }; },
}));
vi.mock("@/brand", () => ({ isMaReliure: true }));

const { handlePublicStats } = await import("./stats[.]json");
const now = new Date("2026-12-19T15:00:00.000Z");
const call = (host: string) => handlePublicStats(new Request(`https://${host}/api/stats.json`, { headers: { host } }), now);

beforeEach(() => {
  state.views = [{ path: "/", visitor_hash: "a", created_at: "2026-12-19T08:00:00Z" }, { path: "/en", visitor_hash: "b", created_at: "2026-12-19T08:00:00Z" }];
  state.binders = [{ created_at: "2026-12-19T08:00:00Z", signup_brand: "FINE_BINDERY", is_demo: false }];
  state.viewsError = null; state.bindersError = null; state.selects = []; state.adminFails = false;
  delete process.env.MARKETPLACE_BRAND_OVERRIDE;
});

describe("/api/stats.json", () => {
  it("sert les chiffres du site appelé, publics, en cache 5 minutes", async () => {
    const response = await call("mareliure.fr");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(await response.json()).toMatchObject({ site: "MaReliure", visitors_7d: 1, signups_7d: 0 });
    expect(await (await call("finebindery.com")).json()).toMatchObject({ site: "FineBindery", visitors_7d: 1, signups_7d: 1 });
  });

  it("ne lit que les colonnes nécessaires : aucune table de devis ni de factures", async () => {
    await call("mareliure.fr");
    expect(state.selects).toEqual(["build_page_views:path, visitor_hash, created_at", "marketplace_binders:created_at, signup_brand, is_demo"]);
  });

  it("des inscriptions illisibles (migration absente) laissent l'audience servie", async () => {
    state.bindersError = { message: "column signup_brand does not exist" };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await call("mareliure.fr");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ visitors_7d: 1, signups_7d: null });
    spy.mockRestore();
  });

  it.each(["lecture", "connexion"])("une audience illisible (%s) répond 503 en JSON, sans détail ni cache", async (cause) => {
    if (cause === "lecture") state.viewsError = { message: "boom interne" }; else state.adminFails = true;
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await call("mareliure.fr");
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toContain("application/json");
    const text = await response.text();
    expect(text).not.toContain("boom");
    expect(text).not.toContain("secret-name");
    spy.mockRestore();
  });
});
