-- Site d'inscription d'un atelier : mareliure.fr (MA_RELIURE) ou finebindery.com (FINE_BINDERY).
--
-- Lu par la route publique /api/stats.json (widget d'audience) pour compter les inscriptions de
-- chaque site. La valeur est posée à la création de l'atelier, d'après le domaine de la requête
-- (jamais d'après une saisie du client). Les ateliers déjà inscrits restent à NULL : leur site
-- d'inscription n'a pas été enregistré et n'est pas deviné.
--
-- À appliquer AVANT le déploiement du Worker qui écrit cette colonne. Rejouable.

ALTER TABLE public.marketplace_binders ADD COLUMN IF NOT EXISTS signup_brand text;
ALTER TABLE public.marketplace_binders DROP CONSTRAINT IF EXISTS marketplace_binders_signup_brand_check;
ALTER TABLE public.marketplace_binders ADD CONSTRAINT marketplace_binders_signup_brand_check
  CHECK (signup_brand IS NULL OR signup_brand IN ('MA_RELIURE', 'FINE_BINDERY'));
