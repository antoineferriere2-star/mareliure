-- Suivi des règlements ouvert à toutes les factures émises pour les clients de l'atelier (17/12/2026).
--
-- Avant : l'atelier ne pouvait déclarer un règlement que sur une facture issue d'un devis accepté
-- avec un accord client référencé ET sans acompte (agreement_version = 'own-external-v1'). Les
-- factures d'acompte et de solde (#255), les devis avec acompte, les devis acceptés sans accord
-- référencé et les devis à contact libre restaient « à encaisser » pour toujours.
--
-- Depuis le pivot du 22/11/2026, l'atelier est le seul vendeur de ses travaux : aucune commission,
-- aucun paiement en ligne. Ce que l'atelier déclare n'engage que sa propre facture. La règle devient :
--   * ouvert : facture émise ou avoir partiel (issued, credited) dont le circuit est « client propre »,
--     ou dont le devis vient d'un contact libre (review_required + source unverified_contact) ;
--   * fermé, inchangé : projets vendus par Oppe (legacy_resale, network_sale, concierge), origine
--     de dossier à vérifier, factures antérieures aux circuits (payment_snapshot NULL), brouillons.
-- Un acompte se règle sur la facture d'acompte, le solde sur la facture de solde ; un devis ancien
-- avec acompte et une seule facture se règle en plusieurs déclarations (statut « partial »).
--
-- Aucune donnée modifiée. Rejouable (CREATE OR REPLACE). Retour : réappliquer les définitions de
-- 20261001150000 (état) et 20261023100000 (enregistrement), puis DROP FUNCTION du nouvel helper.

CREATE OR REPLACE FUNCTION public.marketplace_external_settlement_open(p_snapshot jsonb, p_status text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_status IN ('issued', 'credited') AND coalesce(
    p_snapshot->>'agreement_version' = 'own-external-v1'
    OR p_snapshot->>'circuit' = 'own_client'
    OR (p_snapshot->>'circuit' = 'review_required' AND p_snapshot->'provenance'->>'source' = 'unverified_contact'),
    false)
$$;
REVOKE ALL ON FUNCTION public.marketplace_external_settlement_open(jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketplace_external_settlement_open(jsonb, text) TO service_role;

CREATE OR REPLACE FUNCTION public.marketplace_external_settlement_state(p_invoice uuid, p_binder uuid, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = public AS $$
DECLARE i marketplace_binder_invoices%ROWTYPE; events jsonb; net bigint; disputed boolean; v_eligible boolean;
BEGIN
  PERFORM marketplace_external_member(p_binder, p_actor);
  SELECT * INTO i FROM marketplace_binder_invoices WHERE id = p_invoice AND binder_id = p_binder;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_found'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.created_at, e.id), '[]'::jsonb),
    coalesce(sum(CASE WHEN kind = 'receipt' THEN amount_cents WHEN kind = 'refund' THEN -amount_cents ELSE 0 END), 0)
    INTO events, net FROM marketplace_external_settlements e WHERE invoice_id = p_invoice;
  SELECT kind = 'dispute_open' INTO disputed FROM marketplace_external_settlements
    WHERE invoice_id = p_invoice AND kind IN ('dispute_open', 'dispute_close') ORDER BY created_at DESC, id DESC LIMIT 1;
  v_eligible := marketplace_external_settlement_open(i.payment_snapshot, i.status);
  RETURN jsonb_build_object('eligible', v_eligible,
    'currency', i.currency, 'totalCents', i.total_ttc_cents, 'netCents', net, 'disputed', coalesce(disputed, false), 'events', events,
    'reason', CASE WHEN v_eligible THEN NULL
      WHEN i.status = 'draft' THEN 'not_issued'
      WHEN i.payment_snapshot IS NULL THEN 'historical_before_circuits'
      WHEN i.payment_snapshot->>'circuit' IN ('legacy_resale', 'network_sale', 'concierge') THEN 'network'
      WHEN i.status NOT IN ('issued', 'credited') THEN 'not_issued'
      ELSE 'review_required' END);
END $$;

CREATE OR REPLACE FUNCTION public.marketplace_record_external_settlement(
  p_id uuid, p_invoice uuid, p_binder uuid, p_actor uuid, p_kind text, p_amount integer,
  p_method text, p_reference text, p_note text
) RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE i marketplace_binder_invoices%ROWTYPE; e marketplace_external_settlements%ROWTYPE; net bigint; disputed boolean;
  v_reference text := NULLIF(btrim(p_reference), ''); v_note text := NULLIF(btrim(p_note), '');
BEGIN
  PERFORM marketplace_external_member(p_binder, p_actor);
  SELECT * INTO i FROM marketplace_binder_invoices WHERE id = p_invoice AND binder_id = p_binder FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invoice_not_found'; END IF;
  IF p_method IS NULL OR p_method NOT IN ('virement', 'cheque', 'especes', 'carte', 'autre') THEN
    RAISE EXCEPTION 'payment_method_invalid';
  END IF;
  SELECT * INTO e FROM marketplace_external_settlements WHERE id = p_id;
  IF FOUND THEN
    IF e.invoice_id IS DISTINCT FROM p_invoice OR e.kind IS DISTINCT FROM p_kind OR e.amount_cents IS DISTINCT FROM p_amount
      OR e.payment_method IS DISTINCT FROM p_method OR e.payment_reference IS DISTINCT FROM v_reference
      OR e.evidence IS DISTINCT FROM v_note OR e.actor_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'idempotency_conflict'; END IF;
    RETURN;
  END IF;
  IF NOT marketplace_external_settlement_open(i.payment_snapshot, i.status) THEN
    RAISE EXCEPTION 'external_settlement_locked';
  END IF;
  SELECT coalesce(sum(CASE WHEN kind = 'receipt' THEN amount_cents WHEN kind = 'refund' THEN -amount_cents ELSE 0 END), 0)
    INTO net FROM marketplace_external_settlements WHERE invoice_id = p_invoice;
  SELECT kind = 'dispute_open' INTO disputed FROM marketplace_external_settlements
    WHERE invoice_id = p_invoice AND kind IN ('dispute_open', 'dispute_close') ORDER BY created_at DESC, id DESC LIMIT 1;
  IF p_kind = 'receipt' AND (i.status <> 'issued' OR coalesce(disputed, false) OR p_amount > i.total_ttc_cents - net
    OR EXISTS (SELECT 1 FROM marketplace_binder_credit_notes WHERE invoice_id = p_invoice)) THEN RAISE EXCEPTION 'receipt_not_due'; END IF;
  IF p_kind = 'refund' AND p_amount > net THEN RAISE EXCEPTION 'refund_exceeds_receipts'; END IF;
  IF (p_kind = 'dispute_open' AND coalesce(disputed, false)) OR (p_kind = 'dispute_close' AND NOT coalesce(disputed, false)) THEN
    RAISE EXCEPTION 'dispute_transition_invalid';
  END IF;
  INSERT INTO marketplace_external_settlements (id, invoice_id, actor_id, kind, amount_cents, currency, evidence, created_at, payment_method, payment_reference)
  VALUES (p_id, p_invoice, p_actor, p_kind, p_amount, i.currency, v_note, clock_timestamp(), p_method, v_reference);
  IF p_kind IN ('receipt', 'refund') THEN
    net := net + CASE WHEN p_kind = 'receipt' THEN p_amount ELSE -p_amount END;
    UPDATE marketplace_binder_invoices SET amount_paid_cents = net,
      payment_status = CASE WHEN net = 0 THEN 'unpaid' WHEN net = total_ttc_cents THEN 'paid' ELSE 'partial' END,
      paid_at = CASE WHEN net = total_ttc_cents THEN now() ELSE NULL END WHERE id = p_invoice;
  END IF;
END $$;
