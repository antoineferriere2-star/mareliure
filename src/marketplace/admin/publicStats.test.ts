import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { buildPublicStats, publicStatsDays } from "./publicStats";

const now = new Date("2026-12-19T15:00:00.000Z");
const view = (path: string, visitor: string | null, day: string) => ({ path, visitor_hash: visitor, created_at: `${day}T10:00:00.000Z` });
const binder = (day: string, signup_brand: string | null, is_demo = false) => ({ created_at: `${day}T09:00:00.000Z`, signup_brand, is_demo });

describe("chiffres publics du widget d'audience", () => {
  it("couvre les 7 derniers jours, aujourd'hui compris, du plus ancien au plus récent", () => {
    expect(publicStatsDays(now)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"]);
  });

  it("compte les visiteurs distincts par jour et par site", () => {
    const stats = buildPublicStats([
      view("/", "a", "2026-12-19"), view("/tarifs", "a", "2026-12-19"), view("/", "b", "2026-12-19"),
      view("/", "a", "2026-12-18"),
      view("/en", "z", "2026-12-19"), // Fine Bindery
      view("/marketplace/binders", "x", "2026-12-19"), // écran interne : non compté
      view("/", null, "2026-12-19"), // sans empreinte : non compté
      view("/", "old", "2026-12-12"), // hors fenêtre
    ], [], { brand: "MA_RELIURE", now });
    expect(stats.site).toBe("MaReliure");
    expect(stats.days.at(-1)).toEqual({ date: "2026-12-19", visitors: 2, signups: 0 });
    expect(stats.days.at(-2)).toEqual({ date: "2026-12-18", visitors: 1, signups: 0 });
    expect(stats.visitors_7d).toBe(3);
    const fb = buildPublicStats([view("/en", "z", "2026-12-19"), view("/", "a", "2026-12-19")], [], { brand: "FINE_BINDERY", now });
    expect(fb).toMatchObject({ site: "FineBindery", visitors_7d: 1 });
  });

  it("compte les inscriptions du domaine d'inscription, hors ateliers de test et hors fenêtre", () => {
    const binders = [binder("2026-12-19", "MA_RELIURE"), binder("2026-12-19", "MA_RELIURE"), binder("2026-12-15", "MA_RELIURE"),
      binder("2026-12-19", "FINE_BINDERY"), binder("2026-12-19", "MA_RELIURE", true), binder("2026-12-19", null), binder("2026-12-01", "MA_RELIURE")];
    const mr = buildPublicStats([], binders, { brand: "MA_RELIURE", now });
    expect(mr.signups_7d).toBe(3);
    expect(mr.days.find((d) => d.date === "2026-12-15")?.signups).toBe(1);
    expect(buildPublicStats([], binders, { brand: "FINE_BINDERY", now }).signups_7d).toBe(1);
  });

  it("des inscriptions illisibles donnent null sans masquer l'audience", () => {
    const stats = buildPublicStats([view("/", "a", "2026-12-19")], null, { brand: "MA_RELIURE", now });
    expect(stats).toMatchObject({ visitors_7d: 1, signups_7d: null });
    expect(stats.days.every((d) => d.signups === null)).toBe(true);
  });

  it("ne sert que des compteurs : ni devis, ni factures, ni empreinte", () => {
    const stats = buildPublicStats([view("/", "secret-hash", "2026-12-19")], [binder("2026-12-19", "MA_RELIURE")], { brand: "MA_RELIURE", now });
    expect(Object.keys(stats).sort()).toEqual(["days", "generated_at", "signups_7d", "site", "visitors_7d"]);
    expect(Object.keys(stats.days[0]).sort()).toEqual(["date", "signups", "visitors"]);
    expect(JSON.stringify(stats)).not.toContain("secret-hash");
  });
});

describe("migration signup_brand", () => {
  it("ajoute une colonne facultative limitée aux deux sites, rejouable, sans toucher l'existant", async () => {
    const db = new PGlite();
    await db.exec(`CREATE TABLE public.marketplace_binders (id int PRIMARY KEY);
      INSERT INTO public.marketplace_binders VALUES (1);`);
    const sql = readFileSync(new URL("../../../supabase/migrations/20261219100000_binder_signup_brand.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    expect((await db.query("SELECT signup_brand FROM public.marketplace_binders WHERE id=1")).rows).toEqual([{ signup_brand: null }]);
    await db.exec("INSERT INTO public.marketplace_binders VALUES (2,'MA_RELIURE'),(3,'FINE_BINDERY')");
    await expect(db.exec("INSERT INTO public.marketplace_binders VALUES (4,'AUTRE')")).rejects.toThrow("signup_brand_check");
    await db.close();
  });
});
