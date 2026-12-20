/**
 * Le texte de l'accueil Ma Reliure, depuis le pivot du 22 novembre 2026 : le logiciel
 * de devis et factures des relieurs et des ateliers de restauration.
 *
 * Tarif unique publié le 25 novembre 2026 : un abonnement, sans palier lié au nombre de
 * personnes dans l'atelier (ne jamais l'appeler « Solo »). Le bloc « en pratique » illustre un principe,
 * il ne reproduit ni un document réel ni un tarif.
 */
export const RELIEUR_HERO = {
  eyebrow: "Logiciel de devis et factures",
  title: "Le logiciel de devis et factures des relieurs et ateliers de restauration.",
  lead: "Préparez vos devis, transformez-les en factures et suivez les règlements, au même endroit. Vos clients peuvent aussi vous écrire par un lien : leur demande arrive déjà structurée, prête à chiffrer.",
  secondary: "Voir comment ça marche",
  proof: ["Devis et factures numérotés", "Accord du client en ligne", "Vos clients restent vos clients"],
} as const;

/**
 * Le devis montré en tête de l'accueil : un vrai PDF du générateur de Ma Reliure (14 décembre 2026),
 * rempli de données fictives (« Atelier du Quai », SIREN factice, mention « Exemple fictif » en pied).
 * La légende le dit : ni l'atelier, ni le client, ni les montants n'existent.
 */
export const RELIEUR_HERO_DOCUMENT = {
  file: "devis-exemple",
  width: 800,
  height: 1132,
  alt: "Exemple de devis produit par Ma Reliure : en-tête de l'atelier, client, ouvrage et dimensions, prestations de reliure et de restauration, total TTC, acompte demandé et zone « Bon pour accord ».",
  caption: "Un devis Ma Reliure, tel que votre client le reçoit. Données fictives.",
} as const;

/** La facture de solde d'exemple, issue du devis du héros (données fictives, 20 décembre 2026). */
export const RELIEUR_INVOICE_SHOWCASE = {
  title: "La facture suit le devis, sans ressaisie.",
  points: [
    ["Issue du devis", "Le numéro du devis est rappelé, les prestations reprises telles qu’elles ont été acceptées."],
    ["Acompte déduit", "La facture d’acompte et sa TVA déjà facturée sont retranchées : votre client voit ce qui reste à payer."],
    ["Mentions en place", "Date de prestation, échéance, nature de l’opération et identifiants de l’atelier figurent sur la facture."],
    ["Figée à l’émission", "Numérotée, archivable et inscrite au journal de l’atelier ; une erreur se corrige par un avoir."],
  ],
  alt: "Exemple de facture de solde produite par Ma Reliure : issue du devis D-2026-014, prestations de reliure et de restauration, total TTC, acompte facturé déduit avec sa TVA, net à payer, conditions de paiement et mentions réglementaires.",
  caption: "Une facture de solde Ma Reliure, issue du devis d’exemple. Données fictives.",
} as const;

export const RELIEUR_BEFORE_AFTER = {
  eyebrow: "En pratique",
  title: "Du devis au règlement, sans changer d’outil.",
  without: {
    label: "Sans logiciel",
    caption: "Comment on s’y prend souvent",
    body: "Un devis dans un traitement de texte, une facture dans un tableur, les règlements dans un carnet — et des numéros à surveiller à la main.",
  },
  with: {
    label: "Avec Ma Reliure",
    caption: "Un dossier, de bout en bout",
    rows: [
      ["Devis", "Préparé pour chaque projet"],
      ["Facture", "Créée à partir du devis accepté"],
      ["Avoir", "Émis si le travail change"],
      ["Règlement", "Enregistré sur la facture"],
      ["Client", "Son historique, au même endroit"],
    ],
  },
  note: "Illustration du principe, pas un document réel.",
} as const;

export const RELIEUR_STEPS = [
  {
    title: "Vous faites le devis",
    body: "Vous préparez un devis clair pour chaque projet, à partir de vos prestations et de vos ouvrages.",
  },
  {
    title: "Vous facturez",
    body: "Le devis accepté devient une facture ; un avoir corrige si le travail change.",
  },
  {
    title: "Vous suivez les règlements",
    body: "Vous enregistrez ce que le client a réglé. Vous êtes payé directement, sans intermédiaire.",
  },
] as const;

export const RELIEUR_FEATURES = [
  {
    title: "Des devis prêts à envoyer",
    body: "Un devis soigné pour chaque projet, rédigé dans le vocabulaire de la reliure.",
  },
  {
    title: "Des factures et des avoirs",
    body: "Vous facturez depuis le devis accepté et corrigez par un avoir quand il le faut.",
  },
  {
    title: "Les règlements et les clients",
    body: "Ce qui est réglé, ce qui reste dû, et l’historique de chaque client.",
  },
  {
    title: "Envoyés par e-mail, acceptés en ligne",
    body: "Le devis part au nom de votre atelier, PDF joint. Votre client le lit et l’accepte ou le refuse en ligne ; vous êtes prévenu de sa réponse.",
  },
  {
    title: "Acompte, solde et relances",
    body: "Une facture d’acompte quand le devis en prévoit un, puis une facture de solde qui la déduit. Les factures échues se relancent en un clic.",
  },
  {
    title: "Des demandes déjà structurées",
    body: "Un lien à partager : le client décrit son livre (type de projet, état, dimensions, photos) et vous recevez une fiche prête à chiffrer.",
  },
  {
    title: "Des factures qui ne bougent plus",
    body: "Numérotation continue, PDF archivable figé à l’émission, inscription dans un journal chaîné propre à votre atelier. Une erreur se corrige par un avoir, jamais en retouchant la facture.",
  },
  {
    title: "Une archive pour votre comptable",
    body: "Vous choisissez une période et téléchargez tout en un fichier : factures et avoirs en PDF, tableaux des factures et des encaissements, journal et empreintes pour vérifier que rien n’a bougé.",
  },
] as const;

export const RELIEUR_PRICING = {
  eyebrow: "Tarifs",
  title: "Un seul abonnement : 19,90 € HT par mois.",
  body: "Essai gratuit de 14 jours, sans carte bancaire. Sans engagement : vous pouvez résilier à tout moment.",
  included: [
    "Devis et factures illimités",
    "Envoi par e-mail et accord du client en ligne",
    "Factures d’acompte et de solde, relances",
    "CRM simple : clients, projets, historique",
    "Un lien de prise de projet à partager avec vos clients",
    "Votre page atelier sur mareliure.fr, avec vos réalisations",
    "Vos prix et vos photos d’opération sur chaque devis",
    "Export PDF",
    "Journal chaîné et archive par période pour votre comptable",
  ],
} as const;

export const RELIEUR_FAQ = [
  {
    question: "Ma Reliure encaisse-t-il les paiements de mes clients ?",
    answer:
      "Non. Vous fixez vos prix, vous facturez et vous êtes payé directement par votre client. Ma Reliure ne perçoit rien sur vos ventes.",
  },
  {
    question: "Est-ce que je garde la relation avec mes clients ?",
    answer:
      "Oui. Ma Reliure est votre outil, pas un intermédiaire : vos clients restent vos clients.",
  },
  {
    question: "Mes clients doivent-ils créer un compte ?",
    answer:
      "Non. S’ils vous écrivent par votre lien, ils suivent un parcours guidé sans compte, puis reçoivent un lien de suivi de leur projet.",
  },
  {
    question: "Mon client peut-il accepter le devis en ligne ?",
    answer:
      "Oui. Le devis part par e-mail avec un lien : votre client le lit, confirme l’avoir lu, puis l’accepte ou le refuse en indiquant son nom. Vous êtes prévenu de sa réponse, et la date de l’accord reste attachée au devis.",
  },
  {
    question: "Que faire si je me trompe sur une facture émise ?",
    answer: "Une facture émise ne se modifie plus : vous émettez un avoir, total ou partiel, qui la référence. Les deux pièces restent dans vos archives, numérotées et datées.",
  },
  {
    question: "Comment facturer un acompte ?",
    answer:
      "Sur un devis accepté qui prévoit un acompte, vous émettez une facture d’acompte. La facture de solde reprend ensuite tout le travail et déduit l’acompte déjà facturé.",
  },
  {
    question: "Combien de temps pour mettre en place mon compte ?",
    answer:
      "Vous créez votre compte atelier en quelques minutes, puis vous pouvez préparer vos premiers devis.",
  },
] as const;

export const RELIEUR_FINAL = {
  title: "Vos devis et vos factures, au même endroit.",
  lead: "Créez votre compte atelier.",
} as const;
