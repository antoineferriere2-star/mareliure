/**
 * `/facture-electronique` — ce que la réforme change pour un relieur, et ce que
 * Ma Reliure fait déjà. Le contenu vit dans `factureElectroniqueContent.ts`.
 */
import { LandingFooter, LandingHeader, SHELL, WORKSHOP_SIGNUP_HREF, WORKSHOP_SIGNUP_LABEL } from "./landing/LandingChrome";
import { ActionLink } from "./landing/actions";
import {
  FACTURE_ELECTRONIQUE_CASES,
  FACTURE_ELECTRONIQUE_FAQ,
  FACTURE_ELECTRONIQUE_PAGE,
  FACTURE_ELECTRONIQUE_SOURCES,
  FACTURE_ELECTRONIQUE_TIMELINE,
  FACTURE_ELECTRONIQUE_TODAY,
} from "./landing/factureElectroniqueContent";

const H2 = "mr-title text-[1.5rem] text-mr-ink sm:text-[1.75rem]";

export function FactureElectroniquePage() {
  return (
    <div id="top" className="mr-site min-h-screen bg-mr-paper text-mr-graphite">
      <LandingHeader />
      <main id="contenu" className={`${SHELL} py-section-sm sm:py-section`}>
        <div className="max-w-[46rem]">
          <p className="mr-eyebrow">{FACTURE_ELECTRONIQUE_PAGE.eyebrow}</p>
          <h1 className="mr-title mt-4 text-mr-ink">{FACTURE_ELECTRONIQUE_PAGE.title}</h1>
          <p className="mr-lead mt-6">{FACTURE_ELECTRONIQUE_PAGE.lead}</p>
          <p className="mr-small mt-4 text-mr-muted">{FACTURE_ELECTRONIQUE_PAGE.verified}</p>
        </div>

        <section aria-labelledby="fe-calendrier" className="mt-14 max-w-[52rem] sm:mt-16">
          <h2 id="fe-calendrier" className={H2}>Le calendrier</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-2">
            {FACTURE_ELECTRONIQUE_TIMELINE.map((step) => (
              <li key={step.date} className="border-t-2 border-mr-bordeaux pt-4">
                <p className="mr-eyebrow">{step.date}</p>
                <h3 className="mr-body mt-2 font-semibold text-mr-ink">{step.title}</h3>
                <p className="mr-body mt-2">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="fe-clients" className="mt-14 max-w-[52rem] border-t border-mr-rule pt-12 sm:mt-16">
          <h2 id="fe-clients" className={H2}>{FACTURE_ELECTRONIQUE_CASES.title}</h2>
          <dl className="mt-6 space-y-6">
            {FACTURE_ELECTRONIQUE_CASES.items.map((item) => (
              <div key={item.title}>
                <dt className="mr-body font-semibold text-mr-ink">{item.title}</dt>
                <dd className="mr-body mt-1 max-w-[40rem]">{item.body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="fe-outil" className="mt-14 max-w-[52rem] border-t border-mr-rule pt-12 sm:mt-16">
          <h2 id="fe-outil" className={H2}>{FACTURE_ELECTRONIQUE_TODAY.title}</h2>
          <ul className="mr-body mt-6 max-w-[40rem] space-y-2">
            {FACTURE_ELECTRONIQUE_TODAY.items.map((item) => (
              <li key={item} className="flex gap-3"><span aria-hidden="true" className="text-mr-bordeaux">—</span>{item}</li>
            ))}
          </ul>
          <p className="mr-body mt-6 max-w-[40rem] text-mr-ink">{FACTURE_ELECTRONIQUE_TODAY.next}</p>
          <div className="mt-8 flex flex-wrap gap-4">
            <ActionLink href={WORKSHOP_SIGNUP_HREF}>{WORKSHOP_SIGNUP_LABEL}</ActionLink>
            <ActionLink href="/tarifs" variant="secondary">Voir les tarifs</ActionLink>
          </div>
        </section>

        <section aria-labelledby="fe-questions" className="mt-14 max-w-[46rem] border-t border-mr-rule pt-12 sm:mt-16">
          <h2 id="fe-questions" className={H2}>Questions fréquentes</h2>
          <div className="mt-6 divide-y divide-mr-rule-strong border-y border-mr-rule-strong">
            {FACTURE_ELECTRONIQUE_FAQ.map((item) => (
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
          <h2 className="mr-small mt-10 font-semibold text-mr-ink">Sources officielles</h2>
          <ul className="mr-small mt-2 space-y-1 text-mr-muted">
            {FACTURE_ELECTRONIQUE_SOURCES.map((source) => (
              <li key={source.href}>
                <a className="underline underline-offset-4 hover:text-mr-bordeaux" href={source.href} rel="noopener" target="_blank">{source.label}</a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
