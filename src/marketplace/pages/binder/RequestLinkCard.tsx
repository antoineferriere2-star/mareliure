/**
 * Le lien de demande de l'atelier, visible dès l'accueil : c'est par lui que ses clients
 * déposent une demande, avant même que sa page vitrine soit publiée.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ensureMyRequestLink } from "@/marketplace/services/fineBinderyProfile.data.functions";
import { useWorkshopText } from "@/marketplace/i18n/workshopText";
import { SECONDARY_BUTTON } from "@/marketplace/pages/binder/quotes/quoteUi";

export const REQUEST_LINK_KEY = ["marketplace", "binder", "request-link"] as const;

export function requestLinkUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/a/${encodeURIComponent(slug)}`;
}

export function RequestLinkCard() {
  const t = useWorkshopText();
  const ensure = useServerFn(ensureMyRequestLink);
  const link = useQuery({ queryKey: REQUEST_LINK_KEY, queryFn: () => ensure(), staleTime: Infinity, retry: 1 });
  const [copied, setCopied] = useState(false);

  if (!link.data || link.data.reason === "blocked") return null;
  if (link.data.reason === "test" || !link.data.slug) {
    return (
      <p className="border border-dashed border-[#cfc5b6] px-4 py-3 text-sm text-[#5d5146]">
        {t("Atelier de test : il n'a pas de lien de demande public.")}
      </p>
    );
  }

  const url = requestLinkUrl(typeof window === "undefined" ? "" : window.location.origin, link.data.slug);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-labelledby="request-link-heading" className="border border-[#cfc5b6] bg-[#fffdf8] px-4 py-4 sm:px-5">
      <h2 id="request-link-heading" className="font-serif text-lg">{t("Votre lien de demande")}</h2>
      <p className="mt-1 text-sm leading-6 text-[#5d5146]">
        {t("Donnez ce lien à vos clients, sur votre site, vos réseaux ou vos e-mails : chaque demande déposée arrive dans « Projets ». Il fonctionne même si votre page vitrine n'est pas publiée.")}
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          readOnly
          aria-label={t("Votre lien de demande")}
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          className="min-h-11 w-full min-w-0 rounded-sm border border-[#cfc5b6] bg-white px-3 font-mono text-sm text-[#241a12]"
        />
        <button type="button" onClick={copy} className={`${SECONDARY_BUTTON} shrink-0`}>
          {copied ? t("Lien copié") : t("Copier le lien")}
        </button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">{copied ? t("Lien copié") : ""}</p>
    </section>
  );
}
