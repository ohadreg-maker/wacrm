-- Default new accounts to Israeli shekels. Existing rows keep whatever
-- currency they already have. The column check already allows any
-- three-letter ISO code, including ILS.
ALTER TABLE public.accounts
  ALTER COLUMN default_currency SET DEFAULT 'ILS';
