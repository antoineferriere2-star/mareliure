import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPublicQuote, getPublicQuotePdf, respondToPublicQuote } from "@/marketplace/services/quoteResponse.data.functions";
import { downloadPdf } from "@/marketplace/quotes/quoteFormat";
import { INTL_LOCALE, PUBLIC_QUOTE_COPY, publicQuoteLocale } from "@/marketplace/quotes/publicQuoteText";

/** `/devis/<lien>` — le client de l'atelier lit son devis et l'accepte ou le refuse, sans compte. */
export const Route = createFileRoute("/devis/$token")({
  validateSearch: (search: Record<string, unknown>) => ({ l: publicQuoteLocale(search.l) }),
  head: () => ({
    meta: [
      { title: "Devis" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PublicQuotePage,
});

const errorCode = (error: unknown): keyof typeof PUBLIC_QUOTE_COPY.fr.errors => {
  const message = error instanceof Error ? error.message : "";
  return (["quote_closed", "quote_expired", "agreement_required", "link_unavailable"] as const).find((code) => message.includes(code)) ?? "failed";
};

function PublicQuotePage() {
  const { token } = Route.useParams();
  const { l } = Route.useSearch();
  const copy = PUBLIC_QUOTE_COPY[l];
  const queryClient = useQueryClient();
  const load = useServerFn(getPublicQuote);
  const pdfFn = useServerFn(getPublicQuotePdf);
  const respond = useServerFn(respondToPublicQuote);
  const [name, setName] = useState("");
  const [refusing, setRefusing] = useState(false);
  const [read, setRead] = useState(false);
  const key = ["public-quote", token] as const;
  const quote = useQuery({ queryKey: key, queryFn: () => load({ data: { token } }), retry: false });
  const pdf = useMutation({ mutationFn: () => pdfFn({ data: { token } }), onSuccess: ({ filename, base64 }) => downloadPdf(filename, base64) });
  const answer = useMutation({
    mutationFn: (decision: "accepted" | "refused") => respond({ data: { token, decision, signerName: name, locale: l } }),
    onSuccess: (view) => queryClient.setQueryData(key, view),
  });

  const view = quote.data;
  const money = (cents: number) => new Intl.NumberFormat(INTL_LOCALE[l], { style: "currency", currency: view?.currency ?? "EUR" }).format(cents / 100);
  const day = (iso: string) => new Intl.DateTimeFormat(INTL_LOCALE[l], { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
  const nameOk = name.trim().length >= 2;

  return (
    <main lang={l} className="mx-auto max-w-2xl px-5 py-12 text-[#241a12]">
      {quote.isPending ? (
        <p role="status">{copy.loading}</p>
      ) : !view ? (
        <p role="alert">{copy.unavailable}</p>
      ) : (
        <>
          <h1 className="font-serif text-3xl">{copy.title(view.workshopName, view.number)}</h1>
          <p className="mt-2 text-sm text-[#5d5146]">{copy.for(view.clientName)}{view.bookTitle ? ` · ${view.bookTitle}` : ""}</p>
          <p className="text-sm text-[#5d5146]">{copy.validUntil(day(view.validUntil))}</p>

          <ul className="mt-8 divide-y divide-[#d8cfc2] border-y border-[#d8cfc2]">
            {view.items.map((item, index) => (
              <li key={index} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-semibold">{item.label}</p>
                  {item.description ? <p className="text-sm text-[#5d5146]">{item.description}</p> : null}
                  <p className="text-sm text-[#5d5146]">{copy.item.quantity} : {item.quantity}{item.unit ? ` ${item.unit}` : ""}</p>
                </div>
                <p className="shrink-0">{money(item.totalHtCents)}</p>
              </li>
            ))}
          </ul>

          <dl className="mt-4 space-y-1 text-right">
            {view.discountCents > 0 && <div className="flex justify-between"><dt>{copy.totals.discount}</dt><dd>−{money(view.discountCents)}</dd></div>}
            <div className="flex justify-between"><dt>{copy.totals.ht}</dt><dd>{money(view.totalHtCents)}</dd></div>
            <div className="flex justify-between"><dt>{copy.totals.vat}</dt><dd>{money(view.totalVatCents)}</dd></div>
            <div className="flex justify-between text-xl font-semibold"><dt>{copy.totals.ttc}</dt><dd>{money(view.totalTtcCents)}</dd></div>
            {view.depositCents > 0 && <div className="flex justify-between text-sm text-[#5d5146]"><dt>{copy.totals.deposit}</dt><dd>{money(view.depositCents)}</dd></div>}
          </dl>
          {view.vatMention ? <p className="mt-3 text-sm text-[#5d5146]">{view.vatMention}</p> : null}
          {view.paymentTerms ? <p className="mt-3 text-sm text-[#5d5146]">{view.paymentTerms}</p> : null}
          {view.notes ? <p className="mt-3 whitespace-pre-line text-sm text-[#5d5146]">{view.notes}</p> : null}

          <button type="button" className="mt-6 min-h-11 underline" disabled={pdf.isPending} onClick={() => pdf.mutate()}>{copy.pdf}</button>
          {pdf.isError && <p role="alert" className="mt-2 text-sm text-[#7a2230]">{copy.pdfFailed}</p>}

          <section className="mt-10 border-t border-[#d8cfc2] pt-8" aria-live="polite">
            {view.state === "accepted" || view.state === "refused" ? (
              <p role="status" className="text-lg">
                {view.response ? copy.state[view.state](view.response.signerName, day(view.response.respondedAt)) : null}
              </p>
            ) : view.state !== "open" ? (
              <p role="status">{copy.state[view.state]}</p>
            ) : (
              <div className="space-y-4">
                <label className="block">
                  <span className="font-semibold">{copy.nameLabel}</span>
                  <input className="mt-1 block min-h-11 w-full rounded border border-[#cfc5b6] bg-white px-3" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
                </label>
                <p className="text-sm text-[#5d5146]">{copy.nameHelp}</p>
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={read} onChange={(event) => setRead(event.target.checked)} />
                  <span>{copy.consent(view.number, money(view.totalTtcCents))}</span>
                </label>
                <div className="flex flex-wrap gap-3">
                  <button type="button" className="min-h-11 rounded bg-[#241a12] px-5 text-white disabled:opacity-50" disabled={!nameOk || !read || answer.isPending} onClick={() => answer.mutate("accepted")}>
                    {answer.isPending ? copy.sending : copy.accept}
                  </button>
                  {refusing ? (
                    <>
                      <button type="button" className="min-h-11 rounded border border-[#7a2230] px-5 text-[#7a2230] disabled:opacity-50" disabled={!nameOk || answer.isPending} onClick={() => answer.mutate("refused")}>{copy.confirmRefuse}</button>
                      <button type="button" className="min-h-11 px-3 underline" onClick={() => setRefusing(false)}>{copy.cancel}</button>
                    </>
                  ) : (
                    <button type="button" className="min-h-11 rounded border border-[#cfc5b6] px-5" onClick={() => setRefusing(true)}>{copy.refuse}</button>
                  )}
                </div>
                {answer.isError && <p role="alert" className="text-sm text-[#7a2230]">{copy.errors[errorCode(answer.error)]}</p>}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
