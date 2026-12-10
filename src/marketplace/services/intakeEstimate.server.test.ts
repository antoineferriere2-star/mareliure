import { beforeEach, expect, it, vi } from "vitest";
import type { ProjectBrief } from "@/build/schema/brief";
import type { VisitorProjectSummary } from "@/build/schema/visitorSummary";
import { buildBinderPricingCatalog } from "@/marketplace/pricing/binderPricingCatalog";
import { WORK_ITEMS } from "@/marketplace/pricing/catalog";
import { attachIntakeEstimate } from "./intakeEstimate.server";
import { listBinderPricingCatalog } from "./binderPricingCatalog.server";

vi.mock("./binderPricingCatalog.server", () => ({ listBinderPricingCatalog: vi.fn() }));
vi.mock("./binderQuotes.server", () => ({ BinderQuotesError: class extends Error {} }));
vi.mock("@/build/services/operationalLog.server", () => ({ logOperationalError: vi.fn() }));

const summary = { locale: "fr-FR", itemsToConfirm: [{ label: "Devis atelier", value: "à fixer" }, { label: "Délai", value: "à convenir" }] } as unknown as VisitorProjectSummary;
const brief = { budgetAndTiming: [] } as unknown as ProjectBrief;
const answers = { intention: "belle_reliure", materiau: "demi_cuir", hauteur: 22 };

function db(result: { data?: unknown; error?: unknown }) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null, ...result }) };
  return { from: () => query } as never;
}
const settings = { intake_estimate_enabled: true, vat_regime: "FRANCHISE", default_vat_rate_bps: 0 };

beforeEach(() => {
  vi.mocked(listBinderPricingCatalog).mockResolvedValue(
    buildBinderPricingCatalog(
      WORK_ITEMS.map((work) => ({ pricing_key: work.key, default_unit_price_cents: 10_000, unit: "ouvrage", pricing_mode: "fixed" as const })),
      [],
    ),
  );
});

it("ajoute le prix au récapitulatif et au Dossier quand l'atelier l'a demandé", async () => {
  const result = await attachIntakeEstimate(db({ data: settings }), "atelier", answers as never, summary, brief);
  expect(result.summary.estimate?.lines).toHaveLength(1);
  expect(result.summary.itemsToConfirm.map((item) => item.label)).toEqual(["Délai"]);
  expect(result.brief.budgetAndTiming[0]?.label).toBe("Estimation affichée au visiteur");
});

it.each([
  ["réglage désactivé", { data: { ...settings, intake_estimate_enabled: false } }],
  ["aucun profil", { data: null }],
  ["colonne absente ou base en erreur", { error: { message: "column does not exist" } }],
])("laisse la demande telle quelle : %s", async (_name, response) => {
  const result = await attachIntakeEstimate(db(response), "atelier", answers as never, summary, brief);
  expect(result.summary).toBe(summary);
  expect(result.brief).toBe(brief);
});
