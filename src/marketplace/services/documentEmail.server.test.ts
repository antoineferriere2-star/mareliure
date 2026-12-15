import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
const setStatus = vi.fn();
let doc: Record<string, unknown>;

vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => send(...args) }));
vi.mock("@/marketplace/quotes/documentPdf", () => ({ renderDocumentPdf: async () => ({ base64: "UERG" }) }));
const reserve = vi.fn();
vi.mock("./documentEmailQuota.server", () => ({ reserveDocumentEmail: (...args: unknown[]) => reserve(...args) }));
const link = vi.fn();
vi.mock("./quoteResponse.server", () => ({ createQuoteLink: (...args: unknown[]) => link(...args) }));
vi.mock("./issuedDocumentPdf.server", () => ({ issuedPdfBase64: async () => "RkFDVFVSRQ==" }));
vi.mock("./binderQuotes.server", () => ({
  BinderQuotesError: class extends Error {
    constructor(readonly code: string, readonly missing: string[] = []) { super(code); }
  },
  getQuote: async () => doc,
  getInvoice: async () => doc,
  setQuoteStatus: (...args: unknown[]) => setStatus(...args),
}));

import { sendDocumentEmail, type DocumentEmailInput } from "./documentEmail.server";

const input: DocumentEmailInput = { kind: "quote", id: "q1", to: "client@example.test", message: "À bientôt", locale: "fr" };
const run = (patch: Partial<DocumentEmailInput> = {}) => sendDocumentEmail({} as never, "b1", { ...input, ...patch }, "MA_RELIURE");

beforeEach(() => {
  send.mockReset().mockResolvedValue({ sent: true });
  setStatus.mockReset();
  reserve.mockReset().mockResolvedValue(undefined);
  link.mockReset().mockResolvedValue("https://mareliure.fr/devis/abc?l=fr");
  doc = { status: "draft", number: "D-2026/001", currency: "EUR", totalTtcCents: 24000, client: { name: "Camille" }, issuer: { email: "atelier@example.test", workshopName: "Atelier Exemple" } };
});

describe("envoyer un devis ou une facture au client", () => {
  it("joint le PDF, répond à l'atelier et passe le brouillon à « Envoyé »", async () => {
    await expect(run()).resolves.toEqual({ sentTo: "client@example.test" });
    const [template, to, options] = send.mock.calls[0];
    expect(template).toBe("workshop-document");
    expect(to).toBe("client@example.test");
    expect(options.replyTo).toBe("atelier@example.test");
    expect(options.attachments).toEqual([{ filename: "devis-D-2026-001.pdf", content: "UERG" }]);
    expect(setStatus).toHaveBeenCalledWith({}, "b1", "q1", "sent");
  });

  it("joint le lien de réponse à un devis qui attend encore une réponse", async () => {
    await run();
    expect(link).toHaveBeenCalledWith({}, "b1", "q1", "MA_RELIURE", "fr", "client@example.test");
    expect(send.mock.calls[0][2].templateData.respondUrl).toBe("https://mareliure.fr/devis/abc?l=fr");
  });

  it("n'ajoute aucun lien à un devis déjà accepté ni à une facture", async () => {
    doc.status = "accepted";
    await run();
    doc.status = "issued";
    await run({ kind: "invoice" });
    expect(link).not.toHaveBeenCalled();
    for (const call of send.mock.calls) expect(call[2].templateData.respondUrl).toBeUndefined();
  });

  it("si la base ne sait pas garder de lien, le devis part comme avant", async () => {
    link.mockResolvedValue(null);
    await expect(run()).resolves.toEqual({ sentTo: "client@example.test" });
    expect(send.mock.calls[0][2].templateData).not.toHaveProperty("respondUrl");
  });

  it("ne change pas le statut d'un devis déjà accepté", async () => {
    doc.status = "accepted";
    await run();
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("sans e-mail d'atelier, rien ne part : le client n'aurait personne à qui répondre", async () => {
    doc.issuer = { email: null };
    await expect(run()).rejects.toMatchObject({ code: "profile_incomplete" });
    expect(send).not.toHaveBeenCalled();
  });

  it.each(["refused", "expired", "invoiced"])("refuse un devis au statut %s", async (status) => {
    doc.status = status;
    await expect(run()).rejects.toMatchObject({ code: "conflict" });
    expect(send).not.toHaveBeenCalled();
  });

  it("une facture part avec son PDF archivé, jamais en brouillon", async () => {
    doc.status = "draft";
    await expect(run({ kind: "invoice" })).rejects.toMatchObject({ code: "conflict" });
    doc.status = "issued";
    await run({ kind: "invoice" });
    expect(send.mock.calls[0][2].attachments[0]).toEqual({ filename: "facture-D-2026-001.pdf", content: "RkFDVFVSRQ==" });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("une facture d'acompte et une facture de solde se nomment comme telles", async () => {
    Object.assign(doc, { kind: "invoice", status: "issued", invoiceKind: "deposit", depositDeduction: null });
    await run({ kind: "invoice" });
    expect(send.mock.calls[0][2].templateData.invoiceKind).toBe("deposit");
    expect(send.mock.calls[0][2].attachments[0].filename).toBe("facture-acompte-D-2026-001.pdf");
    Object.assign(doc, { invoiceKind: "standard", depositDeduction: { number: "F-1", totalTtcCents: 100 } });
    await run({ kind: "invoice", message: "autre" });
    expect(send.mock.calls[1][2].templateData.invoiceKind).toBe("final");
    expect(send.mock.calls[1][2].attachments[0].filename).toBe("facture-solde-D-2026-001.pdf");
    Object.assign(doc, { depositDeduction: null });
    await run({ kind: "invoice", message: "encore" });
    expect(send.mock.calls[2][2].templateData.invoiceKind).toBe("standard");
  });

  it("un devis ne porte aucun type de facture", async () => {
    await run();
    expect(send.mock.calls[0][2].templateData).not.toHaveProperty("invoiceKind");
  });

  it("au-delà du plafond, rien ne part et le devis reste en brouillon", async () => {
    reserve.mockRejectedValue(new Error("email_limit"));
    await expect(run()).rejects.toThrow("email_limit");
    expect(send).not.toHaveBeenCalled();
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("relance une facture échue avec le reste dû", async () => {
    Object.assign(doc, {
      kind: "invoice", status: "issued",
      payment: { status: "partial", amountPaidCents: 4000, depositPaidCents: 0 },
      invoiceCompliance: { dueDate: "2020-01-15" },
    });
    await run({ kind: "invoice", reminder: true });
    const data = send.mock.calls[0][2].templateData;
    expect(data.reminder.date).toBe("15 janvier 2020");
    expect(data.reminder.remaining.replace(/\s/g, " ")).toBe("200,00 €");
  });

  it("refuse de relancer un document qui ne s'y prête pas", async () => {
    Object.assign(doc, { kind: "quote", status: "draft" });
    await expect(run({ reminder: true })).rejects.toMatchObject({ code: "conflict" });
    expect(send).not.toHaveBeenCalled();
  });

  it("si l'envoi échoue, le devis reste en brouillon", async () => {
    send.mockRejectedValue(new Error("resend"));
    await expect(run()).rejects.toMatchObject({ code: "email_failed" });
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("la même saisie le même jour porte la même clé, un autre destinataire en porte une autre", async () => {
    await run(); await run(); await run({ to: "autre@example.test" });
    const keys = send.mock.calls.map((call) => call[2].idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
