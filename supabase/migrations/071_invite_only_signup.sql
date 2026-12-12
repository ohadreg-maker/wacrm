-- Invite-only signup.
--
-- The first auth user (no accounts yet) may register freely so an
-- operator can bootstrap the instance. Every later public signup must
-- carry a still-valid invite token in raw_user_meta_data.invite_token.
-- Login and invite redemption of an existing user do not insert into
-- auth.users, so they are unaffected.
--
-- Direct SQL fixtures (supabase/ci) insert auth.users without an auth
-- provider. Those rows skip this check. GoTrue email signups set
-- raw_app_meta_data.provider and are enforced.
--
-- The token hash matches src/lib/auth/invitations.ts hashInviteToken
-- (SHA-256 hex of the UTF-8 plaintext).

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.enforce_invite_only_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_accounts INTEGER;
  v_token TEXT;
  v_hash TEXT;
  v_ok BOOLEAN;
BEGIN
  IF NEW.raw_app_meta_data IS NULL
     OR COALESCE(NEW.raw_app_meta_data->>'provider', '') = '' THEN
    RETURN NEW;
  END IF;

  SELECT count(*) INTO v_accounts FROM public.accounts;
  IF v_accounts = 0 THEN
    RETURN NEW;
  END IF;

  v_token := NULLIF(btrim(COALESCE(NEW.raw_user_meta_data->>'invite_token', '')), '');
  IF v_token IS NULL THEN
    RAISE EXCEPTION 'invite_required' USING ERRCODE = '42501';
  END IF;

  v_hash := encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');
  SELECT EXISTS (
    SELECT 1
    FROM public.account_invitations
    WHERE token_hash = v_hash
      AND accepted_at IS NULL
      AND expires_at > now()
  ) INTO v_ok;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'invite_invalid' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enforce_invite_only_signup() OWNER TO postgres;

DROP TRIGGER IF EXISTS enforce_invite_only_signup ON auth.users;
CREATE TRIGGER enforce_invite_only_signup
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.enforce_invite_only_signup();
