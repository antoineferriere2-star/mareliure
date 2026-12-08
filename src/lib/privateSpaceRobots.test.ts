import { describe, expect, it } from "vitest";
import { isPrivateSpacePath, withPrivateSpaceRobots } from "./privateSpaceRobots";

describe("withPrivateSpaceRobots", () => {
  it("reconnaît les espaces connectés, avec ou sans sous-chemin", () => {
    for (const path of ["/atelier", "/atelier/devis/1", "/admin", "/build/missions", "/portal", "/mes-livres", "/activer-mon-atelier", "/auth"]) {
      expect(isPrivateSpacePath(path)).toBe(true);
    }
  });

  it("laisse indexables les pages publiques voisines", () => {
    for (const path of ["/", "/tarifs", "/ateliers/reliure-ferriere", "/candidature-atelier", "/conditions-ateliers", "/en/fine-binding", "/a/ferriere", "/authors"]) {
      expect(isPrivateSpacePath(path)).toBe(false);
    }
  });

  it("ajoute l'en-tête sans toucher au statut ni au corps", async () => {
    const response = withPrivateSpaceRobots("/atelier", new Response("coquille", { status: 200, headers: { "content-type": "text/html" } }));
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(response.headers.get("content-type")).toBe("text/html");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("coquille");
  });

  it("ne modifie pas une page publique", () => {
    const original = new Response("ok");
    expect(withPrivateSpaceRobots("/tarifs", original)).toBe(original);
  });
});
