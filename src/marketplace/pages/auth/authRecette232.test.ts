import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESS_LINK_MESSAGES } from "@/marketplace/auth/accessLink";
import { accountCopy } from "./accountCopy";

/** Corrections de la revue Codex de #232 (7 décembre 2026). */
describe("connexion et inscription — corrections de la revue #232", () => {
  const page = readFileSync(join(__dirname, "MaReliureAuthPage.tsx"), "utf8");
  const route = readFileSync(join(__dirname, "../../../routes/auth.tsx"), "utf8");
  const activation = readFileSync(join(__dirname, "../../../routes/_authenticated/activer-mon-atelier.tsx"), "utf8");

  it("affiche les refus du lien et du code dans la langue de la page", () => {
    expect(page).not.toMatch(/setProblem\(result\.message\)/);
    for (const locale of ["en", "de", "it", "es"] as const) {
      const messages = accountCopy("FINE_BINDERY", locale).messages;
      for (const key of Object.keys(ACCESS_LINK_MESSAGES) as (keyof typeof ACCESS_LINK_MESSAGES)[]) {
        expect(messages[key], `${locale}.${key}`).toBeTruthy();
        expect(messages[key], `${locale}.${key}`).not.toBe(ACCESS_LINK_MESSAGES[key]);
      }
    }
    expect(accountCopy("MA_RELIURE").messages).toBe(ACCESS_LINK_MESSAGES);
  });

  it("garde la langue de Fine Bindery dans le lien de retour", () => {
    expect(page).toMatch(/requestAccessLink\([^)]*redirectLocale\)/);
  });

  it("propose le nouveau mot de passe aussi au retour par le lien", () => {
    expect(page).toContain("markPasswordRecovery(email)");
    expect(route).toContain("takePasswordRecovery(data.session.user.email)");
    expect(route).toContain("recoverPassword={recovering}");
  });

  it("ne reprend l'inscription que pour l'adresse de la session vérifiée", () => {
    expect(page).toMatch(/savePendingWorkshopSignup\(email,/);
    expect(activation).toContain("takePendingWorkshopSignup(data.session?.user.email)");
  });

  it("donne aux onglets le motif clavier complet et le focus au code", () => {
    expect(page).toContain('aria-controls="mr-account-panel"');
    expect(page).toContain('role: "tabpanel"');
    expect(page).toMatch(/tabIndex=\{binderView === view \? 0 : -1\}/);
    expect(page).toContain('"ArrowRight"');
    expect(page.match(/autoFocus/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("traduit la page d'activation pour Fine Bindery", () => {
    for (const needle of ["FineBinderyWorkspaceProvider", "FineBinderyHeader", "Create my workshop", "Werkstatt anlegen"]) {
      expect(activation).toContain(needle);
    }
  });

  it("corrige l'italien de l'encart", () => {
    expect(accountCopy("FINE_BINDERY", "it").perks.join(" ")).toContain("raccogliere le richieste");
    expect(accountCopy("FINE_BINDERY", "it").perks.join(" ")).not.toContain("presa progetto");
  });
});
