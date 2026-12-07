/**
 * Le prix de l'atelier, modifiable directement dans la grille : on tape le
 * montant, il est enregistré en quittant la case ou avec Entrée ; Échap
 * revient au prix enregistré. Les cas rares (ajustement en %, retour « sur
 * étude ») restent dans « Autres options » de la ligne.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { saveMyPriceOverride } from "@/marketplace/services/binderPricingCatalog.data.functions";
import type { BinderPricingCatalogItem } from "@/marketplace/pricing/binderPricingCatalog";
import { centsToEuroInput, parseEurosToCents } from "@/marketplace/quotes/quoteFormat";
import { FIELD } from "../quoteUi";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";

export type Status = "idle" | "saving" | "saved" | "invalid" | "failed";

export function inlinePriceDraft(cents: number | null): string {
  return cents === null ? "" : centsToEuroInput(cents);
}

/** Ce qu'il faut faire d'une saisie : rien, la refuser, ou enregistrer ce montant. */
export function inlinePriceDecision(draft: string, currentCents: number | null): { kind: "unchanged" } | { kind: "invalid" } | { kind: "save"; cents: number } {
  const trimmed = draft.trim();
  if (trimmed === "") return currentCents === null ? { kind: "unchanged" } : { kind: "invalid" };
  const cents = parseEurosToCents(trimmed);
  if (cents === null) return { kind: "invalid" };
  if (cents === currentCents) return { kind: "unchanged" };
  return { kind: "save", cents };
}

/**
 * Quand le prix enregistré change sans passer par cette case (action groupée,
 * « Revenir au tarif »), une erreur affichée ne correspond plus à rien : on
 * l'efface. Un « Enregistré ✓ » en cours, lui, vient de notre propre envoi.
 */
export function statusAfterPriceSync(status: Status): Status {
  return status === "invalid" || status === "failed" ? "idle" : status;
}

export function InlinePriceInput({
  item,
  currencySymbol = "€",
  onSaved,
}: {
  item: BinderPricingCatalogItem;
  currencySymbol?: string;
  onSaved: (next?: BinderPricingCatalogItem[]) => Promise<void>;
}) {
  const savePrice = useServerFn(saveMyPriceOverride);
  const t = useWorkshopText();
  const [draft, setDraft] = useState(() => inlinePriceDraft(item.effectivePriceCents));
  const [status, setStatus] = useState<Status>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Une action groupée ou « Revenir au tarif Ma Reliure » change le prix sous nos pieds.
  useEffect(() => {
    setDraft(inlinePriceDraft(item.effectivePriceCents));
    setStatus(statusAfterPriceSync);
  }, [item.effectivePriceCents]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const save = useMutation({
    mutationFn: (cents: number) => savePrice({ data: { pricingKey: item.pricingKey, unitPriceCents: cents } }),
    onMutate: () => setStatus("saving"),
    onSuccess: async (next) => {
      setStatus("saved");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setStatus("idle"), 2000);
      await onSaved(next);
    },
    onError: () => setStatus("failed"),
  });

  const commit = () => {
    const decision = inlinePriceDecision(draft, item.effectivePriceCents);
    if (decision.kind === "unchanged") { setStatus("idle"); return; }
    if (decision.kind === "invalid") { setStatus("invalid"); return; }
    save.mutate(decision.cents);
  };

  const manual = item.effectivePriceCents === null;
  const message =
    status === "saving" ? t("Enregistrement…")
    : status === "saved" ? t("Enregistré ✓")
    : status === "invalid" ? t("Montant invalide")
    : status === "failed" ? t("Non enregistré, réessayez")
    : null;

  return (
    <div className="min-w-0">
      <div className="relative">
        <input
          className={`${FIELD} h-10 pr-7 text-right font-semibold tabular-nums ${status === "invalid" || status === "failed" ? "border-destructive" : ""}`}
          inputMode="decimal"
          aria-label={t("Mon tarif pour {label} ({currency})", { label: item.label, currency: currencySymbol })}
          aria-invalid={status === "invalid" || status === "failed" ? true : undefined}
          placeholder={manual ? t("Sur étude") : undefined}
          value={draft}
          disabled={save.isPending}
          onChange={(event) => { setDraft(event.target.value); if (status !== "saving") setStatus("idle"); }}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); commit(); }
            if (event.key === "Escape") { setDraft(inlinePriceDraft(item.effectivePriceCents)); setStatus("idle"); }
          }}
        />
        <span aria-hidden="true" className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{currencySymbol}</span>
      </div>
      <p role="status" aria-live="polite" className={`mt-0.5 min-h-4 text-[0.68rem] ${status === "invalid" || status === "failed" ? "text-destructive" : "text-emerald-700"}`}>{message}</p>
    </div>
  );
}
