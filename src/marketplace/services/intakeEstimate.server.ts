/**
 * Le réglage « afficher un prix à la fin du Project Intake » et son calcul.
 *
 * Le réglage est lu à part du reste du profil : tant que sa colonne n'existe pas
 * ou que sa lecture échoue, le parcours se termine sans prix, comme avant.
 */
import type { Supa } from "@/build/services/adminAuth.server";
import type { Answers } from "@/build/schema/answers";
import type { ProjectBrief } from "@/build/schema/brief";
import type { VisitorProjectSummary } from "@/build/schema/visitorSummary";
import { logOperationalError } from "@/build/services/operationalLog.server";
import { buildCaseProfile } from "@/marketplace/cases/caseProfile";
import { publicCopy } from "@/build/pages/public/publicLocaleContext";
import { buildIntakeEstimate } from "@/marketplace/pricing/intakeEstimate";
import type { VatRegime } from "@/marketplace/quotes/quoteCalc";
import { listBinderPricingCatalog } from "./binderPricingCatalog.server";
import { BinderQuotesError } from "./binderQuotes.server";

const PRICE_ITEM_LABELS = ["Devis atelier", "Workshop quote", "Werkstattangebot", "Preventivo del laboratorio", "Presupuesto del taller"];

function localeOf(summary: VisitorProjectSummary) {
  const language = summary.locale.slice(0, 2);
  return language === "en" || language === "de" || language === "it" || language === "es" ? language : "fr";
}

/** Ajoute le prix calculé au récapitulatif. N'échoue jamais : la demande du visiteur passe avant. */
export async function attachIntakeEstimate(
  sb: Supa,
  binderId: string,
  answers: Answers,
  summary: VisitorProjectSummary,
  brief: ProjectBrief,
): Promise<{ summary: VisitorProjectSummary; brief: ProjectBrief }> {
  try {
    const { data: settings, error } = await sb
      .from("marketplace_binder_billing_profiles")
      .select("intake_estimate_enabled, vat_regime, default_vat_rate_bps")
      .eq("binder_id", binderId)
      .maybeSingle();
    if (error) throw error;
    if (!settings?.intake_estimate_enabled) return { summary, brief };

    const result = buildIntakeEstimate({
      profile: buildCaseProfile(answers),
      catalog: await listBinderPricingCatalog(sb, binderId),
      vatRegime: settings.vat_regime as VatRegime,
      vatRateBps: settings.default_vat_rate_bps,
      locale: localeOf(summary),
    });
    if (!result.estimate) return { summary, brief };

    const priceLabels = [...PRICE_ITEM_LABELS, "Prix Ma Reliure", publicCopy(summary.locale, "Prix Ma Reliure")];
    // L'atelier doit voir dans son Dossier le montant que son client a lu.
    const shown = {
      label: "Estimation affichée au visiteur",
      value: `${result.estimate.total.value} — ${result.estimate.lines.map((line) => `${line.label} : ${line.value}`).join(" ; ")}`,
      source: "calculated_value" as const,
    };
    return {
      summary: {
        ...summary,
        estimate: result.estimate,
        itemsToConfirm: summary.itemsToConfirm.filter((item) => !priceLabels.includes(item.label)),
      },
      brief: { ...brief, budgetAndTiming: [...brief.budgetAndTiming, shown] },
    };
  } catch (err) {
    logOperationalError("intake-estimate.failed", err, { binderId });
    return { summary, brief };
  }
}

export async function getIntakeEstimateSetting(sb: Supa, binderId: string): Promise<{ enabled: boolean }> {
  const { data, error } = await sb
    .from("marketplace_binder_billing_profiles")
    .select("intake_estimate_enabled")
    .eq("binder_id", binderId)
    .maybeSingle();
  if (error) throw new BinderQuotesError("failed");
  return { enabled: data?.intake_estimate_enabled ?? false };
}

export async function setIntakeEstimateSetting(sb: Supa, binderId: string, enabled: boolean) {
  const { data, error } = await sb
    .from("marketplace_binder_billing_profiles")
    .update({ intake_estimate_enabled: enabled })
    .eq("binder_id", binderId)
    .select("binder_id");
  if (error) throw new BinderQuotesError("failed");
  // Sans profil, ni le régime de TVA ni le taux ne sont connus.
  if (!data?.length) throw new BinderQuotesError("profile_incomplete", ["Régime de TVA"]);
  return { enabled };
}
