import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Supa } from "@/build/services/adminAuth.server";
import { workshopAudience, workshopLanguage } from "./workshopAudience";

const h = vi.hoisted(() => ({ send: vi.fn(), guard: vi.fn() }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: h.send }));
vi.mock("@/marketplace/stripe/stripeClient.server", () => ({ assertExpectedStripeAccount: h.guard }));

describe("langue d'un atelier", () => {
  it("suit le pays, la France par défaut", () => {
    expect(workshopLanguage("DE")).toBe("de");
    expect(workshopLanguage("at")).toBe("de");
    expect(workshopLanguage("IT")).toBe("it");
    expect(workshopLanguage("ES")).toBe("es");
    expect(workshopLanguage("BE")).toBe("fr");
    expect(workshopLanguage("GB")).toBe("en");
    expect(workshopLanguage(null)).toBe("fr");
  });

  it("Ma Reliure reste en français ; hors pays francophones, Fine Bindery", () => {
    expect(workshopAudience("FR")).toEqual({ brand: "MA_RELIURE", language: "fr", emailLocale: "fr-FR" });
    expect(workshopAudience("DE")).toEqual({ brand: "FINE_BINDERY", language: "de", emailLocale: "de-DE" });
    expect(workshopAudience("DE", "MA_RELIURE")).toEqual({ brand: "MA_RELIURE", language: "fr", emailLocale: "fr-FR" });
    expect(workshopAudience("FR", "FINE_BINDERY")).toEqual({ brand: "FINE_BINDERY", language: "fr", emailLocale: "fr-FR" });
  });
});

function fixture(countryCode: string | null) {
  const upserts: Array<Record<string, unknown>> = [];
  const chain = (data: unknown) => {
    const result = { data, error: null };
    const q = { eq: vi.fn(() => q), single: vi.fn(async () => result), maybeSingle: vi.fn(async () => result), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
    return q;
  };
  const sb = {
    rpc: vi.fn().mockResolvedValue({ data: "lease", error: null }),
    auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "owner@example.com" } } }) } },
    from: vi.fn((table: string) => ({
      upsert: vi.fn((value: Record<string, unknown>) => { upserts.push(value); return Promise.resolve({ error: null }); }),
      select: vi.fn(() => chain(table === "marketplace_binders" ? { user_id: "owner", is_demo: false, country_code: countryCode } : { sent_at: null, captured_at: null })),
      update: vi.fn(() => chain(null)),
    })),
  };
  return { sb: sb as unknown as Supa, upserts };
}

describe("notification d'atelier dans sa langue", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.stubEnv("WORKSHOP_NOTICE_TEST_CAPTURE", "false");
    h.send.mockResolvedValue({ sent: true });
  });

  it("une proposition à un atelier allemand part en allemand, signée Fine Bindery", async () => {
    const { notifyWorkshop } = await import("./workshopNotices.server");
    const { workshopOfferNotice } = await import("./offerNotices.server");
    const f = fixture("DE");
    await notifyWorkshop(f.sb, workshopOfferNotice({ caseId: "case-1", binderId: "b-de", offeredAt: "2026-12-07T10:00:00Z", reference: "FB-042", brand: "FINE_BINDERY" }));
    const [, , options] = h.send.mock.calls[0];
    expect(options.brand).toBe("FINE_BINDERY");
    expect(options.templateData).toMatchObject({
      brandName: "Fine Bindery",
      locale: "de-DE",
      heading: "Neues Projektangebot — FB-042",
      ctaLabel: "Angebot ansehen",
    });
    expect(options.templateData.intro).toContain("Fine Bindery bietet Ihnen das Projekt FB-042 an");
    expect(f.upserts[0]).toMatchObject({ heading: "Neues Projektangebot — FB-042" });
  });

  it("un atelier français sur Ma Reliure garde le texte d'origine", async () => {
    const { notifyWorkshop } = await import("./workshopNotices.server");
    const f = fixture("FR");
    await notifyWorkshop(f.sb, { id: "n-fr", binderId: "b-fr", heading: "Résiliation de votre abonnement", intro: "Votre abonnement est terminé. Vos documents historiques restent consultables et téléchargeables." });
    expect(h.send.mock.calls[0][2].templateData).toMatchObject({
      brandName: "Ma Reliure",
      locale: "fr-FR",
      heading: "Résiliation de votre abonnement",
      ctaLabel: "Ouvrir mon atelier",
      ctaUrl: "https://mareliure.fr/atelier/abonnement",
    });
  });

  it("une notification d'abonnement sans marque, pour un atelier italien, ouvre Fine Bindery en italien", async () => {
    const { notifyWorkshop } = await import("./workshopNotices.server");
    const f = fixture("IT");
    await notifyWorkshop(f.sb, { id: "n-it", binderId: "b-it", heading: "Votre facture d’abonnement est disponible", intro: "Le paiement est enregistré. Votre facture est disponible dans votre espace atelier." });
    expect(h.send.mock.calls[0][2]).toMatchObject({ brand: "FINE_BINDERY" });
    expect(h.send.mock.calls[0][2].templateData).toMatchObject({
      locale: "it-IT",
      heading: "La fattura dell’abbonamento è disponibile",
      ctaLabel: "Apri il mio laboratorio",
    });
    expect(h.send.mock.calls[0][2].templateData.ctaUrl).toMatch(/^https:\/\/[^/]*finebindery\.com\/atelier\/abonnement$/);
  });
});

describe("e-mails de connexion et d'invitation", () => {
  it("le hook reprend la langue de la page Fine Bindery, jamais pour Ma Reliure", async () => {
    const { resolveHookAudience } = await import("@/marketplace/auth/authEmailHook.server");
    expect(resolveHookAudience("https://finebindery.com/auth?space=atelier&locale=de", "FINE_BINDERY")).toEqual({ locale: "de-DE", workshop: true });
    expect(resolveHookAudience("https://finebindery.com/auth", "FINE_BINDERY")).toEqual({ locale: "en-US", workshop: false });
    expect(resolveHookAudience("https://mareliure.fr/auth?locale=de", "MA_RELIURE")).toEqual({ locale: "fr-FR", workshop: false });
  });

  it("l'invitation Fine Bindery part dans la langue et vers le domaine de l'atelier", async () => {
    const { template } = await import("@/lib/email-templates/binder-invitation");
    const subject = template.subject as (data: Record<string, unknown>) => string;
    expect(subject({ workshopName: "Buchbinderei Kurz", brand: "FINE_BINDERY", locale: "de-DE" })).toBe("Ihr Zugang zu Buchbinderei Kurz auf Fine Bindery");
    expect(subject({ workshopName: "Atelier Ferrière" })).toBe("Rejoignez Atelier Ferrière sur Ma Reliure");
  });
});
