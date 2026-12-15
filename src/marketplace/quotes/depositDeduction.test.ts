import { describe, expect, it } from "vitest";
import { depositDeductionOf, grossTotalsOf } from "./quoteViews";

describe("facture de solde : total de la prestation = totaux nets + facture d'acompte", () => {
  const deposit = depositDeductionOf({
    id: "dep",
    invoice_number: "F-2026-0001",
    issue_date: "2026-12-16",
    total_ht_cents: 18000,
    total_vat_cents: 2730,
    total_ttc_cents: 20730,
    vat_breakdown: [
      { vatRateBps: 550, baseHtCents: 6000, vatCents: 330 },
      { vatRateBps: 2000, baseHtCents: 12000, vatCents: 2400 },
    ],
  });

  it("additionne taux par taux, sans perdre un taux absent d'un côté", () => {
    const gross = grossTotalsOf({
      totalHtCents: 42000,
      totalVatCents: 6370,
      totalTtcCents: 48370,
      vatBreakdown: [
        { vatRateBps: 2000, baseHtCents: 28000, vatCents: 5600 },
        { vatRateBps: 550, baseHtCents: 14000, vatCents: 770 },
      ],
      depositDeduction: deposit,
    });
    expect(gross).toEqual({
      totalHtCents: 60000,
      totalVatCents: 9100,
      totalTtcCents: 69100,
      vatBreakdown: [
        { vatRateBps: 550, baseHtCents: 20000, vatCents: 1100 },
        { vatRateBps: 2000, baseHtCents: 40000, vatCents: 8000 },
      ],
    });
  });

  it("rien à recomposer sans acompte déduit, ni pour une facture d'acompte encore en brouillon", () => {
    expect(grossTotalsOf({ totalHtCents: 1, totalVatCents: 0, totalTtcCents: 1, vatBreakdown: [], depositDeduction: null })).toBeNull();
    expect(depositDeductionOf({ id: "d", invoice_number: null, issue_date: "2026-12-16", total_ht_cents: 1, total_vat_cents: 0, total_ttc_cents: 1, vat_breakdown: [] })).toBeNull();
  });
});
