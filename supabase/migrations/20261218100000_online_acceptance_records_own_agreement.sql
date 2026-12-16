-- Accord en ligne d'un devis « client propre » sans acompte.
--
-- Le déclencheur `marketplace_require_own_agreement` exige un accord référencé pour accepter un
-- tel devis. Jusqu'ici, seul l'atelier pouvait l'enregistrer (marketplace_accept_own_quote) :
-- quand le client acceptait lui-même par le lien de l'e-mail, l'acceptation échouait avec
-- `own_agreement_required` et le client lisait « Ce devis demande un accord particulier ».
--
-- Désormais, la réponse en ligne du client EST l'accord : son nom, la date et le lien utilisé
-- sont la preuve. L'accord est enregistré dans la même transaction que la réponse, aux mêmes
-- conditions que par l'atelier (devis éligible : client propre, sans acompte, envoyé, valable,
-- vendeur identifiable). Un devis non éligible garde le comportement actuel.
--
-- L'accord porte soit l'auteur côté atelier (actor_id), soit le lien de réponse du client
-- (response_link_id), jamais les deux ni aucun. Aucune donnée existante n'est modifiée.
-- Rejouable.

ALTER TABLE public.marketplace_own_client_agreements
  ADD COLUMN IF NOT EXISTS response_link_id uuid REFERENCES public.marketplace_binder_quote_links(id) ON DELETE RESTRICT;
ALTER TABLE public.marketplace_own_client_agreements ALTER COLUMN actor_id DROP NOT NULL;
ALTER TABLE public.marketplace_own_client_agreements DROP CONSTRAINT IF EXISTS marketplace_own_client_agreements_one_author;
ALTER TABLE public.marketplace_own_client_agreements ADD CONSTRAINT marketplace_own_client_agreements_one_author
  CHECK ((actor_id IS NULL) <> (response_link_id IS NULL));

CREATE OR REPLACE FUNCTION public.marketplace_respond_to_quote(
  p_token_hash TEXT, p_decision TEXT, p_signer_name TEXT
) RETURNS TABLE (quote_id UUID, binder_id UUID, decision TEXT)
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  link public.marketplace_binder_quote_links%ROWTYPE;
  q public.marketplace_binder_quotes%ROWTYPE;
  v_signer TEXT := btrim(p_signer_name);
BEGIN
  IF p_decision NOT IN ('accepted', 'refused') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  SELECT * INTO link FROM public.marketplace_binder_quote_links WHERE token_hash = p_token_hash;
  IF NOT FOUND OR link.expires_at < now() THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  SELECT * INTO q FROM public.marketplace_binder_quotes WHERE id = link.quote_id FOR UPDATE;
  IF NOT FOUND OR q.status <> 'sent' THEN RAISE EXCEPTION 'quote_closed'; END IF;
  IF q.valid_until < (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'quote_expired'; END IF;
  INSERT INTO public.marketplace_binder_quote_responses (quote_id, binder_id, link_id, decision, signer_name)
    VALUES (q.id, q.binder_id, link.id, p_decision, v_signer);
  -- L'accord du client vaut accord référencé, si le devis y est éligible et n'en a pas déjà un.
  IF p_decision = 'accepted'
    AND public.marketplace_own_quote_eligible(q.id, q.binder_id)
    AND NOT EXISTS (SELECT 1 FROM public.marketplace_own_client_agreements a WHERE a.quote_id = q.id) THEN
    INSERT INTO public.marketplace_own_client_agreements (quote_id, binder_id, actor_id, response_link_id, evidence, terms)
    VALUES (q.id, q.binder_id, NULL, link.id,
      left('Accord en ligne du client : ' || v_signer, 500),
      jsonb_build_object('version', 'own-external-v1', 'revision', md5(to_jsonb(q)::text), 'seller', q.issuer,
        'currency', q.currency, 'total_ttc_cents', q.total_ttc_cents, 'collection', 'external',
        'platform_fee_cents', 0, 'channel', 'online_response'));
  END IF;
  UPDATE public.marketplace_binder_quotes SET status = p_decision WHERE id = q.id;
  RETURN QUERY SELECT q.id, q.binder_id, p_decision;
END;
$$;

REVOKE ALL ON FUNCTION public.marketplace_respond_to_quote(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
