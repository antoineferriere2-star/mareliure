# Widget d'audience : `/api/stats.json`

Route publique qui alimente le widget iPhone. Elle ne demande pas de jeton, parce qu'un widget ne peut garder aucun secret. En contrepartie, elle ne sert que des **compteurs agrégés**.

## Appel

- `GET https://mareliure.fr/api/stats.json` renvoie les chiffres de `"site": "MaReliure"`.
- `GET https://finebindery.com/api/stats.json` renvoie les chiffres de `"site": "FineBindery"`.
- La réponse est mise en cache 5 minutes (`Cache-Control: public, max-age=300`), avec CORS ouvert (`*`).
- En cas de panne, la route répond `503` avec `{"error": "Statistiques indisponibles."}`, sans cache.

```json
{
  "site": "MaReliure",
  "generated_at": "2026-12-19T15:00:00.000Z",
  "visitors_7d": 42,
  "signups_7d": 1,
  "days": [
    { "date": "2026-12-13", "visitors": 5, "signups": 0 },
    { "date": "2026-12-19", "visitors": 8, "signups": 1 }
  ]
}
```

`days` contient toujours 7 jours, du plus ancien au plus récent, aujourd'hui compris, en dates UTC.

## Définitions

- **Visiteurs** : empreintes distinctes **par jour** sur les pages publiques du site. Ce sont les mêmes données que la fréquentation du pilotage.
  - L'empreinte est salée chaque jour, sans cookie ni adresse IP en clair : une même personne ne se reconnaît pas d'un jour à l'autre. `visitors_7d` est donc la **somme** des 7 jours.
  - Les robots et les navigateurs de l'équipe (`?interne=1`) ne sont pas enregistrés.
- **Inscriptions** : ateliers créés sur le domaine du site, d'après la colonne `marketplace_binders.signup_brand`.
  - Cette colonne est posée à la création de l'atelier d'après le domaine de la requête, jamais d'après une saisie.
  - Les ateliers de test (`is_demo`) sont exclus.
  - Les ateliers inscrits avant cette colonne n'ont pas de site d'inscription et ne sont comptés nulle part.
  - Si les inscriptions ne peuvent pas être lues, `signups_7d` et chaque `signups` valent `null`. Les visiteurs restent servis.

## Ce que la route ne donne pas

Ni devis, ni factures, ni chiffre d'affaires : ils restent au tableau de bord privé. Elle ne renvoie jamais une ligne, une empreinte ou une donnée personnelle.

## Mise en production

1. Appliquer la migration `20261219100000_binder_signup_brand.sql`. Elle ajoute la colonne facultative, est rejouable et ne modifie aucune donnée.
2. Déployer ensuite le Worker. Dans l'ordre inverse, la création d'un atelier échouerait, puisqu'elle écrit une colonne qui n'existerait pas encore.
