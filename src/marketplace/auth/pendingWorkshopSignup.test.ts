import { describe, expect, it } from "vitest";
import {
  PENDING_WORKSHOP_SIGNUP_KEY,
  PENDING_WORKSHOP_SIGNUP_TTL_MS,
  savePendingWorkshopSignup,
  takePendingWorkshopSignup,
} from "./pendingWorkshopSignup";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe("inscription atelier en attente", () => {
  it("garde le nom, l'atelier et la ville par adresse, jamais de mot de passe", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup(" Jeanne@Example.test ", { displayName: " Jeanne Dupont ", workshopName: "Atelier du Livre", city: " Orléans " }, 1000, storage);
    expect(storage.map.get(PENDING_WORKSHOP_SIGNUP_KEY) ?? "").not.toMatch(/password/i);
    expect(takePendingWorkshopSignup("jeanne@example.test", 2000, storage)).toEqual({
      displayName: "Jeanne Dupont",
      workshopName: "Atelier du Livre",
      city: "Orléans",
    });
  });

  it("ne sert qu'une fois", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup("a@example.test", { displayName: "Jeanne", workshopName: "Atelier" }, 0, storage);
    expect(takePendingWorkshopSignup("a@example.test", 0, storage)).not.toBeNull();
    expect(takePendingWorkshopSignup("a@example.test", 0, storage)).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it("ne mélange pas deux inscriptions faites dans deux onglets", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup("a@example.test", { displayName: "Alice", workshopName: "Atelier A", city: "Lyon" }, 0, storage);
    savePendingWorkshopSignup("b@example.test", { displayName: "Bruno", workshopName: "Atelier B", city: "Nantes" }, 1, storage);
    expect(takePendingWorkshopSignup("a@example.test", 2, storage)).toEqual({ displayName: "Alice", workshopName: "Atelier A", city: "Lyon" });
    expect(takePendingWorkshopSignup("b@example.test", 2, storage)).toEqual({ displayName: "Bruno", workshopName: "Atelier B", city: "Nantes" });
  });

  it("ne donne rien à un autre compte, ni sans adresse vérifiée", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup("a@example.test", { displayName: "Alice", workshopName: "Atelier A" }, 0, storage);
    expect(takePendingWorkshopSignup("c@example.test", 0, storage)).toBeNull();
    expect(takePendingWorkshopSignup(null, 0, storage)).toBeNull();
    expect(takePendingWorkshopSignup("a@example.test", 0, storage)).not.toBeNull();
  });

  it("expire après 24 heures et nettoie les entrées abandonnées", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup("a@example.test", { displayName: "Alice", workshopName: "Atelier" }, 0, storage);
    expect(takePendingWorkshopSignup("b@example.test", PENDING_WORKSHOP_SIGNUP_TTL_MS + 1, storage)).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it("ignore une entrée corrompue ou l'ancien format sans adresse", () => {
    const storage = memoryStorage();
    storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, "{pas du json");
    expect(takePendingWorkshopSignup("a@example.test", 0, storage)).toBeNull();
    storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, JSON.stringify({ displayName: "Alice", workshopName: "Atelier", savedAt: 0 }));
    expect(takePendingWorkshopSignup("a@example.test", 0, storage)).toBeNull();
    expect(takePendingWorkshopSignup("a@example.test", 0, null)).toBeNull();
    expect(() => savePendingWorkshopSignup("a@example.test", { displayName: "Alice", workshopName: "Atelier" }, 0, null)).not.toThrow();
  });
});
