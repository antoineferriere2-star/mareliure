-- Facture d'acompte et facture de solde.
--
-- Avant : la facture recopiait « acompte demandé » du devis, sans facture d'acompte. Le PDF figé d'une facture
-- finale affichait donc un acompte « demandé » qui n'avait jamais été facturé, et la facture électronique
-- refusait toute facture portant un acompte.
--
-- Désormais, pour un devis accepté qui prévoit un acompte :
--   1. l'atelier peut émettre UNE facture d'acompte (invoice_kind = 'deposit'). Son montant TTC est l'acompte
--      du devis, ventilé par taux de TVA au prorata du devis. Le devis reste « accepté » ;
--   2. la facture de solde (invoice_kind = 'standard') reprend les lignes du devis et déduit la facture
--      d'acompte émise (deposit_invoice_id). Ses totaux enregistrés sont NETS de l'acompte : paiements,
--      relances, avoirs et journal travaillent sur ce qui reste dû, et le chiffre d'affaires n'est pas compté
--      deux fois. Le total de la prestation se relit : totaux nets + facture d'acompte.
-- Une facture de solde ne porte plus « acompte demandé » (deposit_* à zéro) : c'est le rôle de la facture
-- d'acompte. Les factures déjà créées ne changent pas.
-- Rejouable.

ALTER TABLE public.marketplace_binder_invoices
  ADD COLUMN IF NOT EXISTS invoice_kind TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS deposit_invoice_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_invoices_kind_check') THEN
    ALTER TABLE public.marketplace_binder_invoices ADD CONSTRAINT marketplace_binder_invoices_kind_check
      CHECK (invoice_kind IN ('standard', 'deposit') AND (invoice_kind = 'standard' OR deposit_invoice_id IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_invoices_deposit_invoice_fkey') THEN
    ALTER TABLE public.marketplace_binder_invoices ADD CONSTRAINT marketplace_binder_invoices_deposit_invoice_fkey
      FOREIGN KEY (deposit_invoice_id) REFERENCES public.marketplace_binder_invoices(id) ON DELETE RESTRICT;
  END IF;
  -- Une facture d'acompte et une facture de solde au plus par devis (avant : une seule facture par devis).
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_invoices_quote_id_key') THEN
    ALTER TABLE public.marketplace_binder_invoices DROP CONSTRAINT marketplace_binder_invoices_quote_id_key;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_invoices_quote_kind_key') THEN
    ALTER TABLE public.marketplace_binder_invoices ADD CONSTRAINT marketplace_binder_invoices_quote_kind_key
      UNIQUE (quote_id, invoice_kind);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_invoices_deposit_invoice_key') THEN
    ALTER TABLE public.marketplace_binder_invoices ADD CONSTRAINT marketplace_binder_invoices_deposit_invoice_key
      UNIQUE (deposit_invoice_id);
  END IF;
END $$;

-- Ventilation de l'acompte par taux de TVA, au prorata du TTC de chaque taux du devis. Le dernier taux reçoit
-- l'arrondi : la somme vaut exactement l'acompte du devis. Un devis sans ventilation (franchise) forme un
-- seul groupe à 0 %.
CREATE OR REPLACE FUNCTION public.marketplace_binder_deposit_groups(p_quote public.marketplace_binder_quotes)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v_groups jsonb := p_quote.vat_breakdown;
  v_out jsonb := '[]'::jsonb;
  v_left bigint := p_quote.deposit_cents;
  v_n integer; v_i integer := 0; g jsonb; v_rate integer; v_ttc bigint; v_dep bigint; v_ht bigint;
BEGIN
  IF p_quote.deposit_cents <= 0 OR p_quote.total_ttc_cents <= 0 THEN RETURN '[]'::jsonb; END IF;
  IF v_groups IS NULL OR jsonb_array_length(v_groups) = 0 THEN
    v_groups := jsonb_build_array(jsonb_build_object('vatRateBps', 0, 'baseHtCents', p_quote.total_ht_cents, 'vatCents', p_quote.total_vat_cents));
  END IF;
  v_n := jsonb_array_length(v_groups);
  FOR g IN SELECT value FROM jsonb_array_elements(v_groups) ORDER BY (value->>'vatRateBps')::integer LOOP
    v_i := v_i + 1;
    v_rate := (g->>'vatRateBps')::integer;
    v_ttc := (g->>'baseHtCents')::bigint + (g->>'vatCents')::bigint;
    v_dep := CASE WHEN v_i = v_n THEN v_left ELSE floor(v_ttc::numeric * p_quote.deposit_cents / p_quote.total_ttc_cents)::bigint END;
    v_left := v_left - v_dep;
    IF v_dep <> 0 THEN
      v_ht := round(v_dep::numeric * 10000 / (10000 + v_rate))::bigint;
      v_out := v_out || jsonb_build_array(jsonb_build_object('vatRateBps', v_rate, 'baseHtCents', v_ht, 'vatCents', v_dep - v_ht));
    END IF;
  END LOOP;
  RETURN v_out;
END $$;

-- Brouillon de facture d'acompte. Mêmes règles d'entrée que la facture de solde (devis accepté), plus :
-- un acompte prévu au devis, et pas encore de facture de solde.
CREATE OR REPLACE FUNCTION public.marketplace_binder_create_deposit_invoice_draft(
  p_binder_id UUID, p_quote_id UUID, p_draft JSONB
) RETURNS UUID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_quote public.marketplace_binder_quotes%ROWTYPE;
  v_existing UUID;
  v_id UUID := gen_random_uuid();
  v_groups jsonb;
  v_ht bigint; v_vat bigint;
  v_multi boolean;
BEGIN
  SELECT id INTO v_existing FROM public.marketplace_binder_invoices
  WHERE quote_id = p_quote_id AND binder_id = p_binder_id AND invoice_kind = 'deposit';
  IF FOUND THEN RETURN v_existing; END IF;

  SELECT * INTO v_quote FROM public.marketplace_binder_quotes
  WHERE id = p_quote_id AND binder_id = p_binder_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quote_not_found'; END IF;
  IF v_quote.status <> 'accepted' THEN RAISE EXCEPTION 'quote_not_accepted'; END IF;
  IF v_quote.deposit_cents <= 0 THEN RAISE EXCEPTION 'quote_has_no_deposit'; END IF;
  IF EXISTS (SELECT 1 FROM public.marketplace_binder_invoices
             WHERE quote_id = p_quote_id AND binder_id = p_binder_id AND invoice_kind = 'standard') THEN
    RAISE EXCEPTION 'final_invoice_exists';
  END IF;

  v_groups := public.marketplace_binder_deposit_groups(v_quote);
  SELECT coalesce(sum((g->>'baseHtCents')::bigint), 0), coalesce(sum((g->>'vatCents')::bigint), 0)
    INTO v_ht, v_vat FROM jsonb_array_elements(v_groups) g;
  v_multi := jsonb_array_length(v_groups) > 1;

  INSERT INTO public.marketplace_binder_invoices (
    id, binder_id, quote_id, client_id, invoice_number, status, invoice_kind, issue_date,
    service_date, due_date, operation_nature,
    client_name, client_email, client_phone, client_address_line1, client_postal_code, client_city, client_country,
    client_type, client_legal_name, client_billing_address_line1, client_billing_postal_code,
    client_billing_city, client_billing_country, client_siren, client_vat_number,
    client_purchase_order_number, client_public_service_code, client_public_commitment_number,
    book_title, book_author, height_mm, width_mm, spine_mm, book_notes,
    currency, issuer, vat_regime, vat_mention, payment_terms, notes,
    early_payment_discount_terms, late_penalty_terms,
    subtotal_cents, discount_type, discount_value, discount_cents,
    total_ht_cents, total_vat_cents, total_ttc_cents, vat_breakdown,
    deposit_type, deposit_value, deposit_cents
  ) VALUES (
    v_id, p_binder_id, p_quote_id, v_quote.client_id, NULL, 'draft', 'deposit', (p_draft->>'issue_date')::date,
    (p_draft->>'service_date')::date, (p_draft->>'due_date')::date, p_draft->>'operation_nature',
    v_quote.client_name, v_quote.client_email, v_quote.client_phone, v_quote.client_address_line1,
    v_quote.client_postal_code, v_quote.client_city, v_quote.client_country,
    p_draft->>'client_type', p_draft->>'client_legal_name',
    COALESCE(p_draft->>'client_billing_address_line1', v_quote.client_address_line1),
    COALESCE(p_draft->>'client_billing_postal_code', v_quote.client_postal_code),
    COALESCE(p_draft->>'client_billing_city', v_quote.client_city),
    COALESCE(p_draft->>'client_billing_country', v_quote.client_country),
    p_draft->>'client_siren', p_draft->>'client_vat_number', p_draft->>'client_purchase_order_number',
    p_draft->>'client_public_service_code', p_draft->>'client_public_commitment_number',
    v_quote.book_title, v_quote.book_author, v_quote.height_mm, v_quote.width_mm, v_quote.spine_mm, v_quote.book_notes,
    v_quote.currency, p_draft->'issuer', v_quote.vat_regime, p_draft->>'vat_mention',
    p_draft->>'payment_terms', p_draft->>'notes', p_draft->>'early_payment_discount_terms',
    p_draft->>'late_penalty_terms', v_ht, 'NONE', 0, 0,
    v_ht, v_vat, v_ht + v_vat,
    CASE WHEN jsonb_array_length(v_quote.vat_breakdown) = 0 THEN '[]'::jsonb ELSE v_groups END,
    'NONE', 0, 0
  );

  -- Une ligne par taux de TVA. Nature : « bien » seulement si toutes les lignes du devis à ce taux en sont.
  INSERT INTO public.marketplace_binder_invoice_items (
    invoice_id, binder_id, position, line_key, block_key, block_label, block_book_count,
    service_id, label, description, unit, quantity, unit_price_cents, vat_rate_bps, total_ht_cents, operation_nature
  ) SELECT v_id, p_binder_id, ord::integer, 'acompte-' || (g->>'vatRateBps'), 'acompte', 'Acompte', 1,
      NULL,
      'Acompte sur le devis n° ' || v_quote.quote_number
        || CASE WHEN v_multi THEN ' (TVA ' || replace(rtrim(rtrim(to_char((g->>'vatRateBps')::numeric / 100, 'FM990.00'), '0'), '.'), '.', ',') || ' %)' ELSE '' END,
      CASE WHEN v_quote.book_title IS NOT NULL THEN 'Ouvrage : ' || v_quote.book_title END,
      NULL, 1, (g->>'baseHtCents')::integer, (g->>'vatRateBps')::integer, (g->>'baseHtCents')::integer,
      CASE WHEN EXISTS (SELECT 1 FROM public.marketplace_binder_quote_items qi
                        WHERE qi.quote_id = p_quote_id AND qi.vat_rate_bps = (g->>'vatRateBps')::integer)
            AND NOT EXISTS (SELECT 1 FROM public.marketplace_binder_quote_items qi
                        WHERE qi.quote_id = p_quote_id AND qi.vat_rate_bps = (g->>'vatRateBps')::integer
                          AND qi.operation_nature <> 'bien')
           THEN 'bien' ELSE 'service' END
    FROM jsonb_array_elements(v_groups) WITH ORDINALITY AS t(g, ord);
  RETURN v_id;
END $$;

-- Facture de solde : identique à la version précédente, sauf la déduction de la facture d'acompte émise.
CREATE OR REPLACE FUNCTION public.marketplace_binder_create_invoice_draft(
  p_binder_id UUID, p_quote_id UUID, p_draft JSONB
) RETURNS UUID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_quote public.marketplace_binder_quotes%ROWTYPE;
  v_deposit public.marketplace_binder_invoices%ROWTYPE;
  v_has_deposit boolean := false;
  v_existing UUID;
  v_id UUID := gen_random_uuid();
  v_breakdown jsonb;
BEGIN
  SELECT id INTO v_existing FROM public.marketplace_binder_invoices
  WHERE quote_id = p_quote_id AND binder_id = p_binder_id AND invoice_kind = 'standard';
  IF FOUND THEN RETURN v_existing; END IF;

  SELECT * INTO v_quote FROM public.marketplace_binder_quotes
  WHERE id = p_quote_id AND binder_id = p_binder_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'quote_not_found'; END IF;
  IF v_quote.status <> 'accepted' THEN RAISE EXCEPTION 'quote_not_accepted'; END IF;

  SELECT * INTO v_deposit FROM public.marketplace_binder_invoices
  WHERE quote_id = p_quote_id AND binder_id = p_binder_id AND invoice_kind = 'deposit' FOR UPDATE;
  IF FOUND THEN
    IF v_deposit.status = 'draft' THEN RAISE EXCEPTION 'deposit_invoice_pending'; END IF;
    -- Une facture d'acompte annulée par avoir (statut ou avoirs cumulés) n'est plus déduite.
    v_has_deposit := v_deposit.status = 'issued'
      AND coalesce((SELECT sum(total_ttc_cents) FROM public.marketplace_binder_credit_notes WHERE invoice_id = v_deposit.id), 0)
          < v_deposit.total_ttc_cents;
  END IF;

  v_breakdown := v_quote.vat_breakdown;
  IF v_has_deposit AND jsonb_array_length(v_quote.vat_breakdown) > 0 THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
        'vatRateBps', (q->>'vatRateBps')::integer,
        'baseHtCents', (q->>'baseHtCents')::bigint - coalesce((d->>'baseHtCents')::bigint, 0),
        'vatCents', (q->>'vatCents')::bigint - coalesce((d->>'vatCents')::bigint, 0))
        ORDER BY (q->>'vatRateBps')::integer), '[]'::jsonb)
      INTO v_breakdown
      FROM jsonb_array_elements(v_quote.vat_breakdown) q
      LEFT JOIN LATERAL (SELECT value AS d FROM jsonb_array_elements(v_deposit.vat_breakdown)
                         WHERE (value->>'vatRateBps')::integer = (q->>'vatRateBps')::integer LIMIT 1) dd ON true;
  END IF;

  INSERT INTO public.marketplace_binder_invoices (
    id, binder_id, quote_id, client_id, invoice_number, status, invoice_kind, deposit_invoice_id, issue_date,
    service_date, due_date, operation_nature,
    client_name, client_email, client_phone, client_address_line1, client_postal_code, client_city, client_country,
    client_type, client_legal_name, client_billing_address_line1, client_billing_postal_code,
    client_billing_city, client_billing_country, client_siren, client_vat_number,
    client_purchase_order_number, client_public_service_code, client_public_commitment_number,
    book_title, book_author, height_mm, width_mm, spine_mm, book_notes,
    currency, issuer, vat_regime, vat_mention, payment_terms, notes,
    early_payment_discount_terms, late_penalty_terms,
    subtotal_cents, discount_type, discount_value, discount_cents,
    total_ht_cents, total_vat_cents, total_ttc_cents, vat_breakdown,
    deposit_type, deposit_value, deposit_cents
  ) VALUES (
    v_id, p_binder_id, p_quote_id, v_quote.client_id, NULL, 'draft', 'standard',
    CASE WHEN v_has_deposit THEN v_deposit.id END, (p_draft->>'issue_date')::date,
    (p_draft->>'service_date')::date, (p_draft->>'due_date')::date, p_draft->>'operation_nature',
    v_quote.client_name, v_quote.client_email, v_quote.client_phone, v_quote.client_address_line1,
    v_quote.client_postal_code, v_quote.client_city, v_quote.client_country,
    p_draft->>'client_type', p_draft->>'client_legal_name',
    COALESCE(p_draft->>'client_billing_address_line1', v_quote.client_address_line1),
    COALESCE(p_draft->>'client_billing_postal_code', v_quote.client_postal_code),
    COALESCE(p_draft->>'client_billing_city', v_quote.client_city),
    COALESCE(p_draft->>'client_billing_country', v_quote.client_country),
    p_draft->>'client_siren', p_draft->>'client_vat_number', p_draft->>'client_purchase_order_number',
    p_draft->>'client_public_service_code', p_draft->>'client_public_commitment_number',
    v_quote.book_title, v_quote.book_author, v_quote.height_mm, v_quote.width_mm, v_quote.spine_mm, v_quote.book_notes,
    v_quote.currency, p_draft->'issuer', v_quote.vat_regime, p_draft->>'vat_mention',
    p_draft->>'payment_terms', p_draft->>'notes', p_draft->>'early_payment_discount_terms',
    p_draft->>'late_penalty_terms', v_quote.subtotal_cents, v_quote.discount_type, v_quote.discount_value,
    v_quote.discount_cents,
    v_quote.total_ht_cents - CASE WHEN v_has_deposit THEN v_deposit.total_ht_cents ELSE 0 END,
    v_quote.total_vat_cents - CASE WHEN v_has_deposit THEN v_deposit.total_vat_cents ELSE 0 END,
    v_quote.total_ttc_cents - CASE WHEN v_has_deposit THEN v_deposit.total_ttc_cents ELSE 0 END,
    v_breakdown, 'NONE', 0, 0
  );

  INSERT INTO public.marketplace_binder_invoice_items (
    invoice_id, binder_id, position, line_key, block_key, block_label, block_book_count,
    block_height_mm, block_width_mm, block_spine_mm, service_id, label, description,
    unit, quantity, unit_price_cents, vat_rate_bps, total_ht_cents, operation_nature
  ) SELECT v_id, binder_id, position, line_key, block_key, block_label, block_book_count,
    block_height_mm, block_width_mm, block_spine_mm, service_id, label, description,
    unit, quantity, unit_price_cents, vat_rate_bps, total_ht_cents, operation_nature
  FROM public.marketplace_binder_quote_items
  WHERE quote_id = p_quote_id AND binder_id = p_binder_id ORDER BY position;
  RETURN v_id;
END $$;

-- Émission : identique, sauf qu'une facture d'acompte ne passe pas le devis à « facturé ».
CREATE OR REPLACE FUNCTION public.marketplace_binder_issue_invoice(p_binder_id uuid, p_invoice_id uuid, p_legal_mentions jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE
  v_invoice public.marketplace_binder_invoices%ROWTYPE;
  v_number TEXT;
  v_at timestamptz := public.marketplace_issue_clock();
  v_today DATE := public.marketplace_paris_date(v_at);
  v_mention TEXT;
  v_country TEXT;
BEGIN
  SELECT * INTO v_invoice FROM public.marketplace_binder_invoices
  WHERE id = p_invoice_id AND binder_id = p_binder_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_found'; END IF;
  IF v_invoice.status IN ('issued', 'credited') THEN RETURN v_invoice.id; END IF;
  v_country := upper(btrim(COALESCE(v_invoice.client_billing_country, 'FR')));
  IF v_invoice.service_date IS NULL OR v_invoice.due_date IS NULL OR v_invoice.due_date < v_today
    OR v_invoice.operation_nature IS NULL OR v_invoice.client_type IS NULL
    OR v_invoice.client_billing_address_line1 IS NULL OR v_invoice.client_billing_postal_code IS NULL
    OR v_invoice.client_billing_city IS NULL OR v_country !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  IF NULLIF(btrim(v_invoice.issuer->>'legalForm'), '') IS NULL
    OR NOT public.marketplace_siren_valid(public.marketplace_company_id_digits(v_invoice.issuer->>'siren'))
    OR NOT public.marketplace_siret_valid(public.marketplace_company_id_digits(v_invoice.issuer->>'siret'))
    OR left(public.marketplace_company_id_digits(v_invoice.issuer->>'siret'), 9) IS DISTINCT FROM public.marketplace_company_id_digits(v_invoice.issuer->>'siren')
    OR NULLIF(btrim(v_invoice.issuer->>'addressLine1'), '') IS NULL
    OR NULLIF(btrim(v_invoice.issuer->>'postalCode'), '') IS NULL
    OR NULLIF(btrim(v_invoice.issuer->>'city'), '') IS NULL THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  IF v_invoice.vat_regime = 'VAT_LIABLE' AND (NULLIF(btrim(v_invoice.issuer->>'vatNumber'), '') IS NULL
    OR COALESCE(v_invoice.issuer->>'vatFilingRegime', '') NOT IN ('reel_simplifie', 'reel_normal'))
    THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  -- Franchise : la mention légale est posée automatiquement si l'atelier n'en a pas saisi.
  v_mention := NULLIF(btrim(v_invoice.vat_mention), '');
  IF v_invoice.vat_regime = 'FRANCHISE' AND v_mention IS NULL THEN
    v_mention := 'TVA non applicable, art. 293 B du CGI';
  END IF;
  IF v_invoice.vat_regime NOT IN ('FRANCHISE', 'VAT_LIABLE') THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  IF v_invoice.client_type IN ('business', 'public_entity') AND (
    NULLIF(btrim(v_invoice.client_legal_name), '') IS NULL OR NULLIF(btrim(v_invoice.payment_terms), '') IS NULL
    OR NULLIF(btrim(v_invoice.early_payment_discount_terms), '') IS NULL
    OR NULLIF(btrim(v_invoice.late_penalty_terms), '') IS NULL
  ) THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  -- SIREN du client : obligatoire pour le public et pour un professionnel facturé en France ; toujours valide s'il est saisi.
  IF (v_invoice.client_type = 'public_entity' OR (v_invoice.client_type = 'business' AND v_country = 'FR'))
    AND NULLIF(btrim(v_invoice.client_siren), '') IS NULL THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  IF NULLIF(btrim(v_invoice.client_siren), '') IS NOT NULL AND NOT public.marketplace_siren_valid(public.marketplace_company_id_digits(v_invoice.client_siren))
    THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.marketplace_binder_invoice_items WHERE invoice_id = p_invoice_id)
    THEN RAISE EXCEPTION 'invoice_incomplete'; END IF;
  -- La facture d'acompte ne s'émet plus une fois la facture de solde créée : elle ne serait pas déduite.
  IF v_invoice.invoice_kind = 'deposit' AND EXISTS (SELECT 1 FROM public.marketplace_binder_invoices
      WHERE quote_id = v_invoice.quote_id AND invoice_kind = 'standard') THEN RAISE EXCEPTION 'final_invoice_exists'; END IF;

  v_number := public.marketplace_binder_next_document_number(p_binder_id, 'invoice', EXTRACT(YEAR FROM v_today)::integer);
  UPDATE public.marketplace_binder_invoices SET
    invoice_number = v_number, status = 'issued', issued_at = v_at, issue_date = v_today,
    client_billing_country = v_country, vat_mention = v_mention,
    legal_mentions = COALESCE(p_legal_mentions, '[]'::jsonb),
    retained_until = (date_trunc('year', v_today) + interval '11 years - 1 day')::date,
    updated_at = now()
  WHERE id = p_invoice_id;
  IF v_invoice.invoice_kind = 'standard' THEN
    UPDATE public.marketplace_binder_quotes SET status = 'invoiced' WHERE id = v_invoice.quote_id;
  END IF;
  RETURN p_invoice_id;
END;
$function$;

-- Montant convenu : la facture d'acompte vaut l'acompte du devis ; la facture de solde plus sa facture
-- d'acompte valent le total convenu. Le type et le lien d'acompte ne changent plus après création.
CREATE OR REPLACE FUNCTION public.marketplace_invoice_agreed_amount()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v_expected bigint;
BEGIN
  IF TG_OP='UPDATE' AND (NEW.payment_snapshot IS DISTINCT FROM OLD.payment_snapshot OR NEW.quote_id IS DISTINCT FROM OLD.quote_id
    OR NEW.invoice_kind IS DISTINCT FROM OLD.invoice_kind OR NEW.deposit_invoice_id IS DISTINCT FROM OLD.deposit_invoice_id) THEN
    RAISE EXCEPTION 'invoice_payment_terms_immutable';
  END IF;
  IF NEW.status='issued' AND NEW.payment_snapshot IS NOT NULL THEN
    IF NEW.invoice_kind = 'deposit' THEN
      SELECT deposit_cents INTO v_expected FROM public.marketplace_binder_quotes WHERE id = NEW.quote_id;
    ELSE
      v_expected := (NEW.payment_snapshot->>'total_ttc_cents')::bigint
        - coalesce((SELECT total_ttc_cents FROM public.marketplace_binder_invoices WHERE id = NEW.deposit_invoice_id), 0);
    END IF;
    IF v_expected IS DISTINCT FROM NEW.total_ttc_cents
      OR NEW.payment_snapshot->>'currency' IS DISTINCT FROM NEW.currency
      OR NEW.payment_snapshot->>'quote_id' IS DISTINCT FROM NEW.quote_id::text
    THEN RAISE EXCEPTION 'invoice_requires_new_agreed_quote'; END IF;
  END IF;
  RETURN NEW;
END $function$;

-- Le lien d'acompte désigne la facture d'acompte émise du même devis et du même atelier.
CREATE OR REPLACE FUNCTION public.marketplace_binder_invoice_deposit_link()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.deposit_invoice_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.marketplace_binder_invoices d
    WHERE d.id = NEW.deposit_invoice_id AND d.binder_id = NEW.binder_id AND d.quote_id = NEW.quote_id
      AND d.invoice_kind = 'deposit' AND d.status = 'issued'
  ) THEN RAISE EXCEPTION 'deposit_invoice_mismatch'; END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS marketplace_binder_invoice_deposit_link ON public.marketplace_binder_invoices;
CREATE TRIGGER marketplace_binder_invoice_deposit_link
  BEFORE INSERT ON public.marketplace_binder_invoices
  FOR EACH ROW EXECUTE FUNCTION public.marketplace_binder_invoice_deposit_link();

-- Avoir sur facture d'acompte : seulement total, et seulement tant qu'aucune facture de solde ne la déduit
-- (sinon le solde deviendrait faux). Pour corriger ensuite : avoir sur la facture de solde d'abord.
CREATE OR REPLACE FUNCTION public.marketplace_binder_deposit_credit_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE v public.marketplace_binder_invoices%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.marketplace_binder_invoices WHERE id = NEW.invoice_id;
  IF NOT FOUND OR v.invoice_kind <> 'deposit' THEN RETURN NEW; END IF;
  IF EXISTS (
    SELECT 1 FROM public.marketplace_binder_invoices f
    WHERE f.deposit_invoice_id = v.id
      AND coalesce((SELECT sum(c.total_ttc_cents) FROM public.marketplace_binder_credit_notes c WHERE c.invoice_id = f.id), 0)
          < greatest(f.total_ttc_cents, 1)
  ) THEN RAISE EXCEPTION 'deposit_invoice_deducted'; END IF;
  IF NEW.total_ttc_cents + coalesce((SELECT sum(total_ttc_cents) FROM public.marketplace_binder_credit_notes WHERE invoice_id = v.id), 0)
     <> v.total_ttc_cents THEN RAISE EXCEPTION 'deposit_credit_must_be_full'; END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS marketplace_binder_deposit_credit_guard ON public.marketplace_binder_credit_notes;
CREATE TRIGGER marketplace_binder_deposit_credit_guard
  BEFORE INSERT ON public.marketplace_binder_credit_notes
  FOR EACH ROW EXECUTE FUNCTION public.marketplace_binder_deposit_credit_guard();

-- Un brouillon de facture d'acompte créé par erreur bloquerait la facture de solde : l'atelier peut le
-- supprimer tant qu'il n'est pas émis. Le rôle service n'a pas DELETE sur ces tables : fonction dédiée.
CREATE OR REPLACE FUNCTION public.marketplace_binder_discard_deposit_invoice_draft(p_binder_id UUID, p_invoice_id UUID)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.marketplace_binder_invoices
  WHERE id = p_invoice_id AND binder_id = p_binder_id AND invoice_kind = 'deposit' AND status = 'draft' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM public.marketplace_binder_invoice_items WHERE invoice_id = p_invoice_id AND binder_id = p_binder_id;
  DELETE FROM public.marketplace_binder_invoices WHERE id = p_invoice_id AND binder_id = p_binder_id AND status = 'draft';
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.marketplace_binder_deposit_groups(public.marketplace_binder_quotes) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_create_deposit_invoice_draft(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_create_invoice_draft(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_issue_invoice(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_discard_deposit_invoice_draft(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_invoice_agreed_amount() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_invoice_deposit_link() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketplace_binder_deposit_credit_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_binder_deposit_groups(public.marketplace_binder_quotes) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketplace_binder_create_deposit_invoice_draft(UUID, UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketplace_binder_create_invoice_draft(UUID, UUID, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketplace_binder_issue_invoice(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.marketplace_binder_discard_deposit_invoice_draft(UUID, UUID) TO service_role;
