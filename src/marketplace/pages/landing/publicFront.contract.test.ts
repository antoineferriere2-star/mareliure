// Ce que le front public de Ma Reliure ne doit plus perdre (audit du 24 septembre 2026),
// vérifié sur le texte des sources, comme landingHonesty.test.ts.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MARELIURE_ENTRIES } from "@/marketplace/brand/brandPages";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8").replace(/\r\n/g, "\n");
/** Les commentaires racontent l'historique (« Page not found »…) : seul le code rendu compte. */
const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const METRE_ONLY_ROUTES = ["contact", "how-it-works", "pricing", "deck-builders", "example-project-brief", "free-inquiry-audit", "demo.deck-project", "private-beta", "privacy", "terms"];

describe("les pages de Métré Build sur mareliure.fr", () => {
  it.each(METRE_ONLY_ROUTES)("/%s est introuvable sur le déploiement Ma Reliure", (file) => {
    expect(read(`src/routes/${file}.tsx`)).toContain("beforeLoad: metreOnly");
  });

  it("la garde ne touche aucune page Ma Reliure", () => {
    const guarded = readdirSync(resolve(process.cwd(), "src/routes"))
      .filter((file) => file.endsWith(".tsx") && read(`src/routes/${file}`).includes("beforeLoad: metreOnly"))
      .map((file) => file.replace(/\.tsx$/, ""))
      .sort();
    expect(guarded).toEqual([...METRE_ONLY_ROUTES].sort());
    expect(read("src/lib/metreOnlyRoute.ts")).toContain("if (isMaReliure) throw notFound();");
  });
});

describe("la page introuvable et la page d'erreur", () => {
  const PAGES = stripComments(read("src/marketplace/pages/landing/MaReliureFallbackPages.tsx"));
  const ROOT = read("src/routes/__root.tsx");

  it("sont celles de Ma Reliure, en français, sur ce déploiement", () => {
    expect(ROOT).toContain("if (brand === \"MARELIURE\") return <MaReliureNotFound />;");
    expect(ROOT).toContain("if (brand === \"MARELIURE\") return <MaReliureError onRetry={retry} />;");
    expect(PAGES).toContain("Cette page n'existe pas, ou plus.");
    expect(PAGES).not.toMatch(/Page not found|Go home|Try again/);
  });

  it("offrent les sorties utiles : créer son compte atelier, les tarifs, l'accueil", () => {
    expect(PAGES).toContain("WORKSHOP_SIGNUP_HREF");
    expect(PAGES).not.toContain("IntakeCta");
    expect(PAGES).toContain('href="/tarifs"');
    expect(PAGES).toContain('href="/"');
  });
});

describe("le pied de page", () => {
  it("n'annonce plus comme à venir des CGV déjà publiées", () => {
    expect(read("src/marketplace/pages/landing/LandingChrome.tsx")).not.toContain("publiées avant l'ouverture du paiement");
  });
});

describe("le vocabulaire des pages lues par les ateliers", () => {
  it.each([
    "src/routes/candidature-atelier.tsx",
    "src/marketplace/pages/partners/PartnersLanding.tsx",
    "src/marketplace/pages/auth/MaReliureAuthPage.tsx",
  ])("%s ne parle ni de leads ni de formulaire", (file) => {
    const text = stripComments(read(file));
    // `lead=` est la prop « chapô » de SectionHead, pas le mot anglais.
    expect(text).not.toMatch(/\bleads\b|\b(le|un|du|des|les|aux) lead\b/i);
    expect(text).not.toMatch(/\bformulaire\b/i);
  });
});

describe("la candidature atelier", () => {
  const ROUTE = read("src/routes/candidature-atelier.tsx");

  it("est rendue côté serveur, puisqu'elle figure au plan du site", () => {
    expect(ROUTE).not.toMatch(/ssr:\s*false/);
    expect(MARELIURE_ENTRIES.map((entry) => entry.path)).toContain("/candidature-atelier");
  });

  it("déclare son adresse canonique", () => {
    expect(ROUTE).toContain('{ rel: "canonical", href: `${MARELIURE_CANONICAL_HOME}candidature-atelier` }');
  });

  it("est la page « Créer mon compte atelier », sans promesse de la place de marché", () => {
    const text = stripComments(ROUTE);
    expect(text).toContain("WORKSHOP_SIGNUP_HREF");
    expect(text).toContain("Créer mon compte atelier");
    expect(text).not.toMatch(/reçoivent des projets|Ma Reliure décide|Ateliers partenaires/);
  });
});

describe("l'image de partage", () => {
  it("existe, est déclarée au registre des images et annoncée par la racine", () => {
    expect(existsSync(resolve(process.cwd(), "public/og/mareliure-1200x630.png"))).toBe(true);
    expect(read("docs/content-assets.md")).toContain("public/og/mareliure-1200x630.png");
    const ROOT = read("src/routes/__root.tsx");
    expect(ROOT).toContain("og/mareliure-1200x630.png");
    expect(ROOT).toContain('{ property: "og:image", content: MARELIURE_OG_IMAGE }');
    expect(ROOT).toContain('{ property: "og:locale", content: "fr_FR" }');
  });
});

describe("lot 2 — filet, entête mobile, contrastes", () => {
  const walk = (dir: string): string[] =>
    readdirSync(resolve(process.cwd(), dir), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(`${dir}/${entry.name}`) : /\.(tsx?|css)$/.test(entry.name) ? [`${dir}/${entry.name}`] : [],
    );

  it("n'emploie plus aucune couleur mr-brass, retirée de la palette : un filet invisible n'est pas un filet", () => {
    const offenders = walk("src").filter((file) => !file.endsWith(".test.ts") && /\bmr-brass\b/.test(read(file)));
    expect(offenders).toEqual([]);
    expect(read("src/marketplace/pages/landing/LandingChrome.tsx")).toContain('className="mt-1.5 h-px w-8 bg-mr-bordeaux"');
    // Parcourt tout `src/` : ~1 s seul, bien plus sous une suite complète chargée.
  }, 30_000);

  it("propose Tarifs et l'accès au compte dans l'entête mobile", () => {
    const CHROME = read("src/marketplace/pages/landing/LandingChrome.tsx");
    const mobileNav = CHROME.slice(CHROME.indexOf('aria-label="Navigation mobile"'));
    expect(mobileNav).toContain('className="border-b border-mr-rule/70 bg-mr-paper lg:hidden"');
    // Hors de l’en-tête collant depuis le 21/12/2026 : sur mobile, elle défile avec la page
    // et l’en-tête collant tombe de 129 à 69 px, avec un bouton court sur une ligne.
    expect(CHROME.indexOf("</header>")).toBeLessThan(CHROME.indexOf('aria-label="Navigation mobile"'));
    expect(CHROME).toContain('<span className="sm:hidden">{WORKSHOP_SIGNUP_SHORT_LABEL}</span>');
    expect(mobileNav.slice(0, 600)).toContain('href="/tarifs"');
    expect(mobileNav.slice(0, 600)).toContain('href="/auth"');
  });

  it.each([
    "src/marketplace/pages/TarifsPage.tsx",
    "src/marketplace/pages/ReliureLanding.tsx",
    "src/marketplace/pages/partners/PartnersLanding.tsx",
    "src/marketplace/pages/landing/LandingChrome.tsx",
  ])("%s n'écrit aucun texte sous 50 %% d'encre (contraste < 4,5:1 sur le papier)", (file) => {
    expect(read(file)).not.toMatch(/\btext-mr-(ink|graphite)\/[1-4]\d\b/);
  });
});

describe("refonte des sites publics — captures produit et Fine Bindery", () => {
  it("chaque capture de l'espace atelier existe en deux largeurs et figure au registre des images", async () => {
    const { PRODUCT_SHOTS } = await import("./ProductShot");
    const registry = read("docs/content-assets.md");
    for (const shot of Object.values(PRODUCT_SHOTS)) {
      for (const size of ["960", "1600"]) {
        expect(existsSync(resolve(process.cwd(), `public/photos/product/${shot.file}-${size}.webp`)), `${shot.file}-${size}`).toBe(true);
      }
      expect(registry).toContain(shot.file);
    }
  });

  it("les boutons publics passent par une seule grammaire (actions.tsx)", () => {
    expect(read("src/marketplace/pages/landing/LandingChrome.tsx")).toContain("actionClass(");
    expect(read("src/marketplace/pages/fineBindery/FineBinderyChrome.tsx")).toContain("actionClass(");
  });

  it.each([
    "src/marketplace/pages/fineBindery/FineBinderyLanding.tsx",
    "src/marketplace/pages/fineBindery/PublicWorkshopPages.tsx",
  ])("%s habille ses pages de la palette Fine Bindery, sans couleur codée en dur", (file) => {
    const source = read(file);
    expect(source).toContain("fb-site");
    expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });

  /**
   * Pivot du 22 novembre 2026 : l'accueil parle au relieur. Il ne promet plus
   * de choisir l'atelier, ne parle plus de réseau ni de commission, et ne
   * publie aucun montant de tarif.
   */
  it.each(["en", "fr", "de", "it", "es"])("l'accueil Fine Bindery (%s) est celui de l'outil des relieurs", async (locale) => {
    const { fineBinderyCopy } = await import("@/marketplace/i18n/fineBinderyCopy");
    const copy = fineBinderyCopy(locale as never);
    const home = JSON.stringify({ ...copy.home, offers: undefined, offersTitle: undefined, offersEyebrow: undefined, discover: undefined, shippingEyebrow: undefined, shippingTitle: undefined, shippingLead: undefined });
    expect(copy.home.steps).toHaveLength(3);
    expect(home).not.toMatch(/concierge|conciergerie|conserjer|commission|mise en relation/i);
    // Un seul tarif, public depuis le 25 novembre 2026 : 19,90 € HT par mois, essai de 14 jours.
    expect(copy.home.pricingTitle).toMatch(/19[.,]90/);
    expect(copy.home.pricingBody).toMatch(/14/);
    // Page atelier et photos d'opération incluses depuis le 7 décembre 2026 ; envoi et accord en ligne, acompte et solde, archive comptable depuis le 20 décembre 2026.
    expect(copy.home.pricingIncluded).toHaveLength(9);
    // Pas d'étiquette liée au nombre de personnes dans l'atelier.
    expect(JSON.stringify(copy.home)).not.toMatch(/\bSolo\b/);
  });

  it("la page relieurs parle de projets Ma Reliure, jamais de « leads »", () => {
    expect(read("src/marketplace/pages/landing/partnersContent.ts")).not.toMatch(/\bLeads?\b/);
    expect(read("src/marketplace/pages/partners/PartnersLanding.tsx")).not.toMatch(/\bLeads?\b/);
  });
});

describe("le référencement public de Fine Bindery", () => {
  it.each(["src/lib/structured-data.ts", "src/routes/index.tsx", "src/routes/__root.tsx", "src/routes/fine-bindery.tsx"])(
    "%s décrit un réseau, plus une conciergerie",
    (file) => {
      expect(read(file)).not.toMatch(/international concierge|concierge for exceptional/i);
    },
  );
});

describe("le sélecteur de langue de Fine Bindery", () => {
  it("lit l'adresse dans le routeur, pas dans window : même lien au serveur et au navigateur", () => {
    const source = read("src/marketplace/i18n/FineBinderyLanguageSwitch.tsx");
    expect(source).toContain("useRouterState");
    expect(source).not.toMatch(/window\.location/);
  });
});

describe("le poids des pages publiques", () => {
  it("isMaReliure se replie à la compilation : comparée au littéral que Vite injecte", () => {
    expect(read("src/brand.ts")).toContain('export const isMaReliure = import.meta.env.VITE_PUBLIC_BRAND === "mareliure";');
  });

  it("l'accueil Métré Build n'est jamais importé statiquement par la route racine", () => {
    const route = read("src/routes/index.tsx");
    expect(route).not.toMatch(/^import \{ BuildPublicHome \}/m);
    expect(route).toContain('import("@/build/pages/public/BuildPublicHome")');
  });
});

describe("pivot du 22 novembre 2026 — accès atelier", () => {
  const FILES = [
    "src/marketplace/pages/auth/MaReliureAuthPage.tsx",
    "src/marketplace/pages/binder/dashboardCopy.ts",
    "src/routes/_authenticated/activer-mon-atelier.tsx",
  ];

  it.each(FILES)("%s ne promet plus de validation avant d'utiliser l'espace atelier", (file) => {
    const text = stripComments(read(file));
    expect(text).not.toMatch(/valide séparément|validera votre atelier|autorisera séparément|soumis à la validation|approves access|approved separately|Ma Reliure valide/i);
    expect(text).not.toMatch(/\bleads\b/i);
  });

  it("la page d'accès n'appelle plus l'atelier « partenaire »", () => {
    expect(stripComments(read("src/marketplace/pages/auth/MaReliureAuthPage.tsx"))).not.toContain('tabBinder: "Atelier partenaire"');
  });
});

describe("accueil et tarifs Ma Reliure — produit montré, prix déclaré (16 décembre 2026)", () => {
  it("le héros montre le devis d'exemple, en deux largeurs, déclaré au registre et légendé comme fictif", async () => {
    const { RELIEUR_HERO_DOCUMENT } = await import("./relieurContent");
    for (const size of ["480", "800"]) {
      expect(existsSync(resolve(process.cwd(), `public/photos/product/${RELIEUR_HERO_DOCUMENT.file}-${size}.webp`)), size).toBe(true);
    }
    expect(read("docs/content-assets.md")).toContain(RELIEUR_HERO_DOCUMENT.file);
    expect(RELIEUR_HERO_DOCUMENT.caption).toMatch(/fictives/);
    expect(read("src/marketplace/pages/ReliureLanding.tsx")).toContain("<HeroDocument />");
  });

  it("le tarif déclaré aux moteurs est celui que la page affiche", async () => {
    const { mareliureSoftwareSchema } = await import("@/lib/structured-data");
    const { RELIEUR_PRICING } = await import("./relieurContent");
    expect(RELIEUR_PRICING.title).toContain("19,90 € HT par mois");
    expect(mareliureSoftwareSchema.offers.price).toBe("19.90");
    expect(mareliureSoftwareSchema.offers.priceSpecification.valueAddedTaxIncluded).toBe(false);
    for (const route of ["src/routes/index.tsx", "src/routes/tarifs.tsx"]) {
      expect(read(route), route).toContain("jsonLdScript(mareliureSoftwareSchema)");
    }
  });

  it("la FAQ déclarée est celle affichée, et /tarifs a son titre principal", () => {
    expect(read("src/routes/index.tsx")).toContain("faqPageSchema(RELIEUR_FAQ)");
    expect(read("src/marketplace/pages/ReliureLanding.tsx")).toContain("RELIEUR_FAQ.map(");
    expect(read("src/marketplace/pages/TarifsPage.tsx")).toMatch(/<h1 [^>]*>\{RELIEUR_PRICING\.title\}<\/h1>/);
  });

  it("/demonstration ouvre sur son titre principal (h1), avec un titre de page qui dit ce qu'on y voit", () => {
    expect(read("src/marketplace/pages/DemonstrationPage.tsx")).toContain('<SectionHead as="h1" eyebrow={DEMO_HERO.eyebrow}');
    expect(read("src/marketplace/pages/landing/LandingChrome.tsx")).toContain('as: Heading = "h2"');
    expect(read("src/routes/demonstration.tsx")).toMatch(/const TITLE = "Démonstration : de la demande du client au devis/);
  });
});

describe("/tarifs : questions sur l'abonnement (20 décembre 2026)", () => {
  it("affichées sur la page et déclarées en FAQPage, avec le lien vers les conditions ateliers", () => {
    expect(read("src/marketplace/pages/TarifsPage.tsx")).toContain("RELIEUR_PRICING_FAQ.map(");
    expect(read("src/marketplace/pages/TarifsPage.tsx")).toContain('href="/conditions-ateliers"');
    expect(read("src/routes/tarifs.tsx")).toContain("faqPageSchema(RELIEUR_PRICING_FAQ)");
  });

  it("reprend les montants et la règle de résiliation des conditions ateliers", async () => {
    const { RELIEUR_PRICING_FAQ } = await import("./relieurContent");
    const text = RELIEUR_PRICING_FAQ.map((item) => item.answer).join(" ");
    expect(text).toContain("19,90 € HT par mois");
    expect(text).toContain("23,88 € TTC par mois");
    expect(text).toContain("14 jours, sans carte bancaire");
    expect(text).toContain("la résiliation prend effet à la fin de la période en cours");
    expect(text).not.toMatch(/conforme|certifi/i);
  });
});

describe("facture de solde d'exemple (20 décembre 2026)", () => {
  it("les deux tailles existent et les deux accueils l'affichent", async () => {
    const { INVOICE_SHOWCASE_IMAGE } = await import("./InvoiceShowcase");
    for (const width of [480, 800]) expect(existsSync(resolve(process.cwd(), `public${INVOICE_SHOWCASE_IMAGE.file}-${width}.webp`))).toBe(true);
    expect(read("src/marketplace/pages/ReliureLanding.tsx")).toContain("<InvoiceShowcase copy={RELIEUR_INVOICE_SHOWCASE} />");
    expect(read("src/marketplace/pages/fineBindery/FineBinderyLanding.tsx")).toContain("<InvoiceShowcase copy={copy.home.invoiceShowcase} />");
  });

  it("reste légendée comme fictive, et en français hors du français", async () => {
    const { RELIEUR_INVOICE_SHOWCASE } = await import("./relieurContent");
    expect(RELIEUR_INVOICE_SHOWCASE.caption).toMatch(/fictives/);
    const { fineBinderyCopy } = await import("@/marketplace/i18n/fineBinderyCopy");
    const french = { en: /French/, de: /Französisch/, it: /francese/, es: /francés/ } as const;
    for (const locale of ["en", "fr", "de", "it", "es"] as const) {
      const { caption, points } = fineBinderyCopy(locale as never).home.invoiceShowcase;
      expect(caption, locale).toMatch(/fictiv|fiktiv|fittizi|ficticios|Sample data/i);
      if (locale !== "fr") expect(caption, locale).toMatch(french[locale]);
      expect(points, locale).toHaveLength(4);
    }
  });
});

describe("/facture-electronique (20 décembre 2026)", () => {
  it("est listée au plan du site, liée depuis le pied de page et /tarifs, et déclarée en FAQPage", () => {
    expect(read("src/marketplace/brand/brandPages.ts")).toContain('{ path: "/facture-electronique"');
    expect(read("src/marketplace/pages/landing/LandingChrome.tsx")).toContain('{ href: "/facture-electronique", label: "Facture électronique" }');
    expect(read("src/marketplace/pages/TarifsPage.tsx")).toContain('href="/facture-electronique"');
    expect(read("src/routes/facture-electronique.tsx")).toContain("faqPageSchema(FACTURE_ELECTRONIQUE_FAQ)");
  });

  it("annonce les deux dates officielles, sans promettre ce que l'outil ne fait pas encore", async () => {
    const content = await import("./factureElectroniqueContent");
    const text = JSON.stringify(content);
    expect(content.FACTURE_ELECTRONIQUE_TIMELINE.map((step) => step.date)).toEqual(["1er septembre 2026", "1er septembre 2027"]);
    expect(content.FACTURE_ELECTRONIQUE_TODAY.next).toContain("sera proposée dans l’outil");
    expect(text).not.toMatch(/conforme|certifi|Factur-X/i);
    for (const source of content.FACTURE_ELECTRONIQUE_SOURCES) expect(source.href).toMatch(/^https:\/\/www\.(economie|impots)\.gouv\.fr\//);
  });
});
