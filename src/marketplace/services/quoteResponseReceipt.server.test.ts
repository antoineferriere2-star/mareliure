import { beforeEach, describe, expect, it, vi } from "vitest";

const getQuote = vi.fn();
const sendTemplateEmail = vi.fn();
vi.mock("./binderQuotes.server", () => ({ getQuote: (...args: unknown[]) => getQuote(...args) }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: (...args: unknown[]) => sendTemplateEmail(...args) }));
vi.mock("@/marketplace/quotes/documentPdf", () => ({ renderDocumentPdf: async () => ({ base64: "UERG", pageCount: 1, printed: [] }) }));

import { render } from "@react-email/components";
import { createElement } from "react";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { sendQuoteResponseReceipt } from "./quoteResponseReceipt.server";

const doc = (email: string | null) => ({
  number: "D-2026-014", currency: "EUR", totalTtcCents: 75600,
  client: { name: "Camille Martin", email },
  issuer: { workshopName: "Atelier du Quai", legalName: null, binderName: null, email: "atelier@example.com" },
});
const input = {
  binderId: "b1", quoteId: "q1", decision: "accepted" as const, signerName: "Camille Martin",
  respondedAt: "2026-12-12T09:30:00.000Z", locale: "fr" as const, brand: "MA_RELIURE" as const,
};

beforeEach(() => {
  getQuote.mockReset();
  sendTemplateEmail.mockReset().mockResolvedValue({ sent: true });
});

describe("accusé de réception de la réponse en ligne", () => {
  it("après un accord, écrit au client avec le devis joint, réponse vers l'atelier, une seule fois par devis", async () => {
    getQuote.mockResolvedValue(doc(" camille@example.com "));
    await expect(sendQuoteResponseReceipt({} as never, input)).resolves.toEqual({ sent: true, to: "camille@example.com" });
    const [template, to, options] = sendTemplateEmail.mock.calls[0];
    expect(template).toBe("quote-response-receipt");
    expect(to).toBe("camille@example.com");
    expect(options.replyTo).toBe("atelier@example.com");
    expect(options.idempotencyKey).toBe("quote-response-receipt-q1");
    expect(options.attachments).toEqual([{ filename: "devis-D-2026-014.pdf", content: "UERG" }]);
    expect(options.templateData).toMatchObject({ decision: "accepted", number: "D-2026-014", workshopName: "Atelier du Quai", signerName: "Camille Martin" });
    expect(options.templateData.total).toMatch(/756,00\s€/);
    // Heure de Paris : 09:30 UTC → 10:30
    expect(options.templateData.respondedAt).toMatch(/12 décembre 2026.*10:30/);
  });

  it("après un refus, écrit sans pièce jointe", async () => {
    getQuote.mockResolvedValue(doc("camille@example.com"));
    await sendQuoteResponseReceipt({} as never, { ...input, decision: "refused" });
    expect(sendTemplateEmail.mock.calls[0][2].attachments).toBeUndefined();
  });

  it("sans adresse client, n'envoie rien", async () => {
    getQuote.mockResolvedValue(doc(null));
    await expect(sendQuoteResponseReceipt({} as never, input)).resolves.toEqual({ sent: false, reason: "no_client_email" });
    expect(sendTemplateEmail).not.toHaveBeenCalled();
  });

  it("part à l'adresse qui a reçu le lien plutôt qu'à celle du devis", async () => {
    getQuote.mockResolvedValue(doc("ancienne@example.com"));
    await expect(sendQuoteResponseReceipt({} as never, { ...input, to: "camille@example.com" })).resolves.toEqual({ sent: true, to: "camille@example.com" });
    getQuote.mockResolvedValue(doc(null));
    await expect(sendQuoteResponseReceipt({} as never, { ...input, to: "camille@example.com" })).resolves.toEqual({ sent: true, to: "camille@example.com" });
  });

  it("écrit dans la langue du lien", async () => {
    getQuote.mockResolvedValue(doc("camille@example.com"));
    await sendQuoteResponseReceipt({} as never, { ...input, locale: "en" });
    expect(sendTemplateEmail.mock.calls[0][2].templateData).toMatchObject({ locale: "en" });
    expect(sendTemplateEmail.mock.calls[0][2].templateData.respondedAt).toMatch(/12 December 2026/);
  });
});

describe("le modèle d'e-mail", () => {
  const entry = TEMPLATES["quote-response-receipt"];
  const data = { locale: "fr", decision: "accepted", workshopName: "Atelier du Quai", signerName: "Camille Martin", number: "D-2026-014", total: "756,00 €", respondedAt: "12 décembre 2026 à 10:30", brandName: "Ma Reliure" };

  it("est inscrit au registre et dit ce qui a été accepté, quand et sous quel nom", async () => {
    expect(typeof entry.subject === "function" && entry.subject(data)).toBe("Votre accord pour le devis D-2026-014 — Atelier du Quai");
    const text = await render(createElement(entry.component, data), { plainText: true });
    expect(text).toContain("devis D-2026-014 de Atelier du Quai, d'un montant de 756,00 € TTC, donné en ligne le 12 décembre 2026 à 10:30 sous le nom « Camille Martin »");
    expect(text).toContain("Le devis accepté est joint");
  });

  it.each(["fr", "en", "de", "it", "es"])("a un objet et un texte en %s, pour l'accord comme pour le refus", async (locale) => {
    for (const decision of ["accepted", "refused"]) {
      const subject = typeof entry.subject === "function" ? entry.subject({ ...data, locale, decision }) : "";
      expect(subject).toContain("D-2026-014");
      const text = await render(createElement(entry.component, { ...data, locale, decision }), { plainText: true });
      expect(text).toContain("Camille Martin");
      expect(text).toContain("756,00 €");
    }
  });
});
