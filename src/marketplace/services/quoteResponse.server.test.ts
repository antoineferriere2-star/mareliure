import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./binderQuotes.server", () => ({ BinderQuotesError: class extends Error { constructor(readonly code: string) { super(code); } }, getQuote: vi.fn() }));

import { hashAccessToken } from "@/build/services/dossierAccessToken.server";
import { createQuoteLink, PublicQuoteError, respondToQuote } from "./quoteResponse.server";

const insert = vi.fn();
const rpc = vi.fn();
const sb = { from: () => ({ insert }), rpc } as never;

beforeEach(() => {
  insert.mockReset().mockResolvedValue({ error: null });
  rpc.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("le lien de réponse", () => {
  it("n'enregistre que l'empreinte du secret, jamais le secret", async () => {
    const url = await createQuoteLink(sb, "b1", "q1", "MA_RELIURE", "de");
    const token = /\/devis\/([a-f0-9]{64})\?l=de$/.exec(url ?? "")?.[1];
    expect(url?.startsWith("https://mareliure.fr/devis/")).toBe(true);
    expect(token).toBeTruthy();
    const row = insert.mock.calls[0][0];
    expect(row.token_hash).toBe(hashAccessToken(token!));
    expect(JSON.stringify(row)).not.toContain(token!);
  });

  it("sur Fine Bindery, le lien pointe vers finebindery.com", async () => {
    expect(await createQuoteLink(sb, "b1", "q1", "FINE_BINDERY", "en")).toMatch(/^https:\/\/finebindery\.com\/devis\//);
  });

  it("sans table pour le garder, le lien n'existe pas : l'e-mail part comme avant", async () => {
    insert.mockResolvedValue({ error: { message: "relation does not exist" } });
    expect(await createQuoteLink(sb, "b1", "q1", "MA_RELIURE", "fr")).toBeNull();
  });
});

describe("répondre au devis", () => {
  const token = "a".repeat(64);

  it("transmet l'empreinte et le nom nettoyé, rend l'atelier et le devis", async () => {
    rpc.mockResolvedValue({ data: [{ quote_id: "q1", binder_id: "b1", decision: "accepted" }], error: null });
    await expect(respondToQuote(sb, token, "accepted", "  Camille Martin ")).resolves.toEqual({ binderId: "b1", quoteId: "q1", decision: "accepted" });
    expect(rpc).toHaveBeenCalledWith("marketplace_respond_to_quote", { p_token_hash: hashAccessToken(token), p_decision: "accepted", p_signer_name: "Camille Martin" });
  });

  it.each([
    ["quote_closed", "quote_closed"],
    ["quote_expired", "quote_expired"],
    ["link_unavailable", "link_unavailable"],
    ["own_agreement_required", "agreement_required"],
    ["connexion perdue", "failed"],
  ])("traduit l'erreur de la base %s", async (message, code) => {
    rpc.mockResolvedValue({ data: null, error: { message } });
    await expect(respondToQuote(sb, token, "refused", "Camille Martin")).rejects.toEqual(expect.objectContaining({ code }));
    await expect(respondToQuote(sb, token, "refused", "Camille Martin")).rejects.toBeInstanceOf(PublicQuoteError);
  });
});
