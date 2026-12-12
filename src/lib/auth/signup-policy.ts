/**
 * Invite-only signup.
 *
 * The first account on a fresh instance may be created without an
 * invite (bootstrap). After that, a signup is allowed only when the
 * caller presents a still-valid invitation token. Login and invite
 * redemption of an existing user never go through this check.
 */

export type SignupDecision =
  | { allowed: true; mode: "bootstrap" | "invite" }
  | { allowed: false; reason: "invite_required" | "invite_invalid" };

export function decideSignup(input: {
  accountCount: number;
  /** True when the request included an invite token, even if it is bad. */
  inviteProvided: boolean;
  inviteValid: boolean;
}): SignupDecision {
  if (input.accountCount <= 0) return { allowed: true, mode: "bootstrap" };
  if (input.inviteValid) return { allowed: true, mode: "invite" };
  if (input.inviteProvided) return { allowed: false, reason: "invite_invalid" };
  return { allowed: false, reason: "invite_required" };
}
