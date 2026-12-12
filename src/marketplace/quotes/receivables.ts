/**
 * Ce que l'atelier attend encore : le reste dû de ses factures émises, et la part dont
 * l'échéance est passée. Pur ; la même définition du retard que le tableau de bord.
 */
import { awaitsPayment, isPaymentOverdue } from "@/marketplace/binders/todayAgenda";
import type { DocumentSummary } from "./quoteViews";

export interface Receivables {
  dueCents: number;
  dueCount: number;
  overdueCents: number;
  overdueCount: number;
}

export function receivablesOf(invoices: readonly DocumentSummary[], today: string): Receivables {
  const totals: Receivables = { dueCents: 0, dueCount: 0, overdueCents: 0, overdueCount: 0 };
  for (const invoice of invoices) {
    if (!awaitsPayment(invoice)) continue;
    const remaining = invoice.remainingCents ?? invoice.totalTtcCents;
    if (remaining <= 0) continue;
    totals.dueCents += remaining;
    totals.dueCount += 1;
    if (isPaymentOverdue(invoice, today)) {
      totals.overdueCents += remaining;
      totals.overdueCount += 1;
    }
  }
  return totals;
}
