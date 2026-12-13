import { describe, expect, it } from "vitest";
import { publicQuoteState, publicQuoteView } from "./publicQuote";
import { PUBLIC_QUOTE_COPY, PUBLIC_QUOTE_LOCALES, publicQuoteLocale } from "./publicQuoteText";
import type { DocumentView } from "./quoteViews";

const doc = {
  kind: "quote", id: "q-secret", number: "D-2026-001", status: "sent", issueDate: "2026-12-01", validUntil: "2027-01-01",
  client: { id: "c-secret", name: "Camille Martin", email: "camille@example.test", phone: "0600000000", addressLine1: "1 rue Secrète", postalCode: "37000", city: "Tours", country: "FR" },
  book: { title: "Missel", author: null, heightMm: null, widthMm: null, spineMm: null, notes: "note interne" },
  items: [{ label: "Reliure pleine peau", description: "Dos à nerfs", quantity: 1, unit: "pièce", unitPriceCents: 20000, totalHtCents: 20000, serviceId: "s-secret", lineKey: "l-secret", photos: [{ url: "https://example.test/p.jpg" }] }],
  currency: "EUR", issuer: { workshopName: "Atelier Exemple", legalName: "Exemple SARL", siret: "123", email: "a@example.test", logoStoragePath: "private/logo.png" },
  vatMention: "TVA non applicable", paymentTerms: "30 jours", notes: "Merci", discountCents: 0,
  totalHtCents: 20000, totalVatCents: 4000, totalTtcCents: 24000, depositCents: 7200, workId: "w-secret",
} as unknown as DocumentView;

describe("le devis tel que le client le voit", () => {
  it("ne laisse sortir ni identifiant, ni coordonnées du client, ni chemin de fichier", () => {
    const json = JSON.stringify(publicQuoteView(doc, null, "2026-12-12"));
    for (const secret of ["q-secret", "c-secret", "s-secret", "l-secret", "w-secret", "camille@example.test", "0600000000", "rue Secrète", "private/logo", "siret", "note interne", "p.jpg"])
      expect(json).not.toContain(secret);
    expect(json).toContain("Atelier Exemple");
    expect(json).toContain("Reliure pleine peau");
  });

  it("ouvre la réponse tant que le devis est envoyé et valable", () => {
    expect(publicQuoteState("sent", "2027-01-01", "2026-12-12", null)).toBe("open");
    expect(publicQuoteState("sent", "2027-01-01", "2027-01-01", null)).toBe("open");
    expect(publicQuoteState("sent", "2027-01-01", "2027-01-02", null)).toBe("expired");
  });

  it("ferme la réponse dans tous les autres cas", () => {
    expect(publicQuoteState("draft", "2027-01-01", "2026-12-12", null)).toBe("withdrawn");
    expect(publicQuoteState("invoiced", "2027-01-01", "2026-12-12", null)).toBe("withdrawn");
    expect(publicQuoteState("accepted", "2027-01-01", "2026-12-12", null)).toBe("accepted");
    expect(publicQuoteState("refused", "2027-01-01", "2026-12-12", null)).toBe("refused");
  });

  it("une réponse enregistrée l'emporte, même sur un devis ensuite facturé", () => {
    const response = { decision: "accepted" as const, signerName: "Camille Martin", respondedAt: "2026-12-12T10:00:00Z" };
    expect(publicQuoteState("invoiced", "2027-01-01", "2026-12-20", response)).toBe("accepted");
  });
});

describe("les mots de la page cliente", () => {
  it("couvrent les cinq langues avec les mêmes messages d'erreur", () => {
    const codes = Object.keys(PUBLIC_QUOTE_COPY.fr.errors).sort();
    for (const locale of PUBLIC_QUOTE_LOCALES) {
      expect(Object.keys(PUBLIC_QUOTE_COPY[locale].errors).sort()).toEqual(codes);
      expect(PUBLIC_QUOTE_COPY[locale].accept.length).toBeGreaterThan(3);
    }
  });

  it("retombe sur le français pour une langue inconnue", () => {
    expect(publicQuoteLocale("de")).toBe("de");
    expect(publicQuoteLocale("klingon")).toBe("fr");
    expect(publicQuoteLocale(undefined)).toBe("fr");
  });
});
