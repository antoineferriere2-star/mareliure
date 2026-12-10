-- Un atelier peut choisir d'afficher un prix calculé à la fin du Project Intake.
-- Désactivé par défaut : aucun atelier ne montre un prix sans l'avoir demandé.
ALTER TABLE public.marketplace_binder_billing_profiles
  ADD COLUMN IF NOT EXISTS intake_estimate_enabled BOOLEAN NOT NULL DEFAULT false;
