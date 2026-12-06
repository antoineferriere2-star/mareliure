# Ouverture de l'abonnement à 19,90 € HT — configuration Stripe (6 décembre 2026)

Statut : **non exécuté**. L'outil Stripe de la session n'est pas autorisé, et la création d'un prix en production exige la clé live, que Claude ne manipule pas.

## Ce que le code attend (`workshopSubscription.server.ts`)
- un seul prix actif portant le lookup key `WORKSHOP_PRICE_LOOKUP_KEY`, en EUR, 1 990 centimes, `tax_behavior = exclusive`, mensuel ;
- un taux de TVA manuel français actif, 20 %, hors taxes, dont l'identifiant est dans `WORKSHOP_SUBSCRIPTION_VAT_RATE_ID` ;
- `WORKSHOP_SUBSCRIPTION_TAX_APPROVED=true` ;
- `WORKSHOP_SUBSCRIPTION_TERMS_READY` égal à `WORKSHOP_SUBSCRIPTION_TERMS` ;
- le drapeau `subscription_open` activé en base.

## Étapes (à faire par Antoine ou par Codex, une par une)
1. Dans le tableau de bord Stripe (compte production), créer le prix 19,90 € HT mensuel sur le produit abonnement. Le lookup key actuel (`oppe_workshop_monthly_15_eur_v1`) pointe sur l'ancien prix à 15 € : utiliser « transférer le lookup key » vers le nouveau prix, ou choisir un nouveau lookup key et le reporter dans `src/marketplace/billing/workshopSubscription.ts`.
2. Créer le taux de TVA manuel France 20 % (exclusif) s'il n'existe pas, et noter son identifiant `txr_…`.
3. Poser les secrets du Worker : `WORKSHOP_SUBSCRIPTION_VAT_RATE_ID`, `WORKSHOP_SUBSCRIPTION_TAX_APPROVED`, `WORKSHOP_SUBSCRIPTION_TERMS_READY`.
4. Recette complète en mode test d'abord (script `scripts/setupWorkshopStripeProducts.ts --test`), sans saisir de carte réelle.

## Point de décision
`WORKSHOP_SUBSCRIPTION_TERMS` vaut encore `oppe-workshop-2026-10-07-v2`, valeur aussi vérifiée par la migration `20261007180000_workshop_fee_vat_documents.sql`. Les conditions ont changé (version du 6 décembre) : leur donner un nouvel identifiant demande une migration et un nouveau test. Je ne l'ai pas fait sans accord.

## Hors périmètre
Fine Bindery en dollars : les contrôles n'acceptent que l'euro avec la TVA française. Décision à prendre avant d'ouvrir l'abonnement côté Fine Bindery.
