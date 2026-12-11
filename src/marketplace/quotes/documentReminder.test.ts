import { describe, expect, it } from "vitest";
import { reminderFor } from "./documentReminder";
import type { DocumentView } from "./quoteViews";

const TODAY = "2026-12-11";
const quote = (patch: Partial<DocumentView> = {}) =>
  ({ kind: "quote", status: "sent", issueDate: "2026-12-01", validUntil: "2026-12-31", ...patch }) as DocumentView;
const invoice = (patch: Record<string, unknown> = {}, payment: Record<string, unknown> = {}, dueDate: string | null = "2026-12-01") =>
  ({
    kind: "invoice", status: "issued", totalTtcCents: 24000,
    payment: { status: "unpaid", amountPaidCents: 0, depositPaidCents: 0, ...payment },
    invoiceCompliance: { dueDate },
    ...patch,
  }) as unknown as DocumentView;

describe("relancer un devis", () => {
  it("après une semaine sans réponse, tant que le devis est valable", () => {
    expect(reminderFor(quote(), TODAY)).toEqual({ kind: "quote", validUntil: "2026-12-31" });
    expect(reminderFor(quote({ issueDate: "2026-12-04" }), TODAY)).not.toBeNull();
  });

  it("pas avant, ni une fois expiré, accepté ou encore en brouillon", () => {
    expect(reminderFor(quote({ issueDate: "2026-12-05" }), TODAY)).toBeNull();
    expect(reminderFor(quote({ validUntil: "2026-12-10" }), TODAY)).toBeNull();
    for (const status of ["draft", "accepted", "refused", "invoiced"]) expect(reminderFor(quote({ status }), TODAY), status).toBeNull();
  });
});

describe("relancer une facture", () => {
  it("une fois l'échéance passée, pour le montant qui reste dû", () => {
    expect(reminderFor(invoice(), TODAY)).toEqual({ kind: "invoice", dueDate: "2026-12-01", remainingCents: 24000 });
    expect(reminderFor(invoice({}, { status: "partial", amountPaidCents: 10000 }), TODAY)).toMatchObject({ remainingCents: 14000 });
    expect(reminderFor(invoice({}, { status: "deposit_paid", depositPaidCents: 7000 }), TODAY)).toMatchObject({ remainingCents: 17000 });
  });

  it("déduit les avoirs", () => {
    expect(reminderFor(invoice({ creditNotes: [{ totalTtcCents: 4000 }] }), TODAY)).toMatchObject({ remainingCents: 20000 });
    expect(reminderFor(invoice({ creditNotes: [{ totalTtcCents: 24000 }] }), TODAY)).toBeNull();
  });

  it("jamais le jour de l'échéance, sans échéance, payée ou en brouillon", () => {
    expect(reminderFor(invoice({}, {}, TODAY), TODAY)).toBeNull();
    expect(reminderFor(invoice({}, {}, null), TODAY)).toBeNull();
    expect(reminderFor(invoice({}, { status: "paid", amountPaidCents: 24000 }), TODAY)).toBeNull();
    expect(reminderFor(invoice({ status: "draft" }), TODAY)).toBeNull();
    expect(reminderFor(invoice({ status: "credited" }), TODAY)).toBeNull();
  });
});
