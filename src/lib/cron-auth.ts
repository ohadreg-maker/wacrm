import { timingSafeEqual } from "node:crypto";

/**
 * Authorize a scheduled job hit.
 *
 * Two callers exist and both must keep working:
 *   - Existing pingers send `x-cron-secret` equal to `AUTOMATION_CRON_SECRET`.
 *   - Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` (and nothing
 *     else). The bearer token is accepted when it matches `CRON_SECRET` or,
 *     if that is unset, `AUTOMATION_CRON_SECRET`, so a deploy can use either
 *     env var without breaking the other.
 *
 * Comparison is constant-time. A length mismatch still runs a compare so
 * the early return is not the only timing signal for "wrong length".
 */
export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

function timingSafeEqualString(supplied: string, expected: string): boolean {
  const suppliedBuf = Buffer.from(supplied);
  const expectedBuf = Buffer.from(expected);
  if (suppliedBuf.length !== expectedBuf.length) {
    timingSafeEqual(suppliedBuf, suppliedBuf);
    return false;
  }
  return timingSafeEqual(suppliedBuf, expectedBuf);
}

function matchesAny(supplied: string, secrets: readonly string[]): boolean {
  if (!supplied) return false;
  let ok = false;
  for (const secret of secrets) {
    if (timingSafeEqualString(supplied, secret)) ok = true;
  }
  return ok;
}

function bearerToken(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header.trim());
  return match?.[1] ?? "";
}

export function authorizeCron(request: Request): CronAuthResult {
  const automationSecret = process.env.AUTOMATION_CRON_SECRET?.trim() ?? "";
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!automationSecret && !cronSecret) {
    return { ok: false, status: 503, error: "cron not configured" };
  }

  const headerSecret = request.headers.get("x-cron-secret") ?? "";
  if (automationSecret && timingSafeEqualString(headerSecret, automationSecret)) {
    return { ok: true };
  }

  const bearerSecrets = [cronSecret, automationSecret].filter(Boolean);
  if (matchesAny(bearerToken(request), bearerSecrets)) {
    return { ok: true };
  }

  return { ok: false, status: 401, error: "Unauthorized" };
}
