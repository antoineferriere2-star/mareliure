-- L'adresse à laquelle le lien de réponse a été envoyé. L'accusé de réception du client part
-- à cette adresse plutôt qu'à celle du devis, qui peut différer ou manquer. Rejouable ;
-- les liens existants gardent NULL (repli sur l'adresse du devis).
ALTER TABLE public.marketplace_binder_quote_links
  ADD COLUMN IF NOT EXISTS recipient_email TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_binder_quote_links_recipient_email_check'
  ) THEN
    ALTER TABLE public.marketplace_binder_quote_links
      ADD CONSTRAINT marketplace_binder_quote_links_recipient_email_check
      CHECK (recipient_email IS NULL OR char_length(recipient_email) BETWEEN 3 AND 320);
  END IF;
END $$;
