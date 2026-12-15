/**
 * « Devis et factures » : une liste, deux onglets, un bouton principal.
 */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { duplicateMyQuote, getMyInvoices, getMyQuotePdf, getMyQuotes } from "@/marketplace/services/binderQuotes.data.functions";
import { downloadPdf, euros, formatDateLong } from "@/marketplace/quotes/quoteFormat";
import type { QuoteStatus } from "@/marketplace/quotes/quoteStatus";
import type { DocumentSummary } from "@/marketplace/quotes/quoteViews";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorNote, PAYMENT_LABELS, PRIMARY_BUTTON, QuoteStatusBadge } from "./quoteUi";
import { INVOICES_KEY, QUOTES_KEY } from "./quoteQueryKeys";
import { LedgerPanel } from "./LedgerPanel";
import { receivablesOf } from "@/marketplace/quotes/receivables";
import { todayInParis } from "@/marketplace/quotes/quoteStatus";
import { awaitsPayment, isPaymentOverdue } from "@/marketplace/binders/todayAgenda";
import { BinderEmptyState, BinderPageHeader } from "../BinderPageUi";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
export function QuotesListPage({ initialTab = "quotes" }: { initialTab?: "quotes" | "invoices" }) {
  const t = useWorkshopText();
  const fetchQuotes = useServerFn(getMyQuotes);
  const fetchInvoices = useServerFn(getMyInvoices);
  const duplicate = useServerFn(duplicateMyQuote);
  const fetchPdf = useServerFn(getMyQuotePdf);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"quotes" | "invoices">(initialTab);
  const [query, setQuery] = useState("");
  const [quoteFilter, setQuoteFilter] = useState<"all" | "draft" | "sent" | "accepted" | "refused" | "invoiced">("all");
  const [invoiceFilter, setInvoiceFilter] = useState<"all" | "due" | "overdue">("all");
  const [actionError, setActionError] = useState(false);
  const copy = useMutation({
    mutationFn: (id: string) => duplicate({ data: { id } }),
    onSuccess: (quote) => { void queryClient.invalidateQueries({ queryKey: QUOTES_KEY }); void navigate({ to: "/atelier/devis/$quoteId/modifier", params: { quoteId: quote.id } }); },
    onError: () => setActionError(true),
  });
  const pdf = useMutation({
    mutationFn: async (id: string) => { const result = await fetchPdf({ data: { id } }); downloadPdf(result.filename, result.base64); },
    onError: () => setActionError(true),
  });
  const quotes = useQuery({ queryKey: QUOTES_KEY, queryFn: () => fetchQuotes() });
  const invoices = useQuery({ queryKey: INVOICES_KEY, queryFn: () => fetchInvoices() });
  const active = tab === "quotes" ? quotes : invoices;
  const filtered = Boolean(query.trim()) || (tab === "quotes" ? quoteFilter !== "all" : invoiceFilter !== "all");
  const today = todayInParis();
  const receivables = receivablesOf(invoices.data ?? [], today);
  const rows = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr-FR");
    return ((active.data ?? []) as DocumentSummary[]).filter((row) => {
      const matchesSearch = !needle || `${row.number} ${row.clientName} ${row.bookTitle ?? ""}`.toLocaleLowerCase("fr-FR").includes(needle);
      if (tab === "quotes") return matchesSearch && (quoteFilter === "all" || row.status === quoteFilter);
      if (invoiceFilter === "due") return matchesSearch && awaitsPayment(row);
      if (invoiceFilter === "overdue") return matchesSearch && isPaymentOverdue(row, today);
      return matchesSearch;
    });
  }, [active.data, query, quoteFilter, invoiceFilter, tab, today]);

  return (
    <div className="space-y-6">
      <BinderPageHeader eyebrow={t("Documents")} title={tab === "quotes" ? t("Devis") : t("Factures")} description={t("Le livre, les prestations et le chiffrage au même endroit.")} action={<Link to="/atelier/devis/nouveau" className={PRIMARY_BUTTON}>{t("Nouveau devis")}</Link>} />

      <div role="tablist" aria-label={t("Type de document")} className="flex gap-2 border-b border-border">
        {(
          [
            ["quotes", wt("Devis"), quotes.data?.length],
            ["invoices", wt("Factures"), invoices.data?.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            role="tab"
            type="button"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px min-h-11 border-b-2 px-4 text-sm font-medium ${tab === key ? "border-foreground" : "border-transparent text-muted-foreground"}`}
          >
            {t(label)}
            {count ? <span className="ml-2 text-xs text-muted-foreground">{count}</span> : null}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input aria-label={t("Rechercher un devis")} className="min-h-11 rounded-md border border-input bg-background px-3 text-sm sm:w-80" placeholder={t("Client, ouvrage ou numéro…")} value={query} onChange={(event) => setQuery(event.target.value)} />
        {tab === "quotes" && <div className="flex flex-wrap gap-1" aria-label={t("Filtrer les devis")}>
          {([['all', wt('Tous')], ['draft', wt('Brouillons')], ['sent', wt('Envoyés')], ['accepted', wt('Acceptés')], ['refused', wt('Refusés')], ['invoiced', wt('Facturés')]] as const).map(([value, label]) => (
            <button key={value} type="button" onClick={() => setQuoteFilter(value)} className={`min-h-9 rounded-full px-3 text-xs font-medium ${quoteFilter === value ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:bg-accent'}`}>{t(label)}</button>
          ))}
        </div>}
      </div>
      {tab === "invoices" && receivables.dueCount > 0 && (
        <section aria-label={t("À encaisser")} className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["due", wt("À encaisser"), receivables.dueCents, receivables.dueCount],
              ["overdue", wt("Dont en retard"), receivables.overdueCents, receivables.overdueCount],
            ] as const
          ).map(([key, label, cents, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={invoiceFilter === key}
              onClick={() => setInvoiceFilter((current) => (current === key ? "all" : key))}
              className={`border bg-[#fffdf8] px-4 py-3 text-left ${invoiceFilter === key ? "border-foreground" : "border-[#cfc5b6]"}`}
            >
              <span className="block text-xs font-medium text-muted-foreground">{t(label)}</span>
              <span className="block font-serif text-2xl tabular-nums">{euros(cents)}</span>
              <span className="block text-xs text-muted-foreground">{t("Factures : {n}", { n: count })}</span>
            </button>
          ))}
        </section>
      )}
      {actionError && <ErrorNote>{t("Cette action n'a pas abouti. Réessayez.")}</ErrorNote>}

      {active.isPending ? (
        <div role="status" aria-busy="true" className="space-y-3">
          <span className="sr-only">{t("Chargement…")}</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : active.error ? (
        <ErrorNote>{t("Impossible de charger la liste. Rechargez la page.")}</ErrorNote>
      ) : rows.length === 0 ? (
        <BinderEmptyState title={filtered ? t("Aucun document ne correspond") : tab === "quotes" ? t("Aucun devis pour le moment") : t("Aucune facture pour le moment")} description={filtered ? t("Modifiez la recherche ou les filtres.") : tab === "quotes" ? t("Choisissez le client, le livre et les prestations : le total se construit immédiatement.") : t("Une facture se crée depuis un devis accepté.")} action={!filtered && tab === "quotes" ? <Link to="/atelier/devis/nouveau" className={PRIMARY_BUTTON}>{t("Créer mon premier devis")}</Link> : undefined} />
      ) : (
        <ul className="divide-y divide-[#d8d0c4] border-y border-[#cfc5b6] bg-[#fffdf8]">
          {rows.map((row) => (
            <li key={row.id}>
              {row.kind === "quote" ? (
                <div className="px-4 py-3 sm:px-5">
                  <RowBody row={row} />
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm">
                    <Link className="underline" to="/atelier/devis/$quoteId" params={{ quoteId: row.id }}>{t("Ouvrir")}</Link>
                    {row.status === "draft" && <Link className="underline" to="/atelier/devis/$quoteId/modifier" params={{ quoteId: row.id }}>{t("Modifier")}</Link>}
                    <button type="button" className="underline disabled:opacity-50" disabled={copy.isPending} onClick={() => copy.mutate(row.id)}>{t("Dupliquer")}</button>
                    <button type="button" className="underline disabled:opacity-50" disabled={pdf.isPending} onClick={() => pdf.mutate(row.id)}>{t("PDF")}</button>
                  </div>
                </div>
              ) : (
                <Link to="/atelier/factures/$invoiceId" params={{ invoiceId: row.id }} className="block px-4 py-3 hover:bg-accent focus-visible:bg-accent focus-visible:outline-none sm:px-5">
                  <RowBody row={row} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {tab === "invoices" && <LedgerPanel />}
    </div>
  );
}

function RowBody({ row }: { row: DocumentSummary }) {
  const t = useWorkshopText();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {row.clientName}
          {row.bookTitle ? <span className="font-normal text-muted-foreground"> · {row.bookTitle}</span> : null}
        </p>
        <p className="text-xs text-muted-foreground">
          {row.invoiceKind === "deposit" ? `${t("Acompte")} · ` : ""}
          {row.number} · {formatDateLong(row.issueDate, t.locale)}
        </p>
      </div>
      {row.kind === "quote" ? (
        <QuoteStatusBadge status={row.status as QuoteStatus} validUntil={row.validUntil} />
      ) : (
        <span
          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${isPaymentOverdue(row, todayInParis()) ? "border-amber-300 bg-amber-50 text-amber-950" : "border-border bg-muted"}`}
        >
          {row.status === "draft"
            ? t("Brouillon")
            : isPaymentOverdue(row, todayInParis())
              ? t("En retard")
              : t(PAYMENT_LABELS[row.status as keyof typeof PAYMENT_LABELS] ?? "Émise")}
        </span>
      )}
      <p className="w-28 text-right font-serif text-lg tabular-nums">{euros(row.totalTtcCents)}</p>
    </div>
  );
}
