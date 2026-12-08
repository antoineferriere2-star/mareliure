import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { requestLinkUrl } from "./RequestLinkCard";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("lien de demande de l'atelier", () => {
  it("pointe vers /a/<slug> sur le domaine affiché", () => {
    expect(requestLinkUrl("https://mareliure.fr", "atelier-ferriere")).toBe("https://mareliure.fr/a/atelier-ferriere");
    expect(requestLinkUrl("https://finebindery.com/", "buchbinderei-kurz")).toBe("https://finebindery.com/a/buchbinderei-kurz");
  });
  it("est visible sur l'accueil de l'espace atelier", () => {
    expect(read("src/marketplace/pages/binder/BinderDashboardPage.tsx")).toContain("<RequestLinkCard />");
  });
  it("n'est réservé ni pour un atelier suspendu ou refusé, ni pour un atelier de test", () => {
    const server = read("src/marketplace/services/fineBinderyProfile.data.functions.ts");
    const fn = server.split("export const ensureMyRequestLink")[1].split("\nexport const ")[0];
    expect(fn).toMatch(/if \(!workshopCanWork\(binder\.status\)\) return \{ slug: null, reason: "blocked" \}/);
    expect(fn).toMatch(/if \(await isTestWorkshop\(sb, binder\.id\)\) return \{ slug: null, reason: "test" \}/);
    expect(fn).toContain('.is("personal_referral_slug", null)');
  });
});
