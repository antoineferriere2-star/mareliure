import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/**
 * Depuis le pivot du 22 novembre 2026, l'atelier est seul vendeur : son espace ne parle plus
 * d'accès au réseau, de projets confiés ni de frais de plateforme (signalé le 7 décembre 2026).
 * Les écrans des projets vendus par Oppe avant le pivot restent, pour l'historique.
 */
describe("espace atelier sans l'ancien modèle", () => {
  it("n'affiche plus l'attente d'autorisation des projets du réseau", () => {
    expect(read("src/routes/_authenticated/atelier/route.tsx")).not.toContain("copy.pending");
    const copy = read("src/marketplace/i18n/FineBinderyWorkspaceContext.tsx");
    expect(copy).not.toMatch(/pendingBody|projets du réseau|Network project access/);
  });

  it("présente les demandes comme reçues, pas confiées", () => {
    const leads = read("src/marketplace/pages/binder/LeadsPage.tsx");
    expect(leads).toContain('eyebrow: "Demandes reçues"');
    expect(leads).not.toMatch(/Projets confiés|Entrusted projects|Anvertraute|affidati|confiados/);
  });

  it("ne parle ni de réseau ni de plateforme sur la page vitrine et les règlements", () => {
    expect(read("src/marketplace/pages/binder/PublicProfilePage.tsx")).not.toMatch(/FineBindery Network|recherche du réseau|jargon de plateforme/);
    for (const file of ["src/marketplace/pages/binder/quotes/DocumentPages.tsx", "src/marketplace/pages/binder/quotes/ExternalSettlementPanel.tsx"]) {
      expect(read(file), file).not.toMatch(/Frais de paiement plateforme|Client propre :/);
    }
  });
  it("ne montre la note sur les anciens paiements qu'aux ateliers qui en ont eu", () => {
    expect(read("src/marketplace/pages/binder/WorkshopConnectPanel.tsx")).toContain("{hasLegacyPayments && <p");
    expect(read("src/marketplace/pages/binder/WorkshopSubscriptionPage.tsx")).toContain("hasLegacyPayments={query.data.feeDocuments.length > 0}");
  });

  it("le portail client anglais parle de l'atelier, pas d'une prise en charge par la marque", () => {
    expect(read("src/marketplace/customer/customerPresentation.ts")).not.toMatch(/entrusted to us|entrust us/);
  });
});
