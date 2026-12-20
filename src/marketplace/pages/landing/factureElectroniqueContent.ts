/**
 * Page « Facture électronique : ce qui change pour un relieur » (20 décembre 2026).
 *
 * Le calendrier vient des pages officielles citées dans `FACTURE_ELECTRONIQUE_SOURCES`
 * (vérifiées le 20 décembre 2026). Deux règles :
 * - ne rien annoncer que l'outil ne fait pas : l'émission par une plateforme agréée
 *   « sera proposée », avec la même formule que la FAQ de /tarifs ;
 * - jamais « conforme » ni « certifié » : l'outil prépare des factures, il ne délivre
 *   aucune attestation.
 */

export const FACTURE_ELECTRONIQUE_PAGE = {
  eyebrow: "Facture électronique",
  title: "Facture électronique : ce qui change pour un relieur",
  lead:
    "À partir du 1er septembre 2027, les petites entreprises, micro-entrepreneurs compris, émettront leurs factures entre professionnels par une plateforme agréée. Voici le calendrier, ce qui vous concerne selon vos clients, et ce que Ma Reliure fait déjà pour vous.",
  verified: "Calendrier vérifié le 20 décembre 2026 sur les sites de l’administration.",
} as const;

export const FACTURE_ELECTRONIQUE_TIMELINE = [
  {
    date: "1er septembre 2026",
    title: "Toutes les entreprises reçoivent",
    body:
      "Chaque entreprise doit pouvoir recevoir des factures électroniques, par l’intermédiaire d’une plateforme agréée de son choix. Cela vaut pour un atelier qui reçoit les factures de ses fournisseurs. Seules les grandes entreprises et les entreprises de taille intermédiaire émettent dès cette date.",
  },
  {
    date: "1er septembre 2027",
    title: "Les petites entreprises émettent",
    body:
      "Les PME et les micro-entreprises émettent à leur tour leurs factures électroniques à destination de leurs clients professionnels. La transmission des données des ventes aux particuliers (e-reporting) commence à la même date.",
  },
] as const;

export const FACTURE_ELECTRONIQUE_CASES = {
  title: "Ce qui vous concerne, selon vos clients",
  items: [
    {
      title: "Vos clients professionnels",
      body:
        "Une librairie, une bibliothèque privée, une étude, une entreprise qui fait relier ses registres : à partir du 1er septembre 2027, la facture passe par votre plateforme agréée, dans un format structuré. Un PDF envoyé par e-mail ne suffira plus.",
    },
    {
      title: "Vos clients particuliers",
      body:
        "Pas de facture électronique pour eux : vous continuez à leur remettre une facture lisible. En revanche, les données de ces ventes sont transmises à l’administration (e-reporting), à partir du 1er septembre 2027.",
    },
    {
      title: "Vos fournisseurs",
      body:
        "Cuir, papier, toile, fers à dorer : depuis le 1er septembre 2026, leurs factures peuvent vous arriver par voie électronique. Il vous faut donc une plateforme agréée pour les recevoir.",
    },
  ],
} as const;

export const FACTURE_ELECTRONIQUE_TODAY = {
  title: "Ce que Ma Reliure fait déjà",
  items: [
    "Les mentions obligatoires sont vérifiées avant l’émission : SIREN, SIRET, régime de TVA, mention de franchise en base le cas échéant.",
    "La numérotation est continue et une facture émise ne se modifie plus : une erreur se corrige par un avoir.",
    "Chaque facture est enregistrée au format PDF/A, prévu pour l’archivage long.",
    "Un journal chaîné garde la trace des émissions, et une archive par période est prête pour votre comptable.",
  ],
  next:
    "L’émission par une plateforme agréée sera proposée dans l’outil avant le 1er septembre 2027. D’ici là, vous restez responsable de vos obligations déclaratives.",
} as const;

export const FACTURE_ELECTRONIQUE_FAQ = [
  {
    question: "Je suis micro-entrepreneur en franchise de TVA : suis-je concerné ?",
    answer:
      "Oui. La franchise en base de TVA ne dispense pas de la réforme : vous devez pouvoir recevoir des factures électroniques depuis le 1er septembre 2026, et vous émettrez les vôtres à partir du 1er septembre 2027.",
  },
  {
    question: "Mes clients sont presque tous des particuliers. Qu’est-ce qui change ?",
    answer:
      "Vos factures à des particuliers ne deviennent pas électroniques. À partir du 1er septembre 2027, les données de ces ventes sont transmises à l’administration par e-reporting.",
  },
  {
    question: "Un PDF envoyé par e-mail restera-t-il une facture valable ?",
    answer:
      "Entre professionnels, non : à partir du 1er septembre 2027, la facture doit passer par une plateforme agréée, dans un format structuré. Pour un particulier, un PDF reste possible.",
  },
  {
    question: "Dois-je choisir une plateforme agréée dès maintenant ?",
    answer:
      "Pour recevoir les factures de vos fournisseurs, oui : la réception est obligatoire depuis le 1er septembre 2026. Le choix de la plateforme est libre.",
  },
] as const;

export const FACTURE_ELECTRONIQUE_SOURCES = [
  {
    label: "Tout savoir sur la facturation électronique pour les entreprises (economie.gouv.fr)",
    href: "https://www.economie.gouv.fr/tout-savoir-sur-la-facturation-electronique-pour-les-entreprises",
  },
  {
    label: "Guide pratique de la facturation électronique (impots.gouv.fr, PDF)",
    href: "https://www.impots.gouv.fr/sites/default/files/media/1_metier/2_professionnel/EV/2_gestion/290_facturation_electronique/guide_pratique_facturation_electronique.pdf",
  },
] as const;
