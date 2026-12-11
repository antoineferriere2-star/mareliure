import { describe, expect, it } from "vitest";
import { receivablesOf } from "./receivables";
import type { DocumentSummary } from "./quoteViews";

const invoice = (status: string, totalTtcCents: number, dueDate: string | null, remainingCents?: number) =>
  ({ kind: "invoice", id: status + totalTtcCents, status, totalTtcCents, dueDate, remainingCents }) as DocumentSummary;

describe("ce qu'il reste à encaisser", () => {
  it("additionne le reste dû, et isole le retard", () => {
    expect(
      receivablesOf(
        [
          invoice("unpaid", 24000, "2026-12-01"),
          invoice("partial", 50000, "2026-12-31", 20000),
          invoice("deposit_paid", 10000, null, 7000),
        ],
        "2026-12-11",
      ),
    ).toEqual({ dueCents: 51000, dueCount: 3, overdueCents: 24000, overdueCount: 1 });
  });

  it("ignore les brouillons, les factures soldées ou annulées par un avoir", () => {
    expect(
      receivablesOf(
        [invoice("draft", 1000, null), invoice("paid", 2000, "2026-01-01"), invoice("credited", 3000, "2026-01-01"), invoice("unpaid", 4000, "2026-01-01", 0)],
        "2026-12-11",
      ),
    ).toEqual({ dueCents: 0, dueCount: 0, overdueCents: 0, overdueCount: 0 });
  });
});
