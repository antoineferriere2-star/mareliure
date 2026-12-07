/**
 * « Avant votre premier devis » : les DEUX informations sans lesquelles un devis
 * ne peut pas être émis — le nom de l'atelier et le régime de TVA. Elles se
 * renseignent ici, dans le constructeur, sans changer de page : le relieur n'est
 * jamais renvoyé vers un écran d'administration pour chiffrer un livre.
 *
 * Ma Reliure ne choisit pas le régime à la place de l'atelier (aucune valeur par
 * défaut) ; la mention de franchise n'est qu'une suggestion modifiable.
 */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { saveMyBillingProfile } from "@/marketplace/services/binderQuotes.data.functions";
import { FRANCHISE_MENTION_SUGGESTION, mentionForRegime, TAX_REGIME_CHOICES, taxRegimeChoiceOf, taxRegimeFields, type BillingProfile, type TaxRegimeChoice } from "@/marketplace/quotes/quoteBuild";
import { CARD, ErrorNote, FIELD, Field, PRIMARY_BUTTON } from "./quoteUi";
import { PROFILE_QUERY_KEY, profileToInput } from "./quoteQueryKeys";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
export function ProfileQuickSetup({ profile, missing }: { profile: BillingProfile; missing: string[] }) {
  const t = useWorkshopText();
  const save = useServerFn(saveMyBillingProfile);
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile.workshopName ?? profile.legalName ?? "");
  const [regime, setRegime] = useState<TaxRegimeChoice | null>(taxRegimeChoiceOf(profile));
  const [mention, setMention] = useState(profile.vatMention ?? "");

  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          ...profileToInput(profile),
          workshopName: name.trim() || null,
          ...(regime ? taxRegimeFields(regime) : { vatRegime: null, vatFilingRegime: null }),
          vatMention: regime === "franchise" ? mention.trim() || FRANCHISE_MENTION_SUGGESTION : mentionForRegime(regime ? taxRegimeFields(regime).vatRegime : null, profile.vatMention),
        },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY }),
  });

  const valid = name.trim().length > 0 && regime !== null;

  return (
    <section aria-labelledby="quick-setup-title" className={`${CARD} border-amber-300 bg-amber-50/60`}>
      <h2 id="quick-setup-title" className="font-serif text-lg">
        {t("Avant votre premier devis")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Deux informations, une seule fois")}{missing.length > 0 ? t(" (à renseigner : {fields})", { fields: missing.map((field) => t(field)).join(", ") }) : ""}{t(". Le reste de votre identité se complète plus tard, dans")}{" "}
        <Link to="/atelier/tarifs" className="underline">
          {t("Devis et tarifs")}
        </Link>
        .
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label={t("Nom de l'atelier")} htmlFor="setup-name">
          <input id="setup-name" className={FIELD} value={name} onChange={(e) => setName(e.target.value)} autoComplete="organization" />
        </Field>
        <fieldset>
          <legend className="mb-1 block text-xs font-medium text-muted-foreground">{t("Régime de TVA")}</legend>
          <div className="grid gap-2">
            {TAX_REGIME_CHOICES.map(([value, label]) => (
              <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm">
                <input type="radio" name="vat-regime" checked={regime === value} onChange={() => setRegime(value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      {regime === "franchise" && (
        <div className="mt-4">
          <Field label={t("Mention imprimée sur vos documents")} htmlFor="setup-mention" hint={t("Suggestion de départ : modifiez-la ou faites-la valider par votre comptable.")}>
            <input
              id="setup-mention"
              className={FIELD}
              value={mention}
              placeholder={FRANCHISE_MENTION_SUGGESTION}
              onChange={(e) => setMention(e.target.value)}
            />
          </Field>
        </div>
      )}
      {mutation.isError && <div className="mt-3"><ErrorNote>{t("Impossible d'enregistrer. Réessayez.")}</ErrorNote></div>}
      <div className="mt-4">
        <button type="button" className={PRIMARY_BUTTON} disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? t("Enregistrement…") : t("Enregistrer et continuer")}
        </button>
      </div>
    </section>
  );
}
