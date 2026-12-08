import { describe, expect, it } from "vitest";
import { canonicalRedirectUrl } from "./wwwRedirect";

describe("canonicalRedirectUrl", () => {
  it("retire les pages de l'ancien modèle de mise en relation (301 vers l'accueil)", () => {
    for (const path of ["/partenaires-relieurs", "/reparation-de-livres", "/restauration-de-livres-anciens", "/reliure-de-livres", "/dorure-et-finitions", "/reliure-de-creation", "/etuis-et-boites"]) {
      expect(canonicalRedirectUrl(`https://mareliure.fr${path}`)).toBe("https://mareliure.fr/");
    }
  });

  it("coupe le parcours générique de dépôt de livre, mais garde le lien d'un atelier", () => {
    const generic = "https://mareliure.fr/m/reliure-marketplace-token-000001";
    expect(canonicalRedirectUrl(generic)).toBe("https://mareliure.fr/");
    expect(canonicalRedirectUrl(`${generic}?utm=x`)).toBe("https://mareliure.fr/");
    expect(canonicalRedirectUrl(`${generic}?ref=atelier-test`)).toBeNull();
    // Fine Bindery et l'atelier Ferrière gardent leur propre parcours.
    expect(canonicalRedirectUrl("https://finebindery.com/m/fine-bindery-intake-token-000001")).toBeNull();
  });

  it("redirige www.finebindery.com vers finebindery.com, chemin et requête conservés", () => {
    expect(canonicalRedirectUrl("https://www.finebindery.com/legal-notice?x=1")).toBe(
      "https://finebindery.com/legal-notice?x=1",
    );
  });

  it("redirige www.mareliure.fr vers mareliure.fr", () => {
    expect(canonicalRedirectUrl("https://www.mareliure.fr/tarifs")).toBe(
      "https://mareliure.fr/tarifs",
    );
  });

  it("ne redirige pas une URL déjà canonique", () => {
    expect(canonicalRedirectUrl("https://finebindery.com/en")).toBeNull();
    expect(canonicalRedirectUrl("https://finebindery.com/fr/professionals")).toBeNull();
    expect(canonicalRedirectUrl("https://finebindery.com/legal-notice")).toBeNull();
    expect(canonicalRedirectUrl("https://mareliure.fr/")).toBeNull();
    expect(canonicalRedirectUrl("https://mareliure.fr/tarifs")).toBeNull();
  });

  it("redirige la racine de finebindery.com vers /en, requête conservée", () => {
    expect(canonicalRedirectUrl("https://finebindery.com/")).toBe("https://finebindery.com/en");
    expect(canonicalRedirectUrl("https://finebindery.com/?utm_source=x")).toBe("https://finebindery.com/en?utm_source=x");
    expect(canonicalRedirectUrl("http://www.finebindery.com/")).toBe("https://finebindery.com/en");
  });

  it("renvoie une page propre à une marque vers son domaine", () => {
    expect(canonicalRedirectUrl("https://finebindery.com/tarifs")).toBe("https://mareliure.fr/tarifs");
    expect(canonicalRedirectUrl("https://finebindery.com/candidature-atelier")).toBe("https://mareliure.fr/candidature-atelier");
    expect(canonicalRedirectUrl("http://www.finebindery.com/mentions-legales")).toBe("https://mareliure.fr/mentions-legales");
    expect(canonicalRedirectUrl("https://mareliure.fr/en")).toBe("https://finebindery.com/en");
    expect(canonicalRedirectUrl("https://mareliure.fr/de/professionals")).toBe("https://finebindery.com/de/professionals");
    expect(canonicalRedirectUrl("https://mareliure.fr/terms-of-sale")).toBe("https://finebindery.com/terms-of-sale");
  });

  it("laisse sur place les pages partagées par les deux marques", () => {
    for (const path of ["/auth", "/portal", "/mes-livres", "/atelier/x", "/_serverFn/abc", "/assets/app.js", "/sitemap.xml", "/english"]) {
      expect(canonicalRedirectUrl(`https://finebindery.com${path}`)).toBeNull();
      expect(canonicalRedirectUrl(`https://mareliure.fr${path}`)).toBeNull();
    }
    expect(canonicalRedirectUrl("https://mareliure.fr/")).toBeNull();
  });

  it("redirige les anciennes adresses vers leur page actuelle, sur les deux domaines (audit SEO du 12 octobre 2026)", () => {
    for (const host of ["https://mareliure.fr", "https://finebindery.com", "http://www.finebindery.com"]) {
      expect(canonicalRedirectUrl(`${host}/reliure`)).toBe("https://mareliure.fr/");
      expect(canonicalRedirectUrl(`${host}/professionnels`)).toBe("https://finebindery.com/fr");
      expect(canonicalRedirectUrl(`${host}/fine-bindery/`)).toBe("https://finebindery.com/en");
    }
    expect(canonicalRedirectUrl("https://mareliure.fr/reliure?utm_source=x")).toBe("https://mareliure.fr/?utm_source=x");
  });

  it("rattache les conditions ateliers à Ma Reliure", () => {
    expect(canonicalRedirectUrl("https://finebindery.com/conditions-ateliers")).toBe("https://mareliure.fr/conditions-ateliers");
    expect(canonicalRedirectUrl("https://mareliure.fr/conditions-ateliers")).toBeNull();
  });

  it("n'applique les anciennes adresses qu'aux domaines connus", () => {
    expect(canonicalRedirectUrl("http://localhost:8080/reliure")).toBeNull();
    expect(canonicalRedirectUrl("https://metre-pro.com/professionnels")).toBeNull();
  });

  it("ne redirige pas un hôte www. inconnu — jamais deviner une marque", () => {
    expect(canonicalRedirectUrl("https://www.example.com/")).toBeNull();
    expect(canonicalRedirectUrl("https://www.metre-pro.com/")).toBeNull();
  });

  it("passe en https les domaines connus, avec ou sans www., en un seul saut", () => {
    expect(canonicalRedirectUrl("http://mareliure.fr/tarifs?x=1")).toBe("https://mareliure.fr/tarifs?x=1");
    expect(canonicalRedirectUrl("http://www.finebindery.com/fr")).toBe("https://finebindery.com/fr");
  });

  it("ne touche jamais au http d'un hôte inconnu (développement local, prévisualisation)", () => {
    expect(canonicalRedirectUrl("http://localhost:8098/")).toBeNull();
    expect(canonicalRedirectUrl("http://example.com/")).toBeNull();
  });

  it("retire la barre oblique finale en une seule 301 (audit du 8 décembre 2026)", () => {
    expect(canonicalRedirectUrl("https://mareliure.fr/tarifs/")).toBe("https://mareliure.fr/tarifs");
    expect(canonicalRedirectUrl("https://finebindery.com/en/")).toBe("https://finebindery.com/en");
    expect(canonicalRedirectUrl("https://finebindery.com/en/fine-binding//?x=1")).toBe("https://finebindery.com/en/fine-binding?x=1");
    expect(canonicalRedirectUrl("http://www.mareliure.fr/demonstration/")).toBe("https://mareliure.fr/demonstration");
    expect(canonicalRedirectUrl("https://mareliure.fr/")).toBeNull();
    expect(canonicalRedirectUrl("http://localhost:3000/tarifs/")).toBeNull();
  });

  it("ne jette pas sur une URL malformée", () => {
    expect(canonicalRedirectUrl("not a url")).toBeNull();
  });
});
