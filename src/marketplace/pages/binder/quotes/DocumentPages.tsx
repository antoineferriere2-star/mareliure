/**
 * Le détail d'un devis et d'une facture : ce qui a été enregistré, le PDF, et la
 * prochaine action évidente — « Marquer comme accepté », puis préparer et
 * émettre une facture. Seule une facture émise est en lecture seule.
 */
import { OnlineInvoicePaymentPanel } from "./OnlineInvoicePaymentPanel";
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  convertMyQuoteToInvoice,
  createMyDepositInvoice,
  discardMyDepositInvoiceDraft,
  createMyFullCreditNote,
  createMyPartialCreditNote,
  duplicateMyQuote,
  getMyInvoice,
  getMyCreditNotePdf,
  getMyInvoicePdf,
  getMyQuote,
  getMyQuoteResponse,
  getMyQuotePdf,
  issueMyInvoice,
  setMyQuoteStatus,
  updateMyInvoiceDraft,
} from "@/marketplace/services/binderQuotes.data.functions";
import {
  allowedTransitions,
  canConvertToInvoice,
  isEditable,
  QUOTE_STATUS_LABELS,
  type QuoteStatus,
} from "@/marketplace/quotes/quoteStatus";
import { formatDimensions } from "@/marketplace/quotes/quoteLines";
import {
  downloadPdf,
  euros,
  formatDateLong,
  openPdf,
  parseServerError,
} from "@/marketplace/quotes/quoteFormat";
import { grossTotalsOf, type DocumentView } from "@/marketplace/quotes/quoteViews";
import type { InvoiceDraftInput } from "@/marketplace/invoices/invoiceCompliance";
import { countryOptions, isCountryCode, normalizeCountry } from "@/marketplace/invoices/countries";
import { isValidSiren } from "@/marketplace/invoices/siren";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CARD,
  ErrorNote,
  FIELD,
  Field,
  PAYMENT_LABELS,
  PRIMARY_BUTTON,
  QuoteStatusBadge,
  SECONDARY_BUTTON,
} from "./quoteUi";
import { SendDocumentPanel } from "./SendDocumentPanel";
import { reminderFor } from "@/marketplace/quotes/documentReminder";
import { todayInParis } from "@/marketplace/quotes/quoteStatus";
import { INVOICES_KEY, QUOTES_KEY } from "./quoteQueryKeys";
import {
  acceptOwnQuote,
  getOwnContract,
} from "@/marketplace/services/externalSettlement.data.functions";
import { ExternalSettlementPanel } from "./ExternalSettlementPanel";
import { AgreementIdentityPanel, ContractBlockerNotice } from "./AgreementPanels";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
const TRANSITION_LABELS: Partial<Record<QuoteStatus, string>> = {
  sent: wt("Marquer comme envoyé"),
  accepted: wt("Marquer comme accepté"),
  refused: wt("Marquer comme refusé"),
  expired: wt("Marquer comme expiré"),
};

function Loading() {
  const t = useWorkshopText();
  return (
    <div role="status" aria-busy="true" className="space-y-4">
      <span className="sr-only">{t("Chargement…")}</span>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Corps commun
// ---------------------------------------------------------------------------

function DocumentBody({ doc }: { doc: DocumentView }) {
  const t = useWorkshopText();
  const showVat = doc.vatRegime === "VAT_LIABLE";
  const gross = doc.kind === "invoice" ? grossTotalsOf(doc) : null;
  const dims = formatDimensions({
    heightMm: doc.book.heightMm,
    widthMm: doc.book.widthMm,
    spineMm: doc.book.spineMm,
  });
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <section aria-labelledby="doc-client" className={CARD}>
          <h2
            id="doc-client"
            className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {t("Client")}
          </h2>
          <p className="mt-2 font-medium">{doc.client.name}</p>
          <p className="text-sm text-muted-foreground">
            {[
              doc.client.addressLine1,
              [doc.client.postalCode, doc.client.city].filter(Boolean).join(" "),
              doc.client.email,
              doc.client.phone,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </section>
        <section aria-labelledby="doc-book" className={CARD}>
          <h2
            id="doc-book"
            className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {t("Ouvrage")}
          </h2>
          <p className="mt-2 font-medium">{doc.book.title || "—"}</p>
          <p className="text-sm text-muted-foreground">
            {[doc.book.author, dims].filter(Boolean).join(" · ")}
          </p>
          {doc.book.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{doc.book.notes}</p>}
        </section>
      </div>

      <section aria-labelledby="doc-lines" className={CARD}>
        <h2 id="doc-lines" className="font-serif text-lg">
          {t("Prestations")}
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">{t("Désignation")}</th>
                <th className="py-2 text-right font-medium">{t("Qté")}</th>
                <th className="py-2 text-right font-medium">{t("Prix HT")}</th>
                {showVat && <th className="py-2 text-right font-medium">{t("TVA")}</th>}
                <th className="py-2 text-right font-medium">{t("Total HT")}</th>
              </tr>
            </thead>
            {doc.blocks.map((block) => (
              <tbody key={block.key}>
                <tr className="border-b border-[#cfc5b6] bg-[#f8f4ed]">
                  <th colSpan={showVat ? 5 : 4} className="px-2 py-2 text-left">
                    <span className="font-serif text-base">{block.label}</span>
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {t(block.bookCount > 1 ? "{n} livres" : "{n} livre", { n: block.bookCount })}
                      {formatDimensions(block) ? ` · ${formatDimensions(block)}` : ""}
                    </span>
                  </th>
                </tr>
                {doc.items
                  .filter((item) => item.blockKey === block.key)
                  .map((item) => (
                    <tr key={item.position} className="border-b border-border/60 align-top">
                      <td className="py-2 pr-3">
                        <span className="font-medium">{item.label}</span>
                        {item.description &&
                          !/^(Référentiel\s+\S+\s+·\s+\S+|Tarif de base Ma Reliure)$/i.test(
                            item.description.trim(),
                          ) && (
                            <span className="block text-xs text-muted-foreground">
                              {item.description}
                            </span>
                          )}
                        {item.photos.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {item.photos.map((photo) => (
                              <figure
                                key={photo.id}
                                className="w-28 overflow-hidden rounded border bg-white"
                              >
                                <img
                                  src={photo.url}
                                  alt={photo.caption || t("Exemple pour {label}", { label: item.label })}
                                  className="aspect-[4/3] w-full object-cover"
                                />
                                {photo.caption && (
                                  <figcaption className="p-1 text-[0.65rem] text-muted-foreground">
                                    {photo.caption}
                                  </figcaption>
                                )}
                              </figure>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {String(item.quantity * block.bookCount).replace(".", ",")}
                        {item.unit ? ` ${item.unit}` : ""}
                      </td>
                      <td className="py-2 text-right tabular-nums">{euros(item.unitPriceCents)}</td>
                      {showVat && (
                        <td className="py-2 text-right tabular-nums">
                          {String(item.vatRateBps / 100).replace(".", ",")} %
                        </td>
                      )}
                      <td className="py-2 text-right tabular-nums">{euros(item.totalHtCents)}</td>
                    </tr>
                  ))}
              </tbody>
            ))}
          </table>
        </div>

        <dl className="ml-auto mt-4 max-w-xs space-y-1.5 text-sm">
          {doc.discountCents > 0 && (
            <>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("Sous-total HT")}</dt>
                <dd className="tabular-nums">{euros(doc.subtotalCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("Remise")}</dt>
                <dd className="tabular-nums">− {euros(doc.discountCents)}</dd>
              </div>
            </>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{t("Total HT")}</dt>
            <dd className="tabular-nums">{euros(gross?.totalHtCents ?? doc.totalHtCents)}</dd>
          </div>
          {showVat &&
            (gross?.vatBreakdown ?? doc.vatBreakdown)
              .filter((g) => g.baseHtCents > 0)
              .map((g) => (
                <div key={g.vatRateBps} className="flex justify-between">
                  <dt className="text-muted-foreground">
                    {t("TVA")}{" "}{String(g.vatRateBps / 100).replace(".", ",")} %
                  </dt>
                  <dd className="tabular-nums">{euros(g.vatCents)}</dd>
                </div>
              ))}
          {gross && doc.depositDeduction ? (
            <>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{showVat ? t("Total TTC") : t("Total")}</dt>
                <dd className="tabular-nums">{euros(gross.totalTtcCents)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {t("Acompte facturé {number} du {date}", { number: doc.depositDeduction.number, date: formatDateLong(doc.depositDeduction.issueDate, t.locale) })}
                </dt>
                <dd className="whitespace-nowrap tabular-nums">− {euros(doc.depositDeduction.totalTtcCents)}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <dt>{t("Net à payer")}</dt>
                <dd className="tabular-nums">{euros(doc.totalTtcCents)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>{showVat ? t("Total TTC") : t("Total à payer")}</dt>
              <dd className="tabular-nums">{euros(doc.totalTtcCents)}</dd>
            </div>
          )}
          {/* L'acompte demandé est une condition du devis ; sur une facture, il a sa facture d'acompte. */}
          {doc.kind === "quote" && doc.depositCents > 0 && (
            <>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("Acompte demandé")}</dt>
                <dd className="tabular-nums">{euros(doc.depositCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t("Solde")}</dt>
                <dd className="tabular-nums">{euros(doc.balanceCents)}</dd>
              </div>
            </>
          )}
        </dl>
        {doc.vatMention && <p className="mt-4 text-sm">{doc.vatMention}</p>}
      </section>
    </div>
  );
}

function PdfActions({
  fetchPdf,
  id,
  credit = false,
}: {
  credit?: boolean;
  fetchPdf: (args: { data: { id: string } }) => Promise<{ filename: string; base64: string }>;
  id: string;
}) {
  const t = useWorkshopText();
  const [failed, setFailed] = useState(false);
  const pdf = useMutation({
    mutationFn: async (mode: "download" | "print") => {
      const { filename, base64 } = await fetchPdf({ data: { id } });
      if (mode === "download") downloadPdf(filename, base64);
      else openPdf(base64);
    },
    onMutate: () => setFailed(false),
    onError: () => setFailed(true),
  });
  return (
    <>
      <button
        type="button"
        className={SECONDARY_BUTTON}
        disabled={pdf.isPending}
        onClick={() => pdf.mutate("download")}
      >
        {pdf.isPending ? t("Préparation…") : credit ? t("Télécharger l’avoir PDF") : t("Télécharger le PDF")}
      </button>
      <button
        type="button"
        className={SECONDARY_BUTTON}
        disabled={pdf.isPending}
        onClick={() => pdf.mutate("print")}
      >
        {credit ? t("Imprimer l’avoir") : t("Imprimer")}
      </button>
      {failed && <ErrorNote>{t("Le PDF n'a pas pu être généré. Réessayez.")}</ErrorNote>}
    </>
  );
}

// ---------------------------------------------------------------------------
// Devis
// ---------------------------------------------------------------------------

export function QuoteDetailPage({ quoteId }: { quoteId: string }) {
  const t = useWorkshopText();
  const fetchContract = useServerFn(getOwnContract);
  const acceptExternal = useServerFn(acceptOwnQuote);
  const [acceptanceEvidence, setAcceptanceEvidence] = useState("");
  const contract = useQuery({
    queryKey: ["own-contract", quoteId],
    queryFn: () => fetchContract({ data: { id: quoteId } }),
  });
  const fetchQuote = useServerFn(getMyQuote);
  const fetchResponse = useServerFn(getMyQuoteResponse);
  const fetchPdf = useServerFn(getMyQuotePdf);
  const setStatus = useServerFn(setMyQuoteStatus);
  const convert = useServerFn(convertMyQuoteToInvoice);
  const createDeposit = useServerFn(createMyDepositInvoice);
  const duplicate = useServerFn(duplicateMyQuote);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [missing, setMissing] = useState<string[]>([]);
  const [actionError, setActionError] = useState(false);
  const [agreementRequired, setAgreementRequired] = useState(false);
  const [depositPending, setDepositPending] = useState(false);

  const quote = useQuery({
    queryKey: [...QUOTES_KEY, quoteId] as const,
    queryFn: () => fetchQuote({ data: { id: quoteId } }),
  });

  const onlineResponse = useQuery({
    queryKey: ["quote-online-response", quoteId] as const,
    queryFn: () => fetchResponse({ data: { id: quoteId } }),
    enabled: quote.data?.status === "accepted" || quote.data?.status === "refused" || quote.data?.status === "invoiced",
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: QUOTES_KEY }),
      queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
      queryClient.invalidateQueries({ queryKey: ["own-contract", quoteId] }),
    ]);

  const status = useMutation({
    mutationFn: async (to: QuoteStatus) => {
      if (to === "accepted" && contract.data?.eligible) {
        await acceptExternal({
          data: { id: quoteId, evidence: acceptanceEvidence, revision: contract.data.revision },
        });
        return;
      }
      await setStatus({ data: { id: quoteId, status: to } });
    },
    onMutate: () => {
      setActionError(false);
      setAgreementRequired(false);
    },
    onSuccess: refresh,
    onError: async (error) => {
      if (parseServerError(error).code === "agreement_required") {
        setAgreementRequired(true);
        await refresh();
      } else setActionError(true);
    },
  });
  const toInvoice = useMutation({
    mutationFn: () => convert({ data: { id: quoteId } }),
    onMutate: () => {
      setActionError(false);
      setDepositPending(false);
      setMissing([]);
    },
    onSuccess: async (invoice) => {
      await refresh();
      // Le relieur voit tout de suite la facture qu'il vient de créer.
      void navigate({ to: "/atelier/factures/$invoiceId", params: { invoiceId: invoice.id } });
    },
    onError: (error) => {
      const parsed = parseServerError(error);
      if (parsed.code === "profile_incomplete") setMissing(parsed.missing);
      else if (parsed.code === "deposit_invoice_pending") setDepositPending(true);
      else setActionError(true);
    },
  });
  const toDeposit = useMutation({
    mutationFn: () => createDeposit({ data: { id: quoteId } }),
    onMutate: () => {
      setActionError(false);
      setDepositPending(false);
      setMissing([]);
    },
    onSuccess: async (invoice) => {
      await refresh();
      void navigate({ to: "/atelier/factures/$invoiceId", params: { invoiceId: invoice.id } });
    },
    onError: (error) => {
      const parsed = parseServerError(error);
      if (parsed.code === "profile_incomplete") setMissing(parsed.missing);
      else setActionError(true);
    },
  });
  const copy = useMutation({
    mutationFn: () => duplicate({ data: { id: quoteId } }),
    onSuccess: async (draft) => {
      await refresh();
      void navigate({ to: "/atelier/devis/$quoteId/modifier", params: { quoteId: draft.id } });
    },
    onError: () => setActionError(true),
  });

  if (quote.isPending) return <Loading />;
  if (quote.error || !quote.data) return <ErrorNote>{t("Devis introuvable.")}</ErrorNote>;
  const doc = quote.data;
  const current = doc.status as QuoteStatus;
  const busy = status.isPending || toInvoice.isPending || toDeposit.isPending;
  // Facture d'acompte possible : devis accepté qui prévoit un acompte, sans facture d'acompte ni de solde.
  const canInvoiceDeposit =
    canConvertToInvoice(current) && doc.depositCents > 0 && !doc.linkedDepositInvoiceId && !doc.linkedInvoiceId;

  return (
    <div className="space-y-5">
      <Link to="/atelier/devis" className="text-sm text-muted-foreground underline">
        {t("← Devis et factures")}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl">{t("Devis")}{" "}{doc.number}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDateLong(doc.issueDate, t.locale)}
            {doc.validUntil ? t(" · valable jusqu'au {date}", { date: formatDateLong(doc.validUntil, t.locale) }) : ""}
          </p>
        </div>
        <QuoteStatusBadge status={current} validUntil={doc.validUntil} />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {canInvoiceDeposit && (
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={busy}
            onClick={() => toDeposit.mutate()}
          >
            {toDeposit.isPending
              ? t("Préparation de la facture d'acompte…")
              : t("Facturer l'acompte ({amount})", { amount: euros(doc.depositCents) })}
          </button>
        )}
        {canConvertToInvoice(current) && (
          <button
            type="button"
            className={canInvoiceDeposit ? SECONDARY_BUTTON : PRIMARY_BUTTON}
            disabled={busy}
            onClick={() => toInvoice.mutate()}
          >
            {toInvoice.isPending
              ? t("Préparation de la facture…")
              : doc.linkedDepositInvoiceId
                ? t("Préparer la facture de solde")
                : t("Préparer la facture")}
          </button>
        )}
        {isEditable(current) && (
          <Link
            to="/atelier/devis/$quoteId/modifier"
            params={{ quoteId: doc.id }}
            className={SECONDARY_BUTTON}
          >
            {t("Modifier")}
          </Link>
        )}
        <button
          type="button"
          className={SECONDARY_BUTTON}
          disabled={copy.isPending}
          onClick={() => copy.mutate()}
        >
          {t("Dupliquer")}
        </button>
        <PdfActions fetchPdf={fetchPdf} id={doc.id} />
      </div>

      {doc.linkedDepositInvoiceId && (
        <p className="rounded-md border border-border bg-card px-4 py-3 text-sm">
          {t("Facture d'acompte :")}{" "}
          <Link
            to="/atelier/factures/$invoiceId"
            params={{ invoiceId: doc.linkedDepositInvoiceId }}
            className="font-medium underline"
          >
            {doc.linkedDepositInvoiceNumber ?? t("brouillon à émettre")}
          </Link>
          {doc.linkedDepositInvoiceNumber && !doc.linkedInvoiceId ? t(". Elle sera déduite de la facture de solde.") : "."}
        </p>
      )}
      {depositPending && (
        <ErrorNote>
          {t("Une facture d'acompte est en brouillon pour ce devis. Émettez-la ou supprimez-la avant de créer la facture de solde.")}
        </ErrorNote>
      )}
      {doc.linkedInvoiceId && (
        <p className="rounded-md border border-border bg-card px-4 py-3 text-sm">
          {t("Ce devis a été facturé :")}{" "}
          <Link
            to="/atelier/factures/$invoiceId"
            params={{ invoiceId: doc.linkedInvoiceId }}
            className="font-medium underline"
          >
            {t("facture")}{" "}{doc.linkedInvoiceNumber}
          </Link>
          .
        </p>
      )}

      {missing.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm"
        >
          <p className="font-medium">
            {t("Pour émettre une facture, complétez votre identité :")}{" "}{missing.join(", ").toLowerCase()}.
          </p>
          <Link to="/atelier/tarifs" className="mt-1 inline-block underline">
            {t("Compléter mon profil")}
          </Link>
        </div>
      )}
      {agreementRequired && (
        <ErrorNote>
          {t("Ce devis client propre s'accepte uniquement par l'accord référencé du client. Suivez les indications de la section « Suivi ».")}
        </ErrorNote>
      )}
      {actionError && (
        <ErrorNote>
          {t("Cette action n'a pas été enregistrée. Le devis ou ses conditions ont pu changer : rechargez la page avant de poursuivre. Un accord accepté ne peut pas être remplacé par un refus.")}
        </ErrorNote>
      )}

      {onlineResponse.data && (
        <p role="status" className="text-sm font-semibold">
          {onlineResponse.data.decision === "accepted"
            ? t("Accepté en ligne par {name} le {date}.", { name: onlineResponse.data.signerName, date: formatDateLong(onlineResponse.data.respondedAt.slice(0, 10), t.locale) })
            : t("Refusé en ligne par {name} le {date}.", { name: onlineResponse.data.signerName, date: formatDateLong(onlineResponse.data.respondedAt.slice(0, 10), t.locale) })}
        </p>
      )}

      {(current === "accepted" || current === "invoiced") && (
        <p className="text-sm text-muted-foreground">
          {t("L'accord accepté est conservé. Pour une annulation, conservez l'échange avec le client ; si une facture a été émise, utilisez son avoir. Aucun remboursement bancaire n'est déclenché ici.")}
        </p>
      )}

      <DocumentBody doc={doc} />

      {(current === "draft" || current === "sent" || current === "accepted") && (
        <SendDocumentPanel kind="quote" id={doc.id} clientEmail={doc.client.email} reminder={reminderFor(doc, todayInParis()) !== null} onSent={refresh} />
      )}

      {allowedTransitions(current).length > 0 && (
        <section aria-labelledby="doc-status" className={CARD}>
          <h2
            id="doc-status"
            className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {t("Suivi")}
          </h2>
          {contract.error && (
            <p role="alert" className="mt-2 text-sm">
              {t("Les conditions de règlement sont indisponibles. Rechargez avant d'enregistrer un accord.")}
            </p>
          )}
          {contract.data?.eligible && current === "sent" && (
            <div className="mt-3 space-y-2 text-sm">
              <p>
                {t("Votre atelier vend et facture les travaux pour")}{" "}
                {new Intl.NumberFormat(t.locale, {
                  style: "currency",
                  currency: contract.data.currency,
                }).format(contract.data.totalCents / 100)}{" "}
                {t("TTC. Le client règle directement votre atelier. Aucun paiement par carte n'est activé ici.")}
              </p>
              <p>
                {t("Enregistrez uniquement un accord client déjà obtenu sur ce devis. Conservez l'e-mail ou le devis signé ; cette déclaration n'est pas une signature électronique.")}
              </p>
              <Field label={t("Référence de l'accord client")} htmlFor="acceptance-evidence">
                <input
                  id="acceptance-evidence"
                  className={FIELD}
                  maxLength={500}
                  value={acceptanceEvidence}
                  onChange={(e) => setAcceptanceEvidence(e.target.value)}
                />
              </Field>
            </div>
          )}
          {contract.data?.agreementRequired && !contract.data.eligible && contract.data.blocker && (
            <ContractBlockerNotice
              blocker={contract.data.blocker}
              onDuplicate={() => copy.mutate()}
              duplicating={copy.isPending}
            />
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {allowedTransitions(current)
              .filter(
                (to) =>
                  !(
                    to === "accepted" &&
                    contract.data?.agreementRequired &&
                    !contract.data.eligible
                  ),
              )
              .map((to) => (
                <button
                  key={to}
                  type="button"
                  className={SECONDARY_BUTTON}
                  disabled={
                    busy ||
                    (to === "accepted" &&
                      (contract.isPending ||
                        !!contract.error ||
                        (contract.data?.eligible && acceptanceEvidence.trim().length < 8)))
                  }
                  onClick={() => status.mutate(to)}
                >
                  {t(TRANSITION_LABELS[to] ?? QUOTE_STATUS_LABELS[to])}
                </button>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Facture
// ---------------------------------------------------------------------------

const valueOrNull = (value: string) => value.trim() || null;

/** Ancienne saisie libre (« France ») ramenée au code ; ce qui n'est pas un code reste à choisir. */
const countryCodeOrNull = (value: string | null) => {
  const code = normalizeCountry(value);
  return code && isCountryCode(code) ? code : null;
};
const COUNTRY_OPTIONS = countryOptions();

function InvoiceDraftEditor({ doc }: { doc: DocumentView }) {
  const t = useWorkshopText();
  const updateDraft = useServerFn(updateMyInvoiceDraft);
  const issue = useServerFn(issueMyInvoice);
  const queryClient = useQueryClient();
  const compliance = doc.invoiceCompliance!;
  // Pas de date d'émission ici : la facture prend la date du jour au moment où elle est émise.
  const [draft, setDraft] = useState<InvoiceDraftInput>({
    serviceDate: compliance.serviceDate,
    dueDate: compliance.dueDate,
    operationNature: compliance.operationNature,
    clientType: compliance.clientType,
    clientName: doc.client.name,
    clientLegalName: compliance.clientLegalName,
    clientEmail: doc.client.email,
    clientPhone: doc.client.phone,
    clientAddressLine1: doc.client.addressLine1,
    clientPostalCode: doc.client.postalCode,
    clientCity: doc.client.city,
    clientCountry: countryCodeOrNull(doc.client.country),
    // L'adresse de facturation part de celle du client ; l'atelier la corrige si elle diffère.
    clientBillingAddressLine1: compliance.billingAddressLine1 ?? doc.client.addressLine1,
    clientBillingPostalCode: compliance.billingPostalCode ?? doc.client.postalCode,
    clientBillingCity: compliance.billingCity ?? doc.client.city,
    clientBillingCountry:
      countryCodeOrNull(compliance.billingCountry) ?? countryCodeOrNull(doc.client.country) ?? "FR",
    clientSiren: compliance.clientSiren,
    clientVatNumber: compliance.clientVatNumber,
    clientPurchaseOrderNumber: compliance.purchaseOrderNumber,
    clientPublicServiceCode: compliance.publicServiceCode,
    clientPublicCommitmentNumber: compliance.publicCommitmentNumber,
    deliveryAddressLine1: compliance.deliveryAddressLine1,
    deliveryPostalCode: compliance.deliveryPostalCode,
    deliveryCity: compliance.deliveryCity,
    deliveryCountry: countryCodeOrNull(compliance.deliveryCountry),
    paymentTerms: doc.paymentTerms,
    earlyPaymentDiscountTerms: compliance.earlyPaymentDiscountTerms,
    latePenaltyTerms: compliance.latePenaltyTerms,
    notes: doc.notes,
  });
  const [saved, setSaved] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [sellerBlocked, setSellerBlocked] = useState(false);
  const set = (patch: Partial<InvoiceDraftInput>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const text = (key: keyof InvoiceDraftInput) => String(draft[key] ?? "");
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [...INVOICES_KEY, doc.id] }),
      queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
      queryClient.invalidateQueries({ queryKey: QUOTES_KEY }),
    ]);

  const save = useMutation({
    mutationFn: () => updateDraft({ data: { id: doc.id, draft } }),
    onMutate: () => {
      setSaved(false);
      setFailed(false);
    },
    onSuccess: async () => {
      await refresh();
      setSaved(true);
    },
    onError: () => setFailed(true),
  });
  const emit = useMutation({
    mutationFn: async () => {
      await updateDraft({ data: { id: doc.id, draft } });
      return issue({ data: { id: doc.id } });
    },
    onMutate: () => {
      setMissing([]);
      setFailed(false);
      setSellerBlocked(false);
    },
    onSuccess: refresh,
    onError: async (error) => {
      const parsed = parseServerError(error);
      if (parsed.code === "profile_incomplete") setMissing(parsed.missing);
      else if (
        parsed.code === "seller_identity_completion_required" ||
        parsed.code === "seller_changed"
      ) {
        setSellerBlocked(true);
        await queryClient.invalidateQueries({
          queryKey: ["agreement-identity", doc.linkedQuoteId],
        });
      } else if (draft.clientSiren && !isValidSiren(draft.clientSiren)) {
        setMissing([t("SIREN du client invalide : vérifiez les 9 chiffres.")]);
      } else setFailed(true);
    },
  });
  const countryField = (
    key: "clientBillingCountry" | "deliveryCountry",
    label: string,
    allowEmpty: boolean,
  ) => (
    <Field label={label} htmlFor={`invoice-${key}`}>
      <select
        id={`invoice-${key}`}
        className={FIELD}
        value={draft[key] ?? ""}
        onChange={(event) => set({ [key]: event.target.value || null } as Partial<InvoiceDraftInput>)}
      >
        {allowEmpty && <option value="">{t("Identique / non précisé")}</option>}
        {COUNTRY_OPTIONS.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
      </select>
    </Field>
  );
  const sirenRequired =
    draft.clientType === "public_entity" ||
    (draft.clientType === "business" && (draft.clientBillingCountry ?? "FR") === "FR");
  const sirenInvalid = Boolean(draft.clientSiren) && !isValidSiren(draft.clientSiren);
  const field = (key: keyof InvoiceDraftInput, label: string, type = "text") => (
    <Field label={label} htmlFor={`invoice-${String(key)}`}>
      <input
        id={`invoice-${String(key)}`}
        type={type}
        className={FIELD}
        value={text(key)}
        onChange={(event) =>
          set({ [key]: valueOrNull(event.target.value) } as Partial<InvoiceDraftInput>)
        }
      />
    </Field>
  );

  return (
    <form
      className={`${CARD} space-y-5`}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div>
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-[#7a2230]">
          {t("Brouillon")}
        </p>
        <h2 className="mt-1 font-serif text-xl">{t("Vérifier avant émission")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Le numéro définitif et la date d'émission (celle du jour) sont attribués uniquement à l'émission. Les informations sont alors figées et ne peuvent plus être modifiées ; une correction passe par un avoir.")}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {field("serviceDate", t("Date de prestation"), "date")}
        {field("dueDate", t("Date d'échéance"), "date")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Type de client")} htmlFor="invoice-client-type">
          <select
            id="invoice-client-type"
            className={FIELD}
            value={draft.clientType ?? ""}
            onChange={(event) =>
              set({ clientType: (event.target.value || null) as InvoiceDraftInput["clientType"] })
            }
          >
            <option value="">{t("À renseigner")}</option>
            <option value="individual">{t("Particulier")}</option>
            <option value="business">{t("Professionnel")}</option>
            <option value="public_entity">{t("Public")}</option>
          </select>
        </Field>
        <Field label={t("Nature de l'opération")} htmlFor="invoice-operation-nature">
          <select
            id="invoice-operation-nature"
            className={FIELD}
            value={draft.operationNature ?? ""}
            onChange={(event) =>
              set({
                operationNature: (event.target.value ||
                  null) as InvoiceDraftInput["operationNature"],
              })
            }
          >
            <option value="">{t("À renseigner")}</option>
            <option value="services">{t("Prestation de services")}</option>
            <option value="goods">{t("Livraison de biens")}</option>
            <option value="mixed">{t("Mixte (biens et services)")}</option>
          </select>
        </Field>
        {field("clientName", t("Nom du client"))}
        {draft.clientType !== "individual" &&
          field(
            "clientLegalName",
            draft.clientType === "public_entity" ? t("Nom de l'entité publique") : t("Raison sociale"),
          )}
        {draft.clientType !== "individual" && (
          <div>
            {field("clientSiren", sirenRequired ? t("SIREN client") : t("SIREN client (facultatif)"))}
            {sirenInvalid && (
              <p className="mt-1 text-xs text-[#7a2230]">
                {t("Ce SIREN ne passe pas le contrôle de la clé : vérifiez les 9 chiffres.")}
              </p>
            )}
          </div>
        )}
        {draft.clientType !== "individual" && field("clientVatNumber", t("Numéro de TVA client"))}
        {draft.clientType !== "individual" &&
          field("clientPurchaseOrderNumber", t("Bon de commande (facultatif)"))}
        {draft.clientType === "public_entity" && field("clientPublicServiceCode", t("Code service"))}
        {draft.clientType === "public_entity" &&
          field("clientPublicCommitmentNumber", t("Numéro d'engagement"))}
        {field("clientBillingAddressLine1", t("Adresse de facturation"))}
        {field("clientBillingPostalCode", t("Code postal de facturation"))}
        {field("clientBillingCity", t("Ville de facturation"))}
        {countryField("clientBillingCountry", t("Pays de facturation"), false)}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          {t("Adresse de livraison différente")}
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {field("deliveryAddressLine1", t("Adresse de livraison"))}
          {field("deliveryPostalCode", t("Code postal"))}
          {field("deliveryCity", t("Ville"))}
          {countryField("deliveryCountry", t("Pays"), true)}
        </div>
      </details>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Conditions de paiement")} htmlFor="invoice-payment">
          <textarea
            id="invoice-payment"
            rows={2}
            className={`${FIELD} h-auto py-2`}
            value={text("paymentTerms")}
            onChange={(event) => set({ paymentTerms: valueOrNull(event.target.value) })}
          />
        </Field>
        <Field label={t("Conditions d'escompte")} htmlFor="invoice-discount">
          <textarea
            id="invoice-discount"
            rows={2}
            className={`${FIELD} h-auto py-2`}
            value={text("earlyPaymentDiscountTerms")}
            onChange={(event) =>
              set({ earlyPaymentDiscountTerms: valueOrNull(event.target.value) })
            }
          />
        </Field>
        <Field label={t("Pénalités de retard")} htmlFor="invoice-penalties">
          <textarea
            id="invoice-penalties"
            rows={2}
            className={`${FIELD} h-auto py-2`}
            value={text("latePenaltyTerms")}
            onChange={(event) => set({ latePenaltyTerms: valueOrNull(event.target.value) })}
          />
        </Field>
        <Field label={t("Notes visibles")} htmlFor="invoice-notes">
          <textarea
            id="invoice-notes"
            rows={2}
            className={`${FIELD} h-auto py-2`}
            value={text("notes")}
            onChange={(event) => set({ notes: valueOrNull(event.target.value) })}
          />
        </Field>
      </div>
      {missing.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm"
        >
          <p className="font-semibold">{t("Impossible d'émettre la facture :")}</p>
          <ul className="mt-2 list-disc pl-5">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {missing.some((item) => item.includes("atelier")) && (
            <Link to="/atelier/tarifs" className="mt-2 inline-block underline">
              {t("Compléter le profil atelier")}
            </Link>
          )}
        </div>
      )}
      {sellerBlocked && (
        <ErrorNote>
          {t("Facture non émise : l'identité du vendeur ne correspond pas à l'accord du client. Voir l'encadré « Identité du vendeur » ci-dessus.")}
        </ErrorNote>
      )}
      {failed && (
        <ErrorNote>{t("L'action n'a pas pu aboutir. Rechargez la page et réessayez.")}</ErrorNote>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className={SECONDARY_BUTTON}
          disabled={save.isPending || emit.isPending}
        >
          {save.isPending ? t("Enregistrement…") : t("Enregistrer le brouillon")}
        </button>
        <button
          type="button"
          className={PRIMARY_BUTTON}
          disabled={save.isPending || emit.isPending}
          onClick={() => emit.mutate()}
        >
          {emit.isPending ? t("Émission…") : t("Émettre la facture")}
        </button>
        {saved && (
          <span role="status" className="text-sm text-emerald-700">
            {t("Brouillon enregistré ✓")}
          </span>
        )}
      </div>
    </form>
  );
}

export function InvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const t = useWorkshopText();
  const fetchInvoice = useServerFn(getMyInvoice);
  const fetchPdf = useServerFn(getMyInvoicePdf);
  const fetchCreditPdf = useServerFn(getMyCreditNotePdf);
  const createCreditNote = useServerFn(createMyFullCreditNote);
  const createPartial = useServerFn(createMyPartialCreditNote);
  const discardDeposit = useServerFn(discardMyDepositInvoiceDraft);
  const navigate = useNavigate();
  const [partialAmounts, setPartialAmounts] = useState<Record<number, string>>({});
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const queryClient = useQueryClient();
  const [creditReason, setCreditReason] = useState("");
  const [creditError, setCreditError] = useState(false);
  const invoice = useQuery({
    queryKey: [...INVOICES_KEY, invoiceId] as const,
    queryFn: () => fetchInvoice({ data: { id: invoiceId } }),
  });
  const credit = useMutation({
    mutationFn: () => createCreditNote({ data: { id: invoiceId, reason: creditReason } }),
    onMutate: () => setCreditError(false),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: [...INVOICES_KEY, invoiceId] }),
        queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
      ]),
    onError: () => setCreditError(true),
  });

  const partial = useMutation({
    mutationFn: () =>
      createPartial({
        data: {
          id: invoiceId,
          requestId,
          reason: creditReason,
          lines: Object.entries(partialAmounts)
            .map(([position, amount]) => ({
              position: Number(position),
              htCents: Math.round(Number(amount.replace(",", ".")) * 100),
            }))
            .filter((line) => line.htCents > 0),
        },
      }),
    onSuccess: async () => {
      setPartialAmounts({});
      setRequestId(crypto.randomUUID());
      await queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
    },
  });
  const discard = useMutation({
    mutationFn: () => discardDeposit({ data: { id: invoiceId } }),
    onSuccess: async ({ quoteId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: INVOICES_KEY }),
        queryClient.invalidateQueries({ queryKey: QUOTES_KEY }),
      ]);
      void navigate({ to: "/atelier/devis/$quoteId", params: { quoteId } });
    },
  });
  if (invoice.isPending) return <Loading />;
  if (invoice.error || !invoice.data) return <ErrorNote>{t("Facture introuvable.")}</ErrorNote>;
  const doc = invoice.data;
  const isDeposit = doc.invoiceKind === "deposit";

  return (
    <div className="space-y-5">
      <Link to="/atelier/devis" className="text-sm text-muted-foreground underline">
        {t("← Devis et factures")}
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl">
            {isDeposit
              ? doc.status === "draft"
                ? t("Facture d'acompte en préparation")
                : t("Facture d'acompte {number}", { number: doc.number })
              : doc.status === "draft"
                ? t("Facture en préparation")
                : t("Facture {number}", { number: doc.number })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDateLong(doc.issueDate, t.locale)}
            {doc.linkedQuoteId && (
              <>
                {isDeposit ? t(" · acompte sur le devis ") : t(" · facture issue du devis ")}
                <Link
                  to="/atelier/devis/$quoteId"
                  params={{ quoteId: doc.linkedQuoteId }}
                  className="underline"
                >
                  {doc.linkedQuoteNumber ?? t("d'origine")}
                </Link>
              </>
            )}
          </p>
        </div>
        {doc.status !== "draft" && doc.payment && (
          <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold">
            {t(doc.creditNote ? PAYMENT_LABELS.credited : PAYMENT_LABELS[doc.payment.status])}
            {doc.payment.declaredExternal ? t(" · déclaration atelier") : ""}
            {doc.payment.processedByStripe ? t(" · suivi Stripe") : ""}
          </span>
        )}
      </header>
      <div className="flex flex-wrap items-center gap-2">
        {doc.status !== "draft" && <PdfActions fetchPdf={fetchPdf} id={doc.id} />}
        {isDeposit && doc.status === "draft" && (
          <button
            type="button"
            className={SECONDARY_BUTTON}
            disabled={discard.isPending}
            onClick={() => discard.mutate()}
          >
            {t("Supprimer ce brouillon")}
          </button>
        )}
      </div>
      {discard.isError && <ErrorNote>{t("Ce brouillon n'a pas pu être supprimé. Rechargez la page.")}</ErrorNote>}
      {isDeposit && doc.depositDeductedBy && (
        <p className="rounded-md border border-border bg-card px-4 py-3 text-sm">
          {t("Cet acompte est déduit de la facture de solde")}{" "}
          <Link
            to="/atelier/factures/$invoiceId"
            params={{ invoiceId: doc.depositDeductedBy.invoiceId }}
            className="font-medium underline"
          >
            {doc.depositDeductedBy.number ?? t("en préparation")}
          </Link>
          .
        </p>
      )}
      {doc.status === "draft" && doc.linkedQuoteId && (
        <AgreementIdentityPanel quoteId={doc.linkedQuoteId} />
      )}
      {doc.status === "draft" ? (
        <InvoiceDraftEditor doc={doc} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t("Cette facture est émise et ne peut plus être modifiée ni supprimée. Une correction passe par un avoir.")}
        </p>
      )}
      {doc.status !== "draft" && (
        <>
          <SendDocumentPanel
            kind="invoice"
            id={doc.id}
            clientEmail={doc.client.email}
            reminder={reminderFor(doc, todayInParis()) !== null}
            onSent={() => undefined}
          />
          <ExternalSettlementPanel invoiceId={invoiceId} />
          <OnlineInvoicePaymentPanel doc={doc} />
        </>
      )}
      <DocumentBody doc={doc} />
      {doc.status !== "draft" && (
        <section aria-labelledby="credit-note-title" className={CARD}>
          <h2 id="credit-note-title" className="font-serif text-lg">
            {t("Rectification")}
          </h2>
          {doc.creditNotes?.map((note) => (
            <div key={note.id} className="mt-3">
              <PdfActions fetchPdf={fetchCreditPdf} id={note.id} credit />
              <p className="text-sm">
                {t("Avoir")}{" "}{note.number} · {euros(note.totalTtcCents)}
              </p>
            </div>
          ))}
          {doc.creditNote ? (
            <div>
              <PdfActions fetchPdf={fetchCreditPdf} id={doc.creditNote.id} credit />
              <p className="mt-2 text-sm">
                {t("Avoir complet")}{" "}{doc.creditNote.number}{t(", émis le")}{" "}
                {formatDateLong(doc.creditNote.issueDate, t.locale)}{t(". La facture d'origine reste inchangée.")}
              </p>
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Un avoir complet annule économiquement cette facture tout en conservant la pièce d'origine.")}
              </p>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                <Field label={t("Motif de l'avoir")} htmlFor="credit-note-reason">
                  <input
                    id="credit-note-reason"
                    className={FIELD}
                    value={creditReason}
                    onChange={(event) => setCreditReason(event.target.value)}
                  />
                </Field>
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  disabled={!creditReason.trim() || credit.isPending}
                  onClick={() => credit.mutate()}
                >
                  {credit.isPending ? t("Création…") : t("Créer l'avoir complet")}
                </button>
              </div>
              <div className="mt-5 space-y-3">
                <h3 className="font-semibold">{t("Avoir partiel par prestation")}</h3>
                {doc.creditLimits
                  ?.filter((line) => line.remainingHtCents > 0)
                  .map((line) => (
                    <Field
                      key={line.position}
                      label={
                        (doc.items.find((item) => item.position === line.position)?.label ??
                          t("Prestation")) +
                        t(" · restant ") +
                        euros(line.remainingHtCents) +
                        t(" HT")
                      }
                      htmlFor={"credit-line-" + line.position}
                    >
                      <input
                        id={"credit-line-" + line.position}
                        className={FIELD}
                        type="number"
                        min="0"
                        step="0.01"
                        max={line.remainingHtCents / 100}
                        value={partialAmounts[line.position] ?? ""}
                        onChange={(event) => {
                          setPartialAmounts((current) => ({
                            ...current,
                            [line.position]: event.target.value,
                          }));
                          setRequestId(crypto.randomUUID());
                        }}
                      />
                    </Field>
                  ))}
                <button
                  type="button"
                  className={SECONDARY_BUTTON}
                  disabled={
                    !creditReason.trim() ||
                    partial.isPending ||
                    !Object.values(partialAmounts).some((value) => Number(value) > 0)
                  }
                  onClick={() => partial.mutate()}
                >
                  {t("Créer l’avoir partiel")}
                </button>
                {partial.isError && (
                  <ErrorNote>
                    {t("L’avoir partiel a été refusé. Vérifiez les montants restant à créditer.")}
                  </ErrorNote>
                )}
              </div>
              {creditError && <ErrorNote>{t("L'avoir n'a pas pu être créé. Réessayez.")}</ErrorNote>}
            </>
          )}
        </section>
      )}
    </div>
  );
}
