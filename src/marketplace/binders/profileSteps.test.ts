import { describe, expect, it } from "vitest";
import { firstIncompleteStep, isHttpAddress, normalizeWebAddress, profileSaveValues, stepMissing } from "./profileSteps";

const complete = {
  workshopName: "Atelier du Quai",
  professionalName: "Camille Martin",
  city: "Tours",
  professionalEmail: null,
  websiteUrl: null,
  instagramUrl: null,
  bio: "Reliure et restauration de livres depuis quinze ans.",
  skills: ["restauration"],
  languages: ["fr"],
};

describe("page atelier en trois étapes", () => {
  it("un atelier neuf commence à la première étape", () => {
    expect(firstIncompleteStep({ ...complete, city: "", bio: "", skills: [] })).toBe(1);
  });

  it("passe à la deuxième quand l'atelier est identifié, puis à l'aperçu", () => {
    expect(firstIncompleteStep({ ...complete, bio: "", skills: [] })).toBe(2);
    expect(firstIncompleteStep(complete)).toBe(3);
  });

  it("dit ce qui manque, étape par étape", () => {
    expect(stepMissing({ ...complete, workshopName: " ", city: "" }, 1)).toEqual(["nom de l’atelier", "ville"]);
    expect(stepMissing({ ...complete, bio: "Court.", skills: [], languages: [] }, 2)).toHaveLength(3);
    expect(stepMissing(complete, 1)).toEqual([]);
    expect(stepMissing(complete, 2)).toEqual([]);
  });

  it("refuse une adresse e-mail ou web mal saisie avant l'envoi", () => {
    expect(stepMissing({ ...complete, professionalEmail: "camille@" }, 1)).toEqual(["une adresse e-mail valide"]);
    expect(stepMissing({ ...complete, websiteUrl: "mon atelier" }, 1)).toEqual(["une adresse web valide"]);
    expect(stepMissing({ ...complete, websiteUrl: "www.atelier.fr" }, 1)).toEqual([]);
  });

  it("complète une adresse web saisie sans https", () => {
    expect(normalizeWebAddress("www.atelier.fr")).toBe("https://www.atelier.fr");
    expect(normalizeWebAddress("http://atelier.fr")).toBe("http://atelier.fr");
    expect(normalizeWebAddress("  ")).toBeNull();
  });

  it("n'accepte pour la page publique que des liens http", () => {
    expect(isHttpAddress("https://www.atelier.fr")).toBe(true);
    expect(isHttpAddress("javascript:alert(1)")).toBe(false);
    expect(isHttpAddress("data:text/html,bonjour")).toBe(false);
  });

  it("enregistre la première étape sans attendre la présentation", () => {
    const values = profileSaveValues({ ...complete, bio: "", skills: [], languages: [] }, "", "fr");
    expect(values.bio).toBe("");
    expect(values.languages).toEqual(["fr"]);
  });

  it("une présentation trop courte n'efface pas celle déjà enregistrée", () => {
    expect(profileSaveValues({ ...complete, bio: "Court." }, complete.bio, "fr").bio).toBe(complete.bio);
  });
});
