import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PARTNER_FAQ } from "@/marketplace/pages/landing/partnersContent";
import { SUBSCRIPTION_LABEL, WORKSHOP_OFFER, formatHtPrice } from "./workshopOffer";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("l'offre atelier", () => {
  it("fixe le seul revenu d'Oppe : 19,90 € HT par mois, et aucun paiement en ligne ouvert", () => {
    expect(formatHtPrice(1990)).toBe("19,90 € HT");
    expect(SUBSCRIPTION_LABEL).toBe("19,90 € HT par mois");
    expect(WORKSHOP_OFFER.onlinePaymentOpen).toBe(false);
  });

  it("annonce l'essai de 14 jours et conserve les gratuités historiques, sans ancien prix", () => {
    const faq = PARTNER_FAQ.map((item) => item.answer).join(" ");
    expect(faq).toContain("19,90 € HT");
    expect(faq).toContain("Essai gratuit de 14 jours");
    expect(faq).not.toMatch(/18 € TTC|15 € HT/);
    expect(faq).toContain("gardent la gratuité tant qu'ils n'ont pas accepté expressément");
  });

  it("dit que l'atelier vend et que le client le règle directement, sans frais Oppe", () => {
    const faq = PARTNER_FAQ.map((item) => item.answer).join(" ");
    expect(faq).toMatch(/Oppe n'encaisse aucun paiement et ne prélève aucun frais/);
    expect(faq).not.toMatch(/Oppe prélève|2,50 € HT/);
  });

  it("ne garde aucune formulation contradictoire dans les contenus publics", () => {
    const sources = [
      "src/marketplace/pages/landing/partnersContent.ts",
      "src/marketplace/pages/partners/PartnersLanding.tsx",
      "src/routes/partenaires-relieurs.tsx",
    ].map(read).join("\n");
    for (const forbidden of [/Gratuit pour votre atelier/, /0 € par mois/, /outil gratuit/i, /commission de paiement plateforme/, /rémunération plateforme/, /modèle envisagé/]) {
      expect(sources).not.toMatch(forbidden);
    }
  });

  it("les pages françaises disent que l'atelier est seul vendeur et qu'Oppe n'encaisse rien", () => {
    const legal = read("src/marketplace/pages/legal/LegalPages.tsx");
    for (const needle of ["Chaque atelier est seul vendeur", "n'encaisse aucun paiement", "ne vend plus de prestation au client final", "l'atelier est responsable de vos données"]) {
      expect(legal).toContain(needle);
    }
    for (const gone of ["vous ne le choisissez pas lors de votre commande", "Vous l'acceptez expressément", "L'atelier qui réalise le travail ne vous facture rien", "Transport aller-retour (option)"]) {
      expect(legal).not.toContain(gone);
    }
  });

  it("les pages anglaises de Fine Bindery disent que l'atelier est seul vendeur", () => {
    const legal = read("src/marketplace/pages/legal/LegalPages.tsx");
    for (const needle of ["Each workshop is the sole seller", "collects no payment", "no longer sells a service to the end customer", "that workshop is responsible for your data"]) {
      expect(legal).toContain(needle);
    }
    for (const gone of ["Fine Bindery chooses the craft workshop", "You accept it expressly", "does not invoice you", "Round-trip shipping (option)"]) {
      expect(legal).not.toContain(gone);
    }
  });

  it("le prix de Fine Bindery est en euros dans les cinq langues, sans prix en dollars", () => {
    const home = read("src/marketplace/i18n/locales/homeCopy.ts");
    expect(home).not.toMatch(/19[.,]90 ?$|$ ?19[.,]90/);
    expect(home.match(/19[.,]90 €|€19.90/g)?.length).toBeGreaterThanOrEqual(5);
  });
});
