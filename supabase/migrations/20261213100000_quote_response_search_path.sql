-- Durcissement : fixer le search_path des deux fonctions de l'accord de devis en ligne
-- (avertissement Supabase « function_search_path_mutable »). Tous les objets y sont déjà
-- qualifiés par `public.` ; aucun changement de comportement. Rejouable.
ALTER FUNCTION public.marketplace_quote_response_immutable() SET search_path = public, pg_temp;
ALTER FUNCTION public.marketplace_respond_to_quote(TEXT, TEXT, TEXT) SET search_path = public, pg_temp;
