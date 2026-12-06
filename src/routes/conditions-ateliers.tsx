import { createFileRoute } from "@tanstack/react-router";
import { MARELIURE_CONTACT_EMAIL, MARELIURE_PUBLISHER } from "@/marketplace/legal/legalEntity";
export const Route = createFileRoute("/conditions-ateliers")({
  head: () => ({
    meta: [
      { title: "Conditions ateliers — Ma Reliure" },
      { name: "description", content: "Abonnement, paiement en ligne et prestations confiées : les conditions applicables aux ateliers de reliure et de restauration partenaires de Ma Reliure et Fine Bindery." },
    ],
    links: [{ rel: "canonical", href: "https://mareliure.fr/conditions-ateliers" }],
  }),
  component: Terms,
});
function Terms() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-5 py-14">
      <h1 className="font-serif text-3xl">Conditions ateliers</h1>
      <p>
        Version du 6 décembre 2026 · {MARELIURE_PUBLISHER.name} · {MARELIURE_PUBLISHER.address} ·
        SIREN {MARELIURE_PUBLISHER.siren}
      </p>
      <p>
        Ma Reliure et Fine Bindery fournissent aux ateliers de reliure et de restauration un outil de
        devis, de facturation et de suivi de clientèle, avec une page vitrine. L’atelier reste le
        seul vendeur de ses prestations. Oppe n’encaisse aucun paiement de ses clients et ne prélève
        aucun frais sur ses ventes.
      </p>
      <h2 className="font-serif text-xl">Abonnement</h2>
      <p>
        L’abonnement est de 19,90 € HT par mois, vitrine incluse, avec un essai gratuit de 14 jours sans carte
        bancaire. Pour un atelier établi en France métropolitaine, la TVA de 20 % s’ajoute, soit
        23,88 € TTC par mois. Le renouvellement est mensuel ; la résiliation prend effet à la fin de
        la période en cours. Les ateliers historiques restent gratuits tant qu’ils n’ont pas accepté
        expressément la transition. Aucun volume de commandes n’est garanti.
      </p>
      <p>
        À la fin de l’abonnement, la création de devis et de factures et la publication de la
        vitrine sont suspendues. La consultation et le téléchargement des documents émis restent
        accessibles aux membres autorisés.
      </p>
      <h2 className="font-serif text-xl">Responsabilité de l’atelier</h2>
      <p>
        L’atelier choisit son régime de TVA (franchise en base, assujettissement, option éventuelle)
        et en est seul responsable, avec son propre conseil. L’outil reproduit ce choix sur les
        documents sans le décider ni le conseiller. L’atelier répond de ses devis, de ses factures,
        de ses prestations et des engagements pris avec ses clients.
      </p>
      <h2 className="font-serif text-xl">Facturation électronique</h2>
      <p>
        L’outil produit des factures et des avoirs conservés sous une forme figée, avec un journal
        d’émission. L’émission par une plateforme agréée, obligatoire pour les petites entreprises à
        compter du 1er septembre 2027, sera proposée dans l’outil ; d’ici là, l’atelier reste
        responsable de ses obligations déclaratives. L’outil ne reçoit pas les factures des
        fournisseurs : la réception est à la charge de l’atelier, avec sa propre plateforme.
      </p>
      <h2 className="font-serif text-xl">Publication</h2>
      <p>
        L’atelier vérifie les coordonnées, les descriptions et les droits des images avant
        publication explicite. Les ouvrages et contacts privés ne sont jamais publiés
        automatiquement. Une réalisation exige le consentement prévu dans l’outil et une
        photographie autorisée. L’atelier peut retirer sa vitrine.
      </p>
      <h2 className="font-serif text-xl">Paiements engagés avant le 22 novembre 2026</h2>
      <p>
        Les paiements en ligne ouverts avant le 22 novembre 2026 se terminent aux conditions
        d’origine (3 % du montant encaissé, hors frais Stripe). Plus aucun nouveau paiement en
        ligne n’est ouvert. Un règlement direct n’entraîne aucun frais.
      </p>
      <h2 className="font-serif text-xl">Responsabilité, assistance et litiges</h2>
      <p>
        L’abonnement est destiné aux ateliers professionnels pour leur activité. Oppe répond des
        services de l’outil qu’elle fournit. Les droits et garanties impératifs applicables restent
        réservés. Une interruption ou une suspension de l’outil n’efface pas les documents émis. En
        cas de difficulté, contactez Oppe pour obtenir assistance et rechercher une résolution. Pour
        toute question :{" "}
        <a className="underline" href={`mailto:${MARELIURE_CONTACT_EMAIL}`}>
          {MARELIURE_CONTACT_EMAIL}
        </a>
        .
      </p>
    </main>
  );
}
