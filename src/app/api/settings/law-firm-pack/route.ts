import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { applyStarterPack } from '@/lib/law-firm/apply-starter-pack'

/**
 * POST /api/settings/law-firm-pack  (admin+)
 *
 * Idempotent seed of the Aharoni pipeline, contact fields, practice-area
 * tags, and Hebrew quick replies.
 */
export async function POST() {
  try {
    const { supabase, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`law-firm-pack:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return rateLimitResponse(limit)

    const result = await applyStarterPack(supabase, accountId, userId)
    return NextResponse.json({ created: result.created, skipped: result.skipped })
  } catch (err) {
    if (!(err instanceof Error) || !('status' in err)) {
      console.error('[law-firm-pack]', err instanceof Error ? err.message : err)
    }
    return toErrorResponse(err)
  }
}
