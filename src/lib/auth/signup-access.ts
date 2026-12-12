import { supabaseAdmin } from "@/lib/flows/admin-client";
import { hashInviteToken } from "@/lib/auth/invitations";
import { decideSignup, type SignupDecision } from "@/lib/auth/signup-policy";

/**
 * Decide whether a signup may proceed. Uses the service role because
 * `accounts` and `account_invitations` are not readable by anonymous
 * clients. The database trigger in migration 071 is the backstop for
 * a client that calls Supabase Auth directly.
 */
export async function evaluateSignupAccess(
  inviteToken: string | null | undefined,
): Promise<SignupDecision> {
  const admin = supabaseAdmin();
  const { count, error } = await admin
    .from("accounts")
    .select("id", { count: "exact", head: true });
  if (error) throw error;

  const token = inviteToken?.trim() ?? "";
  let inviteValid = false;
  if (token) {
    const { data, error: inviteError } = await admin
      .from("account_invitations")
      .select("id")
      .eq("token_hash", hashInviteToken(token))
      .is("accepted_at", null)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (inviteError) throw inviteError;
    inviteValid = Boolean(data);
  }

  return decideSignup({
    accountCount: count ?? 0,
    inviteProvided: token.length > 0,
    inviteValid,
  });
}
