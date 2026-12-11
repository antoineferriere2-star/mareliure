import { describe, expect, it, vi } from "vitest";

vi.mock("./binderQuotes.server", () => ({
  BinderQuotesError: class extends Error {
    constructor(readonly code: string) { super(code); }
  },
}));

import { DOCUMENT_EMAILS_PER_DAY, reserveDocumentEmail } from "./documentEmailQuota.server";

function fakeDb(count: number, readError: unknown = null) {
  const inserted: Record<string, unknown>[] = [];
  const filters: Record<string, unknown> = {};
  const query = {
    eq: (column: string, value: unknown) => { filters[column] = value; return query; },
    gte: async (column: string, value: unknown) => { filters[column] = value; return { count, error: readError }; },
  };
  const sb = { from: () => ({ select: () => query, insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null }; } }) };
  return { sb: sb as never, inserted, filters };
}

const NOW = new Date("2026-12-11T12:00:00.000Z");

describe("plafond d'envois d'un atelier", () => {
  it("compte les envois de cet atelier sur 24 heures, puis enregistre le nouveau", async () => {
    const db = fakeDb(DOCUMENT_EMAILS_PER_DAY - 1);
    await reserveDocumentEmail(db.sb, "b1", NOW);
    expect(db.filters).toEqual({ ip_hash: "workshop:b1", action: "workshop_document_email", created_at: "2026-12-10T12:00:00.000Z" });
    expect(db.inserted).toEqual([{ ip_hash: "workshop:b1", action: "workshop_document_email" }]);
  });

  it("refuse au-delà, sans rien enregistrer", async () => {
    const db = fakeDb(DOCUMENT_EMAILS_PER_DAY);
    await expect(reserveDocumentEmail(db.sb, "b1", NOW)).rejects.toMatchObject({ code: "email_limit" });
    expect(db.inserted).toEqual([]);
  });

  it("si le compte ne se lit pas, rien ne part", async () => {
    const db = fakeDb(0, { message: "down" });
    await expect(reserveDocumentEmail(db.sb, "b1", NOW)).rejects.toMatchObject({ code: "failed" });
    expect(db.inserted).toEqual([]);
  });
});
