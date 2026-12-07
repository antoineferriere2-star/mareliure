import { WorkshopConnectPanel } from "./WorkshopConnectPanel";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  createMyWorkshopBillingPortal,
  createMyWorkshopCheckout,
  getMyWorkshopSubscription,
  getMyWorkshopFeeDocumentPdf,
} from "@/marketplace/services/workshopSubscription.data.functions";
import { BinderPageHeader, BinderLoading } from "./BinderPageUi";
import { CARD, ErrorNote, PRIMARY_BUTTON } from "./quotes/quoteUi";
import { SUBSCRIPTION_LABEL } from "@/marketplace/offer/workshopOffer";
import { workshopTrial } from "@/marketplace/billing/workshopSubscription";
import { downloadPdf, euros } from "@/marketplace/quotes/quoteFormat";
import { useFineBinderyWorkspace } from "@/marketplace/i18n/FineBinderyWorkspaceContext";
import { HTML_LOCALE } from "@/marketplace/i18n/fineBinderyLocale";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";

export function WorkshopSubscriptionPage() {
  const t = useWorkshopText();
  const { isFineBindery, locale } = useFineBinderyWorkspace();
  const dateLocale = isFineBindery ? HTML_LOCALE[locale] : "fr-FR";
  const load = useServerFn(getMyWorkshopSubscription);
  const checkout = useServerFn(createMyWorkshopCheckout);
  const portal = useServerFn(createMyWorkshopBillingPortal);
  const feePdf = useServerFn(getMyWorkshopFeeDocumentPdf);
  const feeDownload = useMutation({ mutationFn: (documentId: string) => feePdf({ data: { documentId } }),
    onSuccess: ({ filename, base64 }) => downloadPdf(filename, base64) });
  const query = useQuery({
    queryKey: ["workshop", "subscription"],
    queryFn: () => load(),
    refetchInterval: 30_000,
  });
  const [accepted, setAccepted] = useState(false);
  const action = useMutation({
    mutationFn: (kind: "checkout" | "portal") =>
      kind === "checkout" ? checkout({ data: { accepted: true } }) : portal(),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  if (query.isPending) return <BinderLoading label={t("Chargement de votre abonnement…")} />;
  if (!query.data) return <ErrorNote>{t("L’abonnement n’a pas pu être chargé.")}</ErrorNote>;
  const { subscription: s, settings, canCreate, isOwner } = query.data;
  const trial = workshopTrial(s);
  return (
    <div className="space-y-6">
      <BinderPageHeader
        eyebrow={t("Votre atelier")}
        title={t("Abonnement")}
        description={t("Devis, factures et vitrine professionnelle.")}
      />
      <section className={CARD}>
        <h2 className="font-serif text-xl">{t(SUBSCRIPTION_LABEL)}</h2>
        <p className="mt-3">{t("Vitrine incluse, TVA en sus lorsqu’elle s’applique. Oppe n’encaisse aucun paiement de vos clients et ne prélève aucun frais sur vos ventes : l’abonnement est son seul revenu. Renseignez votre identité professionnelle et votre adresse d’établissement dans les paramètres de facturation. Pour les autres territoires, contactez Oppe pour une qualification individuelle.")}</p>
        <p className="mt-3">
          {s.legacy_free
            ? t("Votre atelier bénéficie de la gratuité. Aucun prélèvement sans votre accord explicite.")
            : trial.active
              ? t(trial.daysLeft > 1 ? "Essai gratuit de 14 jours : il vous reste {n} jours, jusqu’au {date}. Aucune carte bancaire n’est demandée et aucun prélèvement n’a lieu sans votre accord explicite." : "Essai gratuit de 14 jours : il vous reste {n} jour, jusqu’au {date}. Aucune carte bancaire n’est demandée et aucun prélèvement n’a lieu sans votre accord explicite.", { n: trial.daysLeft, date: new Date(trial.endsAt as string).toLocaleDateString(dateLocale) })
              : !settings.subscription_open
              ? t("Votre accès est disponible pendant la préparation de l’offre payante. Aucun prélèvement sans votre accord.")
              : canCreate
                ? t("Votre abonnement est actif.")
                : t("Votre accès conserve la consultation et le téléchargement des documents historiques. La création de documents et la publication de la vitrine nécessitent un abonnement actif.")}
        </p>
        {s.cancel_at_period_end && s.current_period_end && (
          <p className="mt-3">
            {s.status === "canceled"
              ? t("Abonnement terminé le {date}.", { date: new Date(s.current_period_end).toLocaleDateString(dateLocale) })
              : t("Résiliation prévue le {date}.", { date: new Date(s.current_period_end).toLocaleDateString(dateLocale) })}
          </p>
        )}
        {!settings.subscription_open && (
          <p className="mt-3">{t("L’abonnement payant n’est pas encore ouvert.")}</p>
        )}
        {isOwner &&
          settings.subscription_open &&
          (!s.stripe_subscription_id || ["canceled", "incomplete_expired"].includes(s.status)) && (
            <div className="mt-5 space-y-4">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(event) => setAccepted(event.target.checked)}
                />
                <span>
                  {t("Je confirme agir exclusivement pour mon activité professionnelle et être établi en France métropolitaine à l’adresse de mon profil de facturation. J’accepte de souscrire à 19,90 € HT + 3,98 € de TVA à 20 %, soit 23,88 € TTC par mois, avec renouvellement mensuel et résiliation pour la fin de la période en cours. J’accepte les")}{" "}
                  <a
                    className="underline"
                    href="/conditions-ateliers"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("conditions ateliers")}
                  </a>
                  .{" "}
                  {s.legacy_free &&
                    t("Je demande explicitement la transition de mon accès gratuit vers cet abonnement payant.")}
                </span>
              </label>
              <button
                className={PRIMARY_BUTTON}
                disabled={!accepted || action.isPending}
                onClick={() => action.mutate("checkout")}
              >
                {t("Souscrire avec Stripe")}
              </button>
            </div>
          )}
        {isOwner && s.stripe_customer_id && (
          <button
            className={`${PRIMARY_BUTTON} mt-5`}
            disabled={action.isPending}
            onClick={() => action.mutate("portal")}
          >
            {t("Factures, moyen de paiement et résiliation")}
          </button>
        )}
        {action.isError && (
          <ErrorNote>
            {t("L’action n’a pas abouti. L’abonnement et la configuration Stripe doivent être disponibles.")}
          </ErrorNote>
        )}
      </section>
      {query.data.feeDocuments.length > 0 && <section className={CARD}>
        <h2 className="font-serif text-xl">{t("Factures et avoirs des frais plateforme")}</h2>
        <p className="mt-3">{t("Frais déjà retenus par Stripe sur les paiements de vos clients. Aucun second paiement.")}</p>
        <ul className="mt-4 space-y-3">{query.data.feeDocuments.map((document) => <li key={document.id}>
          {document.number} · {new Date(document.issued_at).toLocaleDateString(dateLocale)} ·
          {t("{ht} HT + {vat} TVA = {ttc} TTC", { ht: euros(document.total_ht_cents), vat: euros(document.total_vat_cents), ttc: euros(document.total_ttc_cents) })}
          <button className="ml-3 underline" disabled={feeDownload.isPending} onClick={() => feeDownload.mutate(document.id)}>{t("Télécharger le PDF")}</button>
        </li>)}</ul>
        {feeDownload.isError && <ErrorNote>{t("Le document n’a pas pu être téléchargé.")}</ErrorNote>}
      </section>}
      {query.data.documents.length > 0 && (
        <section className={CARD}>
          <h2 className="font-serif text-xl">{t("Factures d’abonnement")}</h2>
          <ul className="mt-4 space-y-3">
            {query.data.documents.map((document) => (
              <li key={document.stripe_invoice_id}>
                <span>
                  {document.number ?? t("Facture Stripe")} ·{" "}
                  {new Date(document.issued_at).toLocaleDateString(dateLocale)} ·{" "}
                  {new Intl.NumberFormat(dateLocale, {
                    style: "currency",
                    currency: document.currency.toUpperCase(),
                  }).format(document.total_cents / 100)}{" "}
                  · {document.status === "paid" ? t("Payée") : t("À vérifier")}
                </span>
                {document.invoice_url && (
                  <a
                    className="ml-3 underline"
                    href={document.invoice_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Consulter")}
                  </a>
                )}
                {document.pdf_url && (
                  <a
                    className="ml-3 underline"
                    href={document.pdf_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Télécharger le PDF")}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {query.data.notices.length > 0 && (
        <section className={CARD}>
          <h2 className="font-serif text-xl">{t("Notifications de votre atelier")}</h2>
          <ul className="mt-4 space-y-4">
            {query.data.notices.map((notice) => (
              <li key={notice.id}>
                <p className="font-medium">{notice.heading}</p>
                <p>{notice.intro}</p>
                {notice.captured_at && (
                  <p className="text-sm">{t("Recette : e-mail capturé, aucun envoi au destinataire.")}</p>
                )}
                {!notice.sent_at && !notice.captured_at && (
                  <p className="text-sm">
                    {t("Notification enregistrée · envoi de l’e-mail à reprendre.")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <WorkshopConnectPanel hasLegacyPayments={query.data.feeDocuments.length > 0} />
    </div>
  );
}
