import type { SupabaseClient } from "@supabase/supabase-js";
import {
  normalizePhone,
  parseInternationalPhone,
  phonesMatch,
  toE164,
  phoneVariants,
} from "@/lib/whatsapp/phone-utils";

/**
 * Contact de-duplication helpers, shared by the WhatsApp webhook, the
 * manual contact form, and CSV import so all paths agree on what
 * "same number" means (issue #212).
 *
 * The canonical key is `normalizePhone` (digits-only) — the same form
 * the DB stores in the generated `contacts.phone_normalized` column
 * and enforces unique per account. `phonesMatch` adds trunk-prefix
 * tolerance for the softer "possible duplicate" surfaces.
 */

/** Canonical de-dup key for a phone string (digits only). */
export function normalizeKey(phone: string): string {
  return normalizePhone(phone);
}

/** Minimal shape we need back from a contacts lookup. */
export interface ExistingContact {
  id: string;
  phone: string;
  name?: string | null;
  [key: string]: unknown;
}

/**
 * Find an existing contact in `accountId` whose phone matches `phone`,
 * or null.
 */
export async function findExistingContact(
  db: SupabaseClient,
  accountId: string,
  phone: string,
): Promise<ExistingContact | null> {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;

  // Also search the E.164 digits. An Israeli local input ("0546598888")
  // and a stored "+972546598888" share those digits but not the raw
  // national string, so the lookup has to ask for both.
  const canonical = parseInternationalPhone(phone);
  const keys = new Set(phoneVariants(normalized));
  if (canonical) {
    for (const variant of phoneVariants(canonical)) keys.add(variant);
  }

  const { data, error } = await db
    .from("contacts")
    .select("*")
    .eq("account_id", accountId)
    .in("phone_normalized", [...keys]);

  if (error || !data) return null;

  return pickBestPhoneMatch(data as ExistingContact[], phone);
}

export function pickBestPhoneMatch<T extends { phone: string }>(
  candidates: T[],
  phone: string,
): T | null {
  const key = normalizeKey(phone);
  return (
    candidates.find((c) => normalizeKey(c.phone) === key) ??
    candidates.find((c) => phonesMatch(c.phone, phone)) ??
    null
  );
}

/**
 * True when an existing contact is an *exact* normalized match for
 * `phone` (vs only a fuzzy trunk-variant match). The form hard-blocks
 * exact matches but only warns on fuzzy ones.
 */
export function isExactMatch(existing: ExistingContact, phone: string): boolean {
  const left = parseInternationalPhone(existing.phone) ?? normalizeKey(existing.phone);
  const right = parseInternationalPhone(phone) ?? normalizeKey(phone);
  return left !== "" && left === right;
}

/**
 * True for a Postgres unique-constraint violation (SQLSTATE 23505).
 * Used as the backstop when the DB unique index rejects a racing or
 * format-equal insert that slipped past the in-app check.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return (error as { code?: string }).code === "23505";
}

/**
 * De-duplicate parsed CSV rows by normalized phone, keeping the first
 * occurrence of each. Rows whose phone is not a usable international
 * number are dropped too, but counted separately as `invalid` rather
 * than folded into `duplicates` — they never duplicated anything, and
 * the import result should say so instead of telling the user a
 * contact with a real, unique number was skipped as a dupe.
 *
 * "Usable" means `parseInternationalPhone` accepts it: a leading `+`
 * and country code, or an Israeli national number (054-6598888,
 * 03-1234567). Other national formats ("4155551212") are the bulk
 * version of issue #586 — every row would be stored and later
 * delivered to the wrong country — so those rows are reported as
 * invalid here, before anything is written.
 *
 * Accepted rows are rewritten to E.164 (`+972546598888`) so the value
 * persisted by CSV import matches what the contact form and API store.
 */
export function dedupeByPhone<T extends { phone: string }>(
  rows: T[],
): { unique: T[]; duplicates: number; invalid: number } {
  const seen = new Set<string>();
  const unique: T[] = [];
  let duplicates = 0;
  let invalid = 0;

  for (const row of rows) {
    const key = parseInternationalPhone(row.phone);
    const e164 = toE164(row.phone);
    if (!key || !e164) {
      invalid++;
      continue;
    }
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    unique.push({ ...row, phone: e164 });
  }

  return { unique, duplicates, invalid };
}
