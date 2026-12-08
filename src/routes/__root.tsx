import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { markHydrated } from "../lib/hydration";
import {
  fineBinderyOrganizationSchema,
  fineBinderyWebsiteSchema,
  jsonLdScript,
  mareliureOrganizationSchema,
  mareliureWebsiteSchema,
  organizationSchema,
  websiteSchema,
} from "../lib/structured-data";
import { isMaReliure } from "../brand";
import { getRequestMarketplaceBrand } from "@/marketplace/brand/resolveRequestBrand.server";
import type { MarketplaceBrand } from "@/marketplace/brand/brandConfig";
import { getRequestFineBinderyLocale } from "@/marketplace/i18n/resolveFineBinderyLocale.server";
import { HTML_LOCALE, type FineBinderyLocale } from "@/marketplace/i18n/fineBinderyLocale";
import { MaReliureError, MaReliureNotFound } from "@/marketplace/pages/landing/MaReliureFallbackPages";
import { MARELIURE_CANONICAL_HOME } from "@/marketplace/config";

/**
 * Les valeurs par défaut du document, par marque.
 *
 * Elles étaient celles de Métré, sans condition. Une page Ma Reliure qui ne
 * redéfinissait pas son titre servait donc « Métré Build » dans l'onglet — ce
 * que voyait pendant tout le tunnel quelqu'un en train de confier son livre —
 * l'icône de Métré, et surtout des données structurées annonçant aux moteurs
 * que mareliure.fr *est* Métré Build, hébergé sur metre-pro.com.
 *
 * `isMaReliure` est une constante de compilation : la marque non déployée
 * disparaît du bundle plutôt que d'être évaluée à l'exécution. En revanche,
 * Ma Reliure et Fine Bindery partagent ce même déploiement — la racine doit
 * donc encore trancher entre les deux, par requête, comme `routes/index.tsx`
 * le fait déjà pour son propre `head()`. Sans ce second niveau, une page
 * Fine Bindery recevait le lang, l'icône et les données structurées de Ma
 * Reliure (audit express SEO/GEO, 15 septembre 2026, actions 1 et 3) : la
 * confusion que ce fichier existe déjà pour éviter, un cran plus bas.
 */
/**
 * Les icônes d'onglet, d'écran d'accueil et de manifeste, par marque.
 *
 * Ma Reliure et Fine Bindery partagent ce déploiement, donc le même dossier
 * public : un `/favicon.ico` unique servirait l'icône d'une marque sur le
 * domaine de l'autre. Chaque marque a son dossier (`public/icons/<marque>/`,
 * rendu par `scripts/buildBrandIcons.mjs` depuis son favicon.svg) et le head
 * ne déclare que celui de la marque résolue pour la requête. Le `?v=` force
 * le rechargement : les navigateurs gardent un favicon très longtemps.
 */
interface BrandIcons {
  svg: string;
  ico?: string;
  appleTouch?: string;
  manifest?: string;
}

const ICONS_VERSION = "20261108";

function brandIcons(folder: "mareliure" | "finebindery"): BrandIcons {
  const base = `/icons/${folder}`;
  return {
    svg: `${base}/favicon.svg?v=${ICONS_VERSION}`,
    ico: `${base}/favicon.ico?v=${ICONS_VERSION}`,
    appleTouch: `${base}/apple-touch-icon.png?v=${ICONS_VERSION}`,
    manifest: `${base}/site.webmanifest?v=${ICONS_VERSION}`,
  };
}

/** Le .ico d'abord (anciens navigateurs), puis le SVG, que les navigateurs récents préfèrent. */
function iconLinks(icons: BrandIcons) {
  return [
    ...(icons.ico ? [{ rel: "icon", href: icons.ico, sizes: "16x16 32x32 48x48" }] : []),
    { rel: "icon", href: icons.svg, type: "image/svg+xml" },
    ...(icons.appleTouch ? [{ rel: "apple-touch-icon", href: icons.appleTouch, sizes: "180x180" }] : []),
    ...(icons.manifest ? [{ rel: "manifest", href: icons.manifest }] : []),
  ];
}

const METRE_BRAND = {
  lang: "en",
  title: "Métré Build",
  description:
    "Métré Build turns vague website inquiries into structured Project Briefs your team can act on.",
  author: "Métré Build",
  icons: { svg: "/metre-icon.svg?v=20260727" } as BrandIcons,
  themeClass: undefined as string | undefined,
  schemas: [organizationSchema, websiteSchema],
};

const MARELIURE_BRAND = {
  lang: "fr",
  title: "Ma Reliure — Logiciel de devis et factures pour relieurs",
  description:
    "Ma Reliure est le logiciel de devis et factures des relieurs et ateliers de restauration : un lien de prise de projet à partager à vos clients, 19,90 € HT par mois, essai gratuit de 14 jours.",
  author: "Ma Reliure",
  icons: brandIcons("mareliure"),
  // Porte les valeurs des tokens de surface du tunnel — voir styles.css.
  themeClass: "brand-mareliure" as string | undefined,
  schemas: [mareliureOrganizationSchema, mareliureWebsiteSchema],
};

const MARELIURE_OG_IMAGE = `${MARELIURE_CANONICAL_HOME}og/mareliure-1200x630.png`;
// Même principe pour Fine Bindery : carte typographique, sans photographie (docs/content-assets.md).
const FINE_BINDERY_OG_IMAGE = "https://finebindery.com/og/finebindery-1200x630.png";

const FINE_BINDERY_BRAND = {
  lang: "en",
  title: "Fine Bindery — quote and invoice software for bookbinders",
  description:
    "Fine Bindery is the quote and invoice software for bookbinders and conservation workshops: quotes, invoices, credit notes and payments tracked in one place. You are paid directly by your clients.",
  author: "Fine Bindery",
  icons: brandIcons("finebindery"),
  themeClass: "brand-mareliure" as string | undefined,
  schemas: [fineBinderyOrganizationSchema, fineBinderyWebsiteSchema],
};

function rootBrand(marketplaceBrand: MarketplaceBrand | null, fineBinderyLocale: FineBinderyLocale | null = null) {
  if (!isMaReliure) return METRE_BRAND;
  return marketplaceBrand === "FINE_BINDERY" ? { ...FINE_BINDERY_BRAND, lang: fineBinderyLocale ? HTML_LOCALE[fineBinderyLocale] : FINE_BINDERY_BRAND.lang } : MARELIURE_BRAND;
}

/**
 * La marque de la requête, lue dans les données de la racine. Une page
 * introuvable ou en erreur est rendue sous la racine, dont le loader a déjà
 * tranché ; en son absence (erreur très précoce), la marque de compilation.
 */
function useFallbackBrand(): "MARELIURE" | "OTHER" {
  const loaderData = useRouterState({ select: (state) => state.matches[0]?.loaderData as { marketplaceBrand?: MarketplaceBrand | null } | undefined });
  return isMaReliure && loaderData?.marketplaceBrand !== "FINE_BINDERY" ? "MARELIURE" : "OTHER";
}

function NotFoundComponent() {
  const brand = useFallbackBrand();
  if (brand === "MARELIURE") return <MaReliureNotFound />;
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  const brand = useFallbackBrand();
  const retry = () => {
    router.invalidate();
    reset();
  };
  if (brand === "MARELIURE") return <MaReliureError onRetry={retry} />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={retry}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async () => ({
    marketplaceBrand: isMaReliure ? await getRequestMarketplaceBrand() : null,
    fineBinderyLocale: isMaReliure ? await getRequestFineBinderyLocale() : null,
  }),
  head: ({ loaderData }) => {
    const BRAND = rootBrand(loaderData?.marketplaceBrand ?? null, loaderData?.fineBinderyLocale ?? null);
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: BRAND.title },
        { name: "description", content: BRAND.description },
        { name: "author", content: BRAND.author },
        { property: "og:title", content: BRAND.title },
        { property: "og:description", content: BRAND.description },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        // Aucune page Ma Reliure n'avait d'image de partage : un lien envoyé par
        // message s'affichait sans visuel. Carte typographique, sans photographie
        // (docs/content-assets.md), donc sans droit de tiers à citer.
        ...(BRAND === MARELIURE_BRAND
          ? [
              { property: "og:site_name", content: "Ma Reliure" },
              { property: "og:locale", content: "fr_FR" },
              { property: "og:image", content: MARELIURE_OG_IMAGE },
              { property: "og:image:width", content: "1200" },
              { property: "og:image:height", content: "630" },
              { property: "og:image:alt", content: "Ma Reliure — logiciel de devis et factures pour relieurs" },
              { name: "twitter:image", content: MARELIURE_OG_IMAGE },
            ]
          : []),
        // Fine Bindery n'avait aucune image de partage. Une fiche d'atelier qui a
        // sa propre photographie la déclare dans sa route, qui l'emporte (le
        // HeadContent garde la balise la plus profonde pour un même attribut).
        ...(loaderData?.marketplaceBrand === "FINE_BINDERY"
          ? [
              { property: "og:image", content: FINE_BINDERY_OG_IMAGE },
              { property: "og:image:width", content: "1200" },
              { property: "og:image:height", content: "630" },
              { property: "og:image:alt", content: "Fine Bindery — quote and invoice software for bookbinders" },
              { name: "twitter:image", content: FINE_BINDERY_OG_IMAGE },
            ]
          : []),
        // La vérification Search Console appartient à metre-pro.com. La servir
        // sur mareliure.fr ne vérifie rien et expose le jeton d'un autre domaine.
        ...(isMaReliure
          ? []
          : [
              {
                name: "google-site-verification",
                content: "rQrZLNB13JT3YhmVbAqqDsVfFzT4GTYRROIVrkahIB0",
              },
            ]),
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        ...iconLinks(BRAND.icons),
      ],
      scripts: BRAND.schemas.map(jsonLdScript),
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  const { marketplaceBrand, fineBinderyLocale } = Route.useLoaderData();
  // Les routes client seulement consultent ce signal avant de rediriger (voir lib/hydration.ts).
  useEffect(markHydrated, []);
  const BRAND = rootBrand(marketplaceBrand, fineBinderyLocale);
  return (
    <html lang={BRAND.lang} className={BRAND.themeClass}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
