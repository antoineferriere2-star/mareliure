import { describe, expect, it } from "vitest";
import { workshopCanWork } from "./workshopStatus";

describe("statut d'atelier depuis le pivot", () => {
  it("un atelier inscrit travaille sans attendre de validation Ma Reliure", () => {
    for (const status of ["draft", "pending_review", "approved"]) expect(workshopCanWork(status), status).toBe(true);
  });
  it("un atelier refusé ou suspendu est coupé", () => {
    for (const status of ["rejected", "suspended", null, undefined, ""]) expect(workshopCanWork(status), String(status)).toBe(false);
  });
});
