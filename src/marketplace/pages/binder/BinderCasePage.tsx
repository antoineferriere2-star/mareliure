import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getBinderCase,
  respondToBinderOffer,
} from "@/marketplace/services/marketplace.data.functions";
import { CaseBriefPanel } from "@/marketplace/pages/CaseBriefPanel";
import { ConversationPanel } from "@/marketplace/pages/ConversationPanel";
import { DecisionsPanel } from "@/marketplace/pages/DecisionsPanel";
import { ensureMyCaseWork } from "@/marketplace/services/binderCaseWorkspace.data.functions";
import { getMyWork, getMyWorks } from "@/marketplace/services/binderWorks.data.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BinderPageHeader } from "./BinderPageUi";
import { WorkshopOfferCard } from "./WorkshopOfferCard";
import { WORK_KEY, WORKS_KEY } from "./works/workKeys";
import { WorkshopReceptionPanel } from "./works/RoundTripWorkshopPanels";
import { sourceLabel } from "@/marketplace/binders/fineBinderyProfile";
import { circuitRefusal, commercialOriginOf } from "@/marketplace/cases/commercialOrigin";
import { WorkshopOrderProgress } from "./WorkshopOrderProgress";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
const DECLINE_REASONS = [
  ["payout_insufficient", wt("Rémunération insuffisante")],
  ["deadline_impossible", wt("Délai impossible")],
  ["outside_specialty", wt("Hors de ma spécialité")],
  ["no_capacity", wt("Capacité indisponible")],
  ["other", wt("Autre")],
] as const;

export function BinderCasePage({ caseId }: { caseId: string }) {
  const t = useWorkshopText();
  const fetchCase = useServerFn(getBinderCase);
  const respond = useServerFn(respondToBinderOffer);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const fetchWorks = useServerFn(getMyWorks);
  const fetchWork = useServerFn(getMyWork);
  const ensureWork = useServerFn(ensureMyCaseWork);
  const works = useQuery({ queryKey: WORKS_KEY, queryFn: () => fetchWorks({ data: {} }) });
  const linked = works.data?.find((work) => work.caseId === caseId);
  const linkedWork = useQuery({ queryKey: [...WORK_KEY, linked?.id] as const, queryFn: () => fetchWork({ data: { id: linked!.id } }), enabled: Boolean(linked) });
  const createFromCase = useMutation({
    mutationFn: () => ensureWork({ data: { caseId } }),
    onSuccess: ({ workId }) => {
      void queryClient.invalidateQueries({ queryKey: WORKS_KEY });
      // Projet Oppe : la fiche ouvrage sert au suivi, jamais à un devis au client final.
      if (commercialOriginOf(data?.acquisitionOrigin) === "oppe") void navigate({ to: "/atelier/ouvrages/$workId", params: { workId } });
      else void navigate({ to: "/atelier/devis/nouveau", search: { workId } });
    },
    onError: (err: Error) => setProblem(circuitRefusal(err.message) ?? t(err.message)),
  });
  const queryKey = ["marketplace", "binder", "case", caseId] as const;
  const [reasonCode, setReasonCode] = useState<(typeof DECLINE_REASONS)[number][0]>("no_capacity");
  const [reasonDetail, setReasonDetail] = useState("");
  const [minimumPayout, setMinimumPayout] = useState("");
  const [leadTimeDays, setLeadTimeDays] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const { data, isPending, error } = useQuery({
    queryKey,
    queryFn: () => fetchCase({ data: { caseId } }),
  });
  const floorCents = Math.round(Number.parseFloat(minimumPayout.replace(",", ".")) * 100);
  const answer = useMutation({
    mutationFn: (accept: boolean) =>
      respond({
        data: {
          caseId,
          accept,
          leadTimeDays: accept ? Number.parseInt(leadTimeDays, 10) : null,
          reasonCode: accept ? null : reasonCode,
          reasonDetail: accept ? null : reasonDetail,
          minimumRequiredPayoutCents:
            !accept && reasonCode === "payout_insufficient" && Number.isFinite(floorCents)
              ? floorCents
              : null,
        },
      }),
    onSuccess: async () => {
      setProblem(null);
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["marketplace", "binder", "cases"] });
    },
    onError: (err: Error) => setProblem(t(err.message)),
  });

  if (isPending) return <p className="text-sm text-muted-foreground">{t("Chargement…")}</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (!data) return null;

  const offer = data.offer;
  // Un atelier n'a de conversation et de décisions qu'une fois retenu — pas
  // seulement sollicité. Avant ça, il n'y a rien à demander ni à discuter, et
  // canAccessConversation (côté serveur) refuserait de toute façon.
  const oppeOrder = commercialOriginOf(data.acquisitionOrigin) === "oppe";
  const brandName = data.brand === "FINE_BINDERY" ? "Fine Bindery" : "Ma Reliure";
  const isSelected = data.ownClient || offer?.state === "selected";
  const offerLabel = data.ownClient ? t("Demande à votre atelier") : offer?.state === "offered" || offer?.state === "invited" ? t("À examiner") : offer?.state === "accepted" ? t("Disponibilité confirmée") : offer?.state === "selected" ? t("Atelier retenu") : offer?.state === "declined" ? t("Refusé") : offer?.state === "cancelled" ? t("Clôturé") : t("En attente");
  const nextAction = data.canRespond ? t("Accepter ou refuser la proposition") : isSelected ? (oppeOrder ? t("Suivre la réalisation") : t("Créer ou poursuivre le devis")) : offer?.state === "accepted" ? t("Attendre la décision d'Oppe") : t("Consulter le dossier");
  const headerAction = !isSelected ? undefined : oppeOrder
    ? (linked ? undefined : <button type="button" className="min-h-11 rounded-sm bg-[#241a12] px-5 text-sm font-semibold text-white disabled:opacity-50" disabled={createFromCase.isPending || works.isPending} onClick={() => createFromCase.mutate()}>{createFromCase.isPending ? t("Ouverture…") : t("Créer la fiche ouvrage")}</button>)
    : <button type="button" className="min-h-11 rounded-sm bg-[#241a12] px-5 text-sm font-semibold text-white disabled:opacity-50" disabled={createFromCase.isPending || works.isPending} onClick={() => createFromCase.mutate()}>{createFromCase.isPending ? t("Ouverture du devis…") : t("Créer un devis")}</button>;
  return (
    <div className="space-y-8">
    <Link to="/atelier/leads" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#5f1b27] underline underline-offset-4">{t("← Tous les projets")}</Link>
    <BinderPageHeader eyebrow={`${data.view.reference} · ${t(sourceLabel(data.acquisitionOrigin, data.brand))}${data.preferredLanguage ? ` · ${data.preferredLanguage.toUpperCase()}` : ""}`} title={data.view.title} description={t("Le contexte du projet, la décision attendue et les échanges au même endroit.")} action={headerAction} />
    <section aria-label={t("Synthèse du dossier")} className="grid divide-y divide-[#d8d0c4] border-y border-[#cfc5b6] bg-[#fffdf8] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
      <div className="px-4 py-4"><p className="text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-[#8b8175]">{t("Qui")}</p><p className="mt-1 text-sm font-semibold">{data.view.contact?.name ?? (data.ownClient ? t("Votre client") : t("Client transmis par {brand}", { brand: brandName }))}</p></div>
      <div className="px-4 py-4"><p className="text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-[#8b8175]">{t("Quoi")}</p><p className="mt-1 text-sm font-semibold">{data.view.title}</p></div>
      <div className="px-4 py-4"><p className="text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-[#8b8175]">{t("Statut")}</p><p className="mt-1 text-sm font-semibold text-[#7a2230]">{offerLabel}</p></div>
      <div className="px-4 py-4"><p className="text-[0.64rem] font-semibold uppercase tracking-[0.14em] text-[#8b8175]">{t("Prochaine action")}</p><p className="mt-1 text-sm font-semibold">{nextAction}</p></div>
    </section>
    <nav aria-label={t("Sections du dossier")} className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      <a href="#apercu" className="underline">{t("Aperçu")}</a>
      {isSelected && <><a href="#ouvrage" className="underline">{t("Ouvrage")}</a><a href="#devis" className="underline">{oppeOrder ? t("Facturation") : t("Devis")}</a><a href="#messages" className="underline">{t("Messages")}</a></>}
    </nav>
    <div id="apercu" className="scroll-mt-6">
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <CaseBriefPanel view={data.view} />
      <aside className="space-y-6">
        {oppeOrder ? <>
        <WorkshopOfferCard payoutCents={offer?.binder_payout_cents ?? null} serviceDescription={offer?.service_description ?? null} leadTimeDays={offer?.lead_time_days ?? null} brandName={brandName} />

        {data.canRespond && offer?.binder_payout_cents ? (
          <section className="space-y-4 rounded-lg border border-border bg-card p-5">
            <h2 className="font-serif text-lg">{t("Votre disponibilité")}</h2>
            <div>
              <Label htmlFor="lead-time">{t("Délai de réalisation que vous vous engagez à tenir (jours)")}</Label>
              <Input
                id="lead-time"
                className="mt-1"
                inputMode="numeric"
                value={leadTimeDays}
                onChange={(event) => setLeadTimeDays(event.target.value.replace(/[^0-9]/g, ""))}
                placeholder={t("par exemple 21")}
              />
            </div>
            <Button
              className="w-full"
              disabled={answer.isPending || !(Number.parseInt(leadTimeDays, 10) >= 1 && Number.parseInt(leadTimeDays, 10) <= 365)}
              onClick={() => answer.mutate(true)}
            >
              {t("Accepter la prestation, la rémunération et ce délai")}
            </Button>
            <div className="border-t border-border pt-4">
              <Label htmlFor="decline-reason">{t("Motif de refus")}</Label>
              <select
                id="decline-reason"
                className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={reasonCode}
                onChange={(event) => setReasonCode(event.target.value as typeof reasonCode)}
              >
                {DECLINE_REASONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
              {/* Demandé seulement après « rémunération insuffisante », et
                  facultatif. C'est la donnée la plus honnête du référentiel :
                  révélée par une décision réelle plutôt que déclarée dans un
                  entretien. Elle n'a aucun effet sur l'issue de cette offre —
                  répondre ne rouvre pas la négociation. */}
              {reasonCode === "payout_insufficient" && (
                <div className="mt-3">
                  <Label htmlFor="minimum-payout">
                    {t("À quelle rémunération auriez-vous accepté ? (facultatif)")}
                  </Label>
                  <Input
                    id="minimum-payout"
                    className="mt-1"
                    inputMode="decimal"
                    value={minimumPayout}
                    onChange={(event) => setMinimumPayout(event.target.value)}
                    placeholder={t("en euros")}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("Cela ne rouvre pas cette proposition. Nous nous en servons pour ajuster nos prix.")}
                  </p>
                </div>
              )}
              <Textarea
                className="mt-3"
                rows={3}
                value={reasonDetail}
                onChange={(event) => setReasonDetail(event.target.value)}
                placeholder={t("Précision facultative")}
              />
              <Button
                variant="outline"
                className="mt-3 w-full"
                disabled={answer.isPending}
                onClick={() => answer.mutate(false)}
              >
                {t("Refuser cette offre")}
              </Button>
            </div>
            {problem && <p className="text-sm text-destructive">{problem}</p>}
          </section>
        ) : (
          <section className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
            {offer?.state === "accepted" &&
              t("Offre acceptée. Oppe vous confirmera si votre atelier est retenu.")}
            {offer?.state === "selected" && t("Votre atelier est retenu pour ce projet.")}
            {offer?.state === "declined" && t("Vous avez refusé cette offre.")}
            {offer?.state === "cancelled" && t("Cette offre a été clôturée.")}
            {!offer && t("Aucune offre active pour ce projet.")}
          </section>
        )}
        {isSelected && oppeOrder && <WorkshopOrderProgress caseId={caseId} />}
        <WorkshopReceptionPanel caseId={caseId} />
        </> : <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="font-serif text-lg">{t("Votre client")}</h2>
          <p className="mt-3 text-sm leading-6">{t("Cette demande vous est adressée depuis votre lien ou votre vitrine. Vous établissez le devis, convenez du prix et du transport, puis facturez votre client. Oppe fournit l’outil et le suivi.")}</p>
          <p className="mt-3 text-sm">{t("La création du devis ouvre une fiche ouvrage avec son origine et sa marque conservées.")}</p>
        </section>}
      </aside>
    </div>
    </div>
    {isSelected && (
      <>
        <section id="ouvrage" className="scroll-mt-6 rounded-lg border border-border bg-card p-5">
          <h2 className="font-serif text-lg">{t("Ouvrage")}</h2>
          {linked ? <Link to="/atelier/ouvrages/$workId" params={{ workId: linked.id }} className="mt-2 inline-flex min-h-11 items-center underline">{linked.title} · {linked.reference}</Link> : <p className="mt-2 text-sm text-muted-foreground">{oppeOrder ? t("Créez la fiche ouvrage pour suivre la réception et le retour du livre.") : t("La fiche ouvrage sera créée lors du premier devis.")}</p>}
        </section>
        {oppeOrder ? (
        <section id="devis" className="scroll-mt-6 rounded-lg border border-border bg-card p-5">
          <h2 className="font-serif text-lg">{t("Facturation")}</h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{t("Ce projet est vendu par Oppe sous la marque {brand}. Vous n'émettez ni devis ni facture au client : vous facturez à Oppe la rémunération et le délai que vous avez acceptés.", { brand: brandName })}</p>
        </section>
        ) : (
        <section id="devis" className="scroll-mt-6 rounded-lg border border-border bg-card p-5">
          <h2 className="font-serif text-lg">{t("Devis")}</h2>
          {linkedWork.data?.quotes.length ? <ul className="mt-2 space-y-2">{linkedWork.data.quotes.map((quote) => <li key={quote.id}><Link to="/atelier/devis/$quoteId" params={{ quoteId: quote.id }} className="inline-flex min-h-11 items-center underline">{quote.number} · {quote.status}</Link></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">{t("Aucun devis lié à ce dossier.")}</p>}
        </section>
        )}
        {(oppeOrder || data.assigned) && <><DecisionsPanel caseId={caseId} role="binder" />
        <ConversationPanel caseId={caseId} viewerRole="binder" senderBrandName={brandName} /></>}
      </>
    )}
    </div>
  );
}
