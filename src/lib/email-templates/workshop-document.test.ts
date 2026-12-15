import * as React from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import { template } from "./workshop-document";

const base = { kind: "invoice", locale: "fr", workshopName: "Atelier Exemple", clientName: "Camille", number: "F-2026-004", total: "226,80 €" };
const text = (data: Record<string, unknown>) =>
  render(React.createElement(template.component, data), { plainText: true }).then((t) => t.replace(/\s+/g, " "));

describe("e-mail d'un document d'atelier", () => {
  it("une facture ordinaire reste « Facture », avec ou sans type indiqué", async () => {
    expect(template.subject(base)).toBe("Facture F-2026-004 — Atelier Exemple");
    expect(template.subject({ ...base, invoiceKind: "standard" })).toBe("Facture F-2026-004 — Atelier Exemple");
    expect(await text(base)).toContain("vous transmet la facture F-2026-004, d'un montant de 226,80 €");
  });

  it("nomme la facture d'acompte dans l'objet, le texte et la relance", async () => {
    const data = { ...base, invoiceKind: "deposit" };
    expect(template.subject(data)).toBe("Facture d'acompte F-2026-004 — Atelier Exemple");
    expect(await text(data)).toContain("vous transmet la facture d'acompte F-2026-004");
    const reminder = { ...data, reminder: { date: "15 janvier 2027", remaining: "226,80 €" } };
    expect(template.subject(reminder)).toBe("Rappel : facture d'acompte F-2026-004 — Atelier Exemple");
    expect(await text(reminder)).toContain("Sauf erreur, la facture d'acompte F-2026-004");
  });

  it("nomme la facture de solde, dans chaque langue", () => {
    const final = { ...base, invoiceKind: "final" };
    expect(template.subject(final)).toBe("Facture de solde F-2026-004 — Atelier Exemple");
    expect(template.subject({ ...final, locale: "en" })).toBe("Final invoice F-2026-004 — Atelier Exemple");
    expect(template.subject({ ...final, locale: "de", reminder: { date: "x" } })).toBe("Zahlungserinnerung: Schlussrechnung F-2026-004 — Atelier Exemple");
    expect(template.subject({ ...base, invoiceKind: "deposit", locale: "it" })).toBe("Fattura d'acconto F-2026-004 — Atelier Exemple");
    expect(template.subject({ ...base, invoiceKind: "deposit", locale: "es" })).toBe("Factura de anticipo F-2026-004 — Atelier Exemple");
  });

  it("un devis n'est pas touché par le type de facture", async () => {
    const quote = { ...base, kind: "quote", invoiceKind: "deposit" };
    expect(template.subject(quote)).toBe("Devis F-2026-004 — Atelier Exemple");
    expect(await text(quote)).toContain("vous transmet le devis F-2026-004");
  });
});
