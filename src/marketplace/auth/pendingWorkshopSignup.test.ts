import { describe, expect, it } from "vitest";
import {
  PENDING_WORKSHOP_SIGNUP_KEY,
  PENDING_WORKSHOP_SIGNUP_TTL_MS,
  clearPendingWorkshopSignup,
  readPendingWorkshopSignup,
  savePendingWorkshopSignup,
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
  it("garde le nom, l'atelier et la ville, jamais de mot de passe", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup({ displayName: " Jeanne Dupont ", workshopName: "Atelier du Livre", city: " Orléans " }, 1000, storage);
    const raw = storage.map.get(PENDING_WORKSHOP_SIGNUP_KEY) ?? "";
    expect(raw).not.toMatch(/password/i);
    expect(readPendingWorkshopSignup(2000, storage)).toEqual({ displayName: "Jeanne Dupont", workshopName: "Atelier du Livre", city: "Orléans" });
  });

  it("omet une ville vide", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup({ displayName: "Jeanne", workshopName: "Atelier", city: "  " }, 1000, storage);
    expect(readPendingWorkshopSignup(1000, storage)).toEqual({ displayName: "Jeanne", workshopName: "Atelier" });
  });

  it("expire après 24 heures et efface l'entrée", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup({ displayName: "Jeanne", workshopName: "Atelier" }, 0, storage);
    expect(readPendingWorkshopSignup(PENDING_WORKSHOP_SIGNUP_TTL_MS + 1, storage)).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it("ignore une entrée corrompue ou incomplète", () => {
    const storage = memoryStorage();
    storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, "{pas du json");
    expect(readPendingWorkshopSignup(0, storage)).toBeNull();
    storage.setItem(PENDING_WORKSHOP_SIGNUP_KEY, JSON.stringify({ displayName: "J", workshopName: "Atelier", savedAt: 0 }));
    expect(readPendingWorkshopSignup(0, storage)).toBeNull();
  });

  it("s'efface et tolère l'absence de stockage", () => {
    const storage = memoryStorage();
    savePendingWorkshopSignup({ displayName: "Jeanne", workshopName: "Atelier" }, 0, storage);
    clearPendingWorkshopSignup(storage);
    expect(readPendingWorkshopSignup(0, storage)).toBeNull();
    expect(readPendingWorkshopSignup(0, null)).toBeNull();
    expect(() => savePendingWorkshopSignup({ displayName: "Jeanne", workshopName: "Atelier" }, 0, null)).not.toThrow();
  });
});
