import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getExternalSettlements, recordExternalSettlement, type PaymentMethod } from "@/marketplace/services/externalSettlement.data.functions";
import { referenceLabel, settlementUnavailable } from "./settlementCopy";
import { isNoWorkshopError } from "@/marketplace/i18n/noWorkshopCopy";
import { NoWorkshopNotice } from "../NoWorkshopNotice";
import { CARD, FIELD, Field, PRIMARY_BUTTON } from "./quoteUi";
import { INVOICES_KEY } from "./quoteQueryKeys";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
const labels = { receipt: wt("Règlement reçu"), refund: wt("Remboursement effectué"), dispute_open: wt("Ouvrir un litige"), dispute_close: wt("Clore le litige") } as const;
const OTHER_METHOD: PaymentMethod = "autre";
const methods: Record<PaymentMethod, string> = { virement: wt("Virement"), cheque: wt("Chèque"), especes: wt("Espèces"), carte: wt("Carte bancaire"), autre: wt("Autre") };
export function ExternalSettlementPanel({ invoiceId }: { invoiceId: string }) {
  const t = useWorkshopText();
  const fetchState = useServerFn(getExternalSettlements);
  const record = useServerFn(recordExternalSettlement);
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<keyof typeof labels>("receipt");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("virement");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const state = useQuery({ queryKey: ["external-settlement", invoiceId], queryFn: () => fetchState({ data: { id: invoiceId } }) });
  const monetary = kind === "receipt" || kind === "refund";
  const cents = monetary ? (/^\d+([,.]\d{1,2})?$/.test(amount) ? Math.round(Number(amount.replace(",", ".")) * 100) : NaN) : 0;
  const write = useMutation({
    // Un litige n'a pas de mode de paiement : seule la note le documente.
    mutationFn: () => record({ data: { id: requestId, invoiceId, kind, amountCents: cents, method: monetary ? method : "autre", reference: monetary ? reference : null, note } }),
    onSuccess: async () => {
      setRequestId(crypto.randomUUID()); setAmount(""); setReference(""); setNote("");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["external-settlement", invoiceId] }), queryClient.invalidateQueries({ queryKey: INVOICES_KEY })]);
    },
  });
  if (state.isPending) return <p role="status">{t("Chargement du suivi des règlements…")}</p>;
  if (state.error && isNoWorkshopError(state.error)) return <NoWorkshopNotice />;
  if (state.error) return <p role="alert">{t("Suivi des règlements indisponible. Rechargez la page avant toute déclaration.")}</p>;
  if (!state.data?.eligible) return <p className="text-sm text-muted-foreground">{t(settlementUnavailable(state.data?.reason))}{" "}{t("Aucun paiement en ligne n'est activé.")}</p>;
  const money = (n: number) => new Intl.NumberFormat(t.locale, { style: "currency", currency: state.data.currency }).format(n / 100);
  return <section className={CARD} aria-labelledby="settlement-title">
    <h2 id="settlement-title" className="font-serif text-lg">{t("Règlements directs à l'atelier")}</h2>
    <p className="mt-2 text-sm">{t("Vous êtes le vendeur et l'émetteur de la facture. Ces déclarations ne déclenchent aucun paiement et ne valent pas confirmation bancaire automatique.")}</p>
    <p className="mt-2 font-medium">{t("Net déclaré reçu :")}{" "}{money(state.data.netCents)}{" "}{t("· Facture :")}{" "}{money(state.data.totalCents)}</p>
    {state.data.disputed && <p role="status" className="mt-2 font-medium">{t("Litige ouvert : aucune nouvelle déclaration de règlement avant clôture. Un remboursement reste possible.")}</p>}
    <p className="mt-2 text-sm text-muted-foreground">{t("Indiquez le mode de règlement et sa référence (numéro de chèque, libellé du virement, ticket de carte) ; à défaut, une note qui décrit le justificatif conservé par votre atelier. Un remboursement ne remplace pas l'avoir ; un avoir ne rembourse pas le client. Les corrections sont ajoutées à l'historique, jamais effacées.")}</p>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <Field label={t("Opération déjà effectuée ou litige")} htmlFor="settlement-kind"><select id="settlement-kind" className={FIELD} value={kind} disabled={write.isPending} onChange={e => { setKind(e.target.value as keyof typeof labels); setRequestId(crypto.randomUUID()); }}>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></Field>
      {monetary && <Field label={t("Montant ({currency})", { currency: state.data.currency })} htmlFor="settlement-amount"><input id="settlement-amount" inputMode="decimal" className={FIELD} value={amount} disabled={write.isPending} onChange={e => { setAmount(e.target.value); setRequestId(crypto.randomUUID()); }} /></Field>}
      {monetary && <Field label={t("Mode de règlement")} htmlFor="settlement-method"><select id="settlement-method" className={FIELD} value={method} disabled={write.isPending} onChange={e => { setMethod(e.target.value as PaymentMethod); setRequestId(crypto.randomUUID()); }}>{Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></Field>}
      {monetary && <Field label={t("{label} (facultatif, sans coordonnées bancaires)", { label: t(referenceLabel(method)) })} htmlFor="settlement-reference"><input id="settlement-reference" className={FIELD} maxLength={120} value={reference} disabled={write.isPending} onChange={e => { setReference(e.target.value); setRequestId(crypto.randomUUID()); }} /></Field>}
      <div className="sm:col-span-2"><Field label={monetary ? t("Note (facultative si une référence est saisie)") : t("Motif du litige")} htmlFor="settlement-note"><input id="settlement-note" className={FIELD} maxLength={500} value={note} disabled={write.isPending} onChange={e => { setNote(e.target.value); setRequestId(crypto.randomUUID()); }} /></Field></div>
    </div>
    <button className={`${PRIMARY_BUTTON} mt-3`} type="button" disabled={write.isPending || (kind === "receipt" && state.data.disputed) || (!(monetary && reference.trim()) && !note.trim()) || !Number.isSafeInteger(cents) || (monetary && cents <= 0)} onClick={() => write.mutate()}>{t("Enregistrer la déclaration")}</button>
    {write.isError && <p role="alert" className="mt-2 text-sm">{t("Écriture refusée : vérifiez le solde, l'état du litige et que la référence n'a pas déjà été déclarée. Rechargez en cas de doute ; aucun mouvement bancaire n'a été déclenché.")}</p>}
    <ul className="mt-4 space-y-2">{state.data.events.map(event => <li key={event.id} className="break-words border-t border-border pt-2 text-sm">{new Date(event.created_at).toLocaleDateString(t.locale)} · {t(labels[event.kind as keyof typeof labels])}{event.kind === "receipt" || event.kind === "refund" ? ` · ${money(event.amount_cents)} · ${t(methods[event.payment_method ?? OTHER_METHOD])}` : ""}{event.payment_reference ? ` · ${t("réf.")} ${event.payment_reference}` : ""}{event.evidence ? ` · ${event.evidence}` : ""}</li>)}</ul>
  </section>;
}
