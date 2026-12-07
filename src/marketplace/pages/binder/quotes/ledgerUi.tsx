/** Éléments partagés par l'encadré de l'atelier et la vue d'administration des archives. */
import type { ComponentType, ReactNode } from "react";
import type { useArchivePeriod } from "./ledgerPeriod";
import type { IntegrityProblem, IntegrityReport } from "@/marketplace/ledger/integrity";

import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { wt } from "@/marketplace/i18n/workshopTextMarker";
const PROBLEM_LABELS: Record<IntegrityProblem["problem"], string> = {
  seq_gap: wt("Une entrée manque dans la suite du journal"),
  prev_hash_mismatch: wt("Une entrée ne prolonge pas la précédente"),
  canonical_mismatch: wt("Le contenu d'une entrée a été modifié"),
  hash_mismatch: wt("L'empreinte d'une entrée ne correspond plus"),
  document_missing: wt("Une pièce journalisée n'existe plus"),
  document_modified: wt("Une pièce a été modifiée après son émission"),
  pdf_hash_changed: wt("L'empreinte d'un PDF rangé a changé"),
  document_not_journaled: wt("Une pièce émise n'est pas au journal"),
  refund_not_journaled: wt("Un remboursement n'est pas au journal"),
  entry_in_closed_period: wt("Une entrée est datée d'une période déjà close"),
};
const MONTHS = Array.from({ length: 12 }, (_, i) => i);
const monthName = (locale: string, i: number) => new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, i, 1)));

export function IntegrityResult({ report }: { report: IntegrityReport }) {
  const t = useWorkshopText();
  const at = new Date(report.verified_at).toLocaleString(t.locale, { timeZone: "Europe/Paris" });
  if (report.ok) {
    return (
      <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm">
        {t("Aucune anomalie :")}{" "}{report.entries}{" "}{t("entrée(s) recalculée(s), le")}{" "}{at}{t(". Dernière empreinte")}{" "}
        <code className="break-all text-xs">{report.last_hash}</code>.
      </p>
    );
  }
  return (
    <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
      <p className="font-semibold">{report.problems.length}{" "}{t("anomalie(s) détectée(s) le")}{" "}{at}{t(". Ma Reliure est prévenue ; ne modifiez rien.")}</p>
      <ul className="mt-2 list-disc pl-5">
        {report.problems.slice(0, 20).map((p, i) => (
          <li key={i}>{PROBLEM_LABELS[p.problem] ? t(PROBLEM_LABELS[p.problem]) : p.problem}{p.seq ? t(" (entrée n° {n})", { n: p.seq }) : ""}</li>
        ))}
      </ul>
    </div>
  );
}

type FieldComponent = ComponentType<{ label: string; htmlFor: string; children: ReactNode }>;

export function ArchivePeriodFields({ period, idPrefix, Field, fieldClass }: {
  period: ReturnType<typeof useArchivePeriod>; idPrefix: string; Field: FieldComponent; fieldClass: string;
}) {
  const t = useWorkshopText();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={t("Année")} htmlFor={`${idPrefix}-year`}>
        <select id={`${idPrefix}-year`} className={fieldClass} value={period.value.year} onChange={(e) => period.setYear(Number(e.target.value))}>
          {period.years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </Field>
      <Field label={t("Période")} htmlFor={`${idPrefix}-month`}>
        <select id={`${idPrefix}-month`} className={fieldClass} value={period.value.month ?? ""} onChange={(e) => period.setMonth(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t("Année entière")}</option>
          {MONTHS.map((i) => <option key={i} value={i + 1}>{monthName(t.locale, i)}</option>)}
        </select>
      </Field>
    </div>
  );
}

