import { CARD } from "./quotes/quoteUi";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";

/**
 * Ex-panneau « Paiements de vos clients » (Stripe Connect, frais de 3 %). Depuis le pivot du
 * 22 novembre 2026, Oppe n'encaisse plus pour l'atelier : le relieur facture et se fait régler
 * lui-même. La configuration Stripe n'est plus proposée ; les liens de paiement déjà ouverts se
 * terminent aux conditions d'origine, depuis la facture concernée. Cette note ne s'affiche qu'aux
 * ateliers qui ont un historique de frais plateforme : un atelier inscrit après le pivot n'en a pas.
 */
export function WorkshopConnectPanel({ hasLegacyPayments }: { hasLegacyPayments: boolean }) {
  const t = useWorkshopText();
  return (
    <section className={CARD}>
      <h2 className="font-serif text-xl">{t("Paiements de vos clients")}</h2>
      <p className="mt-3">
        {t("Vous restez le vendeur : vous émettez la facture et vous êtes réglé directement par votre client, par le moyen de votre choix. Oppe ne perçoit aucun frais sur ces règlements.")}
      </p>
      {hasLegacyPayments && <p className="mt-3">
        {t("Les paiements en ligne déjà ouverts avant le 22 novembre 2026 se terminent aux conditions d’origine ; leur suivi reste disponible sur la facture concernée.")}
      </p>}
    </section>
  );
}
