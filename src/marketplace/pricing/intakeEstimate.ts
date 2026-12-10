/**
 * Le prix calculé montré au visiteur à la fin d'un Project Intake, quand
 * l'atelier a choisi de l'afficher.
 *
 * Il part de la même traduction des réponses en travaux que le reste du
 * chiffrage (`resolveWork`) et des prix du catalogue de l'atelier. Rien n'est
 * inventé ici : si un seul travail n'a pas de prix, ou si l'ouvrage demande à
 * être vu avant d'être chiffré, aucun montant ne sort. Mieux vaut un devis
 * envoyé plus tard qu'un total auquel il manque une ligne.
 */
import { CASE_ANSWER_VALUES, type CaseProfile } from "@/marketplace/cases/caseProfile";
import type { VisitorEstimate } from "@/build/schema/visitorSummary";
import { serviceName } from "@/marketplace/i18n/fineBinderyGlossary";
import type { FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";
import { computeQuote, type VatRegime } from "@/marketplace/quotes/quoteCalc";
import type { BinderPricingCatalogItem } from "./binderPricingCatalog";
import { resolveStructure, resolveWork } from "./workResolver";

const V = CASE_ANSWER_VALUES;

/** Les demandes dont le résultat est un ouvrage précis : sans lui, le total serait faux. */
const NEEDS_STRUCTURE: readonly string[] = [
  V.intent.restore,
  V.intent.recover,
  V.intent.fineBinding,
  V.intent.collector,
  V.intent.protect,
];
const PRICEABLE_INTENTS: readonly string[] = [...NEEDS_STRUCTURE, V.intent.repair, V.intent.personalise];

export type EstimateRefusal = "needs_examination" | "incomplete_answers" | "unpriced_work";

export type IntakeEstimateResult =
  | { estimate: VisitorEstimate; totalCents: number; startingFrom: boolean }
  | { estimate: null; reason: EstimateRefusal };

interface Quantity {
  quantity: number;
  /** Faux quand les réponses ne disent pas combien : le total devient un minimum. */
  known: boolean;
}

function quantityFor(item: BinderPricingCatalogItem, profile: CaseProfile): Quantity {
  if (item.effectivePricingMode === "starting_from") return { quantity: 1, known: false };
  if (item.effectivePricingMode === "fixed") return { quantity: 1, known: true };
  if (item.unit === "nerf" && profile.bandsCount !== null)
    return { quantity: Math.min(Math.round(profile.bandsCount), 12), known: true };
  // Un livre n'a qu'un dos, et un titre ou un nom d'auteur tient en une ligne.
  if (["ouvrage", "forfait", "dos", "ligne"].includes(item.unit)) return { quantity: 1, known: true };
  return { quantity: 1, known: false };
}

const COPY: Record<FineBinderyLocale, {
  title: string;
  from: string;
  total: string;
  inclVat: string;
  noVat: string;
  note: string;
}> = {
  fr: { title: "Votre devis estimatif", from: "à partir de", total: "Total", inclVat: "TTC", noVat: "TVA non applicable", note: "Calculé d’après vos réponses et les tarifs de l’atelier. L’atelier confirme le prix dans son devis, après examen de l’ouvrage." },
  en: { title: "Your estimated quote", from: "from", total: "Total", inclVat: "incl. VAT", noVat: "VAT not applicable", note: "Calculated from your answers and the workshop’s prices. The workshop confirms the price in its quote, after examining the book." },
  de: { title: "Ihr geschätztes Angebot", from: "ab", total: "Gesamt", inclVat: "inkl. MwSt.", noVat: "ohne MwSt.", note: "Berechnet aus Ihren Angaben und den Preisen der Werkstatt. Die Werkstatt bestätigt den Preis in ihrem Angebot, nachdem sie das Buch geprüft hat." },
  it: { title: "Il suo preventivo stimato", from: "a partire da", total: "Totale", inclVat: "IVA inclusa", noVat: "IVA non applicabile", note: "Calcolato in base alle sue risposte e alle tariffe del laboratorio. Il laboratorio conferma il prezzo nel preventivo, dopo aver esaminato il libro." },
  es: { title: "Su presupuesto estimado", from: "desde", total: "Total", inclVat: "IVA incluido", noVat: "IVA no aplicable", note: "Calculado a partir de sus respuestas y las tarifas del taller. El taller confirma el precio en su presupuesto, tras examinar el libro." },
};

export function buildIntakeEstimate(input: {
  profile: CaseProfile;
  catalog: readonly BinderPricingCatalogItem[];
  vatRegime: VatRegime;
  vatRateBps: number;
  locale: FineBinderyLocale;
}): IntakeEstimateResult {
  const { profile, locale } = input;
  const work = resolveWork(profile);

  // Patrimoine, moisissure, très grand format : on ne chiffre pas sans voir.
  if (profile.heritage || profile.mouldSuspected || work.sizeClass === "oversize")
    return { estimate: null, reason: "needs_examination" };
  if (
    !profile.intent ||
    !PRICEABLE_INTENTS.includes(profile.intent) ||
    (NEEDS_STRUCTURE.includes(profile.intent) && resolveStructure(profile) === null) ||
    work.workItemKeys.length === 0
  )
    return { estimate: null, reason: "incomplete_answers" };

  const byKey = new Map(input.catalog.map((item) => [item.pricingKey, item]));
  const priced: { item: BinderPricingCatalogItem; unitPriceCents: number; amount: Quantity }[] = [];
  for (const key of work.workItemKeys) {
    const item = byKey.get(key);
    if (!item || !item.effectivePriceCents || item.effectivePricingMode === "manual_review")
      return { estimate: null, reason: "unpriced_work" };
    priced.push({ item, unitPriceCents: item.effectivePriceCents, amount: quantityFor(item, profile) });
  }

  const totals = computeQuote({
    vatRegime: input.vatRegime,
    lines: priced.map((line) => ({
      quantity: line.amount.quantity,
      unitPriceCents: line.unitPriceCents,
      vatRateBps: input.vatRateBps,
    })),
  });

  const t = COPY[locale];
  const money = (cents: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(cents / 100);
  const taxed = (cents: number) =>
    input.vatRegime === "VAT_LIABLE"
      ? Math.round((cents * (10_000 + input.vatRateBps)) / 10_000)
      : cents;
  // Un grand format coûte en général plus que le tarif courant.
  const startingFrom = work.sizeClass === "large" || priced.some((line) => !line.amount.known);
  const amountText = (cents: number, minimum: boolean) =>
    minimum ? `${t.from} ${money(cents)}` : money(cents);
  const vatText = input.vatRegime === "VAT_LIABLE" ? t.inclVat : t.noVat;

  return {
    totalCents: totals.totalTtcCents,
    startingFrom,
    estimate: {
      title: t.title,
      lines: priced.map((line, index) => ({
        label:
          serviceName(line.item.pricingKey, locale) +
          (line.amount.quantity > 1 ? ` × ${line.amount.quantity}` : ""),
        value: amountText(taxed(totals.lineTotalsCents[index]!), !line.amount.known),
      })),
      total: {
        label: t.total,
        value: `${amountText(totals.totalTtcCents, startingFrom)} (${vatText})`,
      },
      note: t.note,
    },
  };
}
