-- Accord d'un devis en ligne : le client reçoit un lien dans l'e-mail, lit le devis et l'accepte
-- ou le refuse en donnant son nom. Rien ne passe par un compte.
--
-- Le lien est un secret : seule son empreinte est conservée. La réponse est unique et ne se
-- modifie plus : elle est la preuve de l'accord (nom, date, lien utilisé).

CREATE TABLE IF NOT EXISTS public.marketplace_binder_quote_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id UUID NOT NULL REFERENCES public.marketplace_binder_quotes(id) ON DELETE CASCADE,
  binder_id UUID NOT NULL REFERENCES public.marketplace_binders(id) ON DELETE RESTRICT,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketplace_binder_quote_links_quote_idx
  ON public.marketplace_binder_quote_links (quote_id);

CREATE TABLE IF NOT EXISTS public.marketplace_binder_quote_responses (
  quote_id UUID PRIMARY KEY REFERENCES public.marketplace_binder_quotes(id) ON DELETE CASCADE,
  binder_id UUID NOT NULL REFERENCES public.marketplace_binders(id) ON DELETE RESTRICT,
  link_id UUID NOT NULL REFERENCES public.marketplace_binder_quote_links(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('accepted', 'refused')),
  signer_name TEXT NOT NULL CHECK (char_length(btrim(signer_name)) BETWEEN 2 AND 200),
  responded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.marketplace_quote_response_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'quote_response_immutable';
END;
$$;
DROP TRIGGER IF EXISTS marketplace_binder_quote_responses_immutable ON public.marketplace_binder_quote_responses;
CREATE TRIGGER marketplace_binder_quote_responses_immutable
  BEFORE UPDATE OR DELETE ON public.marketplace_binder_quote_responses
  FOR EACH ROW EXECUTE FUNCTION public.marketplace_quote_response_immutable();

-- La réponse du client, d'un seul bloc : lien valable, devis encore ouvert, réponse enregistrée,
-- statut changé. Deux clics simultanés ne produisent qu'une réponse.
-- Erreurs : link_unavailable, quote_closed, quote_expired. `own_agreement_required` vient du
-- déclencheur d'acceptation des devis du circuit « client propre ».
CREATE OR REPLACE FUNCTION public.marketplace_respond_to_quote(
  p_token_hash TEXT, p_decision TEXT, p_signer_name TEXT
) RETURNS TABLE (quote_id UUID, binder_id UUID, decision TEXT)
LANGUAGE plpgsql AS $$
DECLARE
  link public.marketplace_binder_quote_links%ROWTYPE;
  q public.marketplace_binder_quotes%ROWTYPE;
BEGIN
  IF p_decision NOT IN ('accepted', 'refused') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  SELECT * INTO link FROM public.marketplace_binder_quote_links WHERE token_hash = p_token_hash;
  IF NOT FOUND OR link.expires_at < now() THEN RAISE EXCEPTION 'link_unavailable'; END IF;
  SELECT * INTO q FROM public.marketplace_binder_quotes WHERE id = link.quote_id FOR UPDATE;
  IF NOT FOUND OR q.status <> 'sent' THEN RAISE EXCEPTION 'quote_closed'; END IF;
  IF q.valid_until < (now() AT TIME ZONE 'Europe/Paris')::date THEN RAISE EXCEPTION 'quote_expired'; END IF;
  INSERT INTO public.marketplace_binder_quote_responses (quote_id, binder_id, link_id, decision, signer_name)
    VALUES (q.id, q.binder_id, link.id, p_decision, btrim(p_signer_name));
  UPDATE public.marketplace_binder_quotes SET status = p_decision WHERE id = q.id;
  RETURN QUERY SELECT q.id, q.binder_id, p_decision;
END;
$$;

ALTER TABLE public.marketplace_binder_quote_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_binder_quote_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_binder_quote_links, public.marketplace_binder_quote_responses FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_respond_to_quote(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
