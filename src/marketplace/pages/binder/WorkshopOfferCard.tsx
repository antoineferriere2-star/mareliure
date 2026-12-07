/**
 * Le cadre « Proposition de projet » de la page atelier. Partagé avec l'aperçu de l'admin pour que
 * ce que l'admin vérifie avant l'envoi soit exactement ce que l'atelier lira.
 */
import { formatEuros } from "@/marketplace/pricing/money";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
export function WorkshopOfferCard({
  payoutCents,
  serviceDescription,
  leadTimeDays,
  brandName,
}: {
  payoutCents: number | null;
  serviceDescription: string | null;
  leadTimeDays?: number | null;
  brandName: string;
}) {
  const t = useWorkshopText();
  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-serif text-lg">{t("Proposition de projet")}</h2>
      {payoutCents ? (
        <>
          <p className="mt-3 text-sm text-muted-foreground">{t("Votre rémunération fixe (HT)")}</p>
          <p className="mt-1 text-3xl font-medium">{formatEuros(payoutCents)}</p>
          {serviceDescription && (
            <p className="mt-3 whitespace-pre-line text-sm leading-6"><span className="text-muted-foreground">{t("Prestation :")}{" "}</span>{serviceDescription}</p>
          )}
          {leadTimeDays ? (
            <p className="mt-1 text-sm"><span className="text-muted-foreground">{t("Votre délai :")}{" "}</span>{t(leadTimeDays > 1 ? "{n} jours" : "{n} jour", { n: leadTimeDays })}</p>
          ) : null}
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {t("Oppe vend ce projet au client sous sa marque et vous confie sa réalisation. Vous facturez cette rémunération à Oppe ; vous n'émettez ni devis ni facture au client.")}
          </p>
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          {t("Cette sollicitation historique ne contient pas de rémunération validée.")}{" "}{brandName}
          {t("doit la reprendre avant toute réponse.")}
        </p>
      )}
    </section>
  );
}
