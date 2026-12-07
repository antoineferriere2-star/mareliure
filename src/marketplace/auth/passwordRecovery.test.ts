import { describe, expect, it } from "vitest";
import { PASSWORD_RECOVERY_TTL_MS, markPasswordRecovery, takePasswordRecovery } from "./passwordRecovery";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe("récupération du mot de passe par lien", () => {
  it("propose le nouveau mot de passe à la même adresse, une seule fois", () => {
    const storage = memoryStorage();
    markPasswordRecovery(" Atelier@Example.test ", 0, storage);
    expect(takePasswordRecovery("atelier@example.test", 1000, storage)).toBe(true);
    expect(takePasswordRecovery("atelier@example.test", 1000, storage)).toBe(false);
  });

  it("ne le propose pas à une autre session, ni après une heure", () => {
    const storage = memoryStorage();
    markPasswordRecovery("a@example.test", 0, storage);
    expect(takePasswordRecovery("b@example.test", 0, storage)).toBe(false);
    markPasswordRecovery("a@example.test", 0, storage);
    expect(takePasswordRecovery("a@example.test", PASSWORD_RECOVERY_TTL_MS + 1, storage)).toBe(false);
    expect(takePasswordRecovery(null, 0, storage)).toBe(false);
  });

  it("ne garde que l'adresse et l'heure", () => {
    const storage = memoryStorage();
    markPasswordRecovery("a@example.test", 5, storage);
    expect(JSON.parse([...storage.map.values()][0])).toEqual({ email: "a@example.test", at: 5 });
  });
});
