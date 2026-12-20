/**
 * La page tarifs de Ma Reliure : un seul abonnement (19,90 € HT par mois), essai gratuit de
 * 14 jours sans carte bancaire, sans engagement (brief du 25 novembre 2026). Pas de palier
 * lié au nombre de personnes dans l'atelier. L'ancienne page
 * (45 prestations et facteurs de prix d'un ouvrage) décrivait un prix pour le
 * propriétaire du livre, qui n'est plus le public du site.
 */
import { LandingFooter, LandingHeader, SHELL, WORKSHOP_SIGNUP_HREF, WORKSHOP_SIGNUP_LABEL } from "./landing/LandingChrome";
import { ActionLink } from "./landing/actions";
import { RELIEUR_PRICING, RELIEUR_PRICING_FAQ } from "./landing/relieurContent";

export function TarifsPage() {
  return (
    <div id="top" className="mr-site min-h-screen bg-mr-paper text-mr-graphite">
      <LandingHeader />
      <main id="contenu" className={`${SHELL} py-section-sm sm:py-section`}>
        <div className="max-w-[46rem]">
          <p className="mr-eyebrow">{RELIEUR_PRICING.eyebrow}</p>
          <h1 className="mr-title mt-4 text-mr-ink">{RELIEUR_PRICING.title}</h1>
          <p className="mr-lead mt-6">{RELIEUR_PRICING.body}</p>
        </div>
        <ul className="mr-body mt-8 max-w-[40rem] space-y-2">
          {RELIEUR_PRICING.included.map((item) => <li key={item} className="flex gap-3"><span aria-hidden="true" className="text-mr-bordeaux">—</span>{item}</li>)}
        </ul>
        <div className="mt-10">
          <ActionLink href={WORKSHOP_SIGNUP_HREF}>{WORKSHOP_SIGNUP_LABEL}</ActionLink>
        </div>
        <section aria-labelledby="tarifs-questions" className="mt-16 max-w-[46rem] border-t border-mr-rule pt-12 sm:mt-20">
          <h2 id="tarifs-questions" className="mr-title text-[1.5rem] text-mr-ink sm:text-[1.75rem]">Questions sur l’abonnement</h2>
          <div className="mt-6 divide-y divide-mr-rule-strong border-y border-mr-rule-strong">
            {RELIEUR_PRICING_FAQ.map((item) => (
              <details key={item.question} className="group py-5">
                <summary className="mr-body flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold text-mr-ink [&::-webkit-details-marker]:hidden">
                  {item.question}
                  <span aria-hidden="true" className="text-mr-bordeaux transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mr-body mt-3 max-w-[38rem]">{item.answer}</p>
              </details>
            ))}
          </div>
          <p className="mr-small mt-6 text-mr-muted">
            Le détail figure dans les <a className="underline underline-offset-4 hover:text-mr-bordeaux" href="/conditions-ateliers">conditions ateliers</a>. Le calendrier de la facture électronique est expliqué sur la page <a className="underline underline-offset-4 hover:text-mr-bordeaux" href="/facture-electronique">facture électronique</a>.
          </p>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
