/** Le choix de l'atelier : ses demandes se terminent avec ou sans prix calculé. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyIntakeEstimateSetting, setMyIntakeEstimateSetting } from "@/marketplace/services/binderQuotes.data.functions";
import type { BinderPricingCatalogItem } from "@/marketplace/pricing/binderPricingCatalog";
import { parseServerError } from "@/marketplace/quotes/quoteFormat";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { CARD, ErrorNote } from "./quoteUi";

const SETTING_KEY = ["marketplace", "binder", "intake-estimate"] as const;

export function IntakeEstimateCard({ items }: { items: BinderPricingCatalogItem[] }) {
  const t = useWorkshopText();
  const queryClient = useQueryClient();
  const fetchSetting = useServerFn(getMyIntakeEstimateSetting);
  const saveSetting = useServerFn(setMyIntakeEstimateSetting);
  const setting = useQuery({ queryKey: SETTING_KEY, queryFn: () => fetchSetting() });
  const mutation = useMutation({
    mutationFn: (enabled: boolean) => saveSetting({ data: { enabled } }),
    onSuccess: (next) => queryClient.setQueryData(SETTING_KEY, next),
  });
  // Sans lecture du réglage, on n'affiche pas une case qui mentirait sur son état.
  if (!setting.data) return null;
  const fromBaseGrid = items.filter((item) => !item.hasOverride && item.effectivePriceCents !== null).length;
  const error = mutation.error ? parseServerError(mutation.error) : null;

  return (
    <section aria-labelledby="intake-estimate-title" className={CARD}>
      <h2 id="intake-estimate-title" className="font-serif text-xl">{t("Prix à la fin de vos demandes")}</h2>
      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
        <input type="checkbox" checked={setting.data.enabled} disabled={mutation.isPending} onChange={(event) => mutation.mutate(event.target.checked)} />
        {t("Afficher un devis estimatif à la fin de « Présenter mon ouvrage »")}
      </label>
      <p className="mt-1 text-sm text-muted-foreground">{t("Le visiteur venu par votre lien voit un prix calculé avec les tarifs ci-dessous. Il reste à confirmer dans votre devis.")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("Aucun prix n'est affiché pour un ouvrage patrimonial, une moisissure ou un travail sur étude.")}</p>
      {fromBaseGrid > 0 && (
        <p className="mt-2 text-sm text-[#7a2230]">{t("{count} prix viennent encore de la grille Ma Reliure. Vérifiez-les avant d'activer.", { count: fromBaseGrid })}</p>
      )}
      {error && (
        <ErrorNote>{error.code === "profile_incomplete" ? t("Enregistrez d'abord votre régime de TVA dans « Devis & documents ».") : t("Le réglage n'a pas été enregistré. Réessayez.")}</ErrorNote>
      )}
    </section>
  );
}
