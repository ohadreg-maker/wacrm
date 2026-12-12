import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { loadDigest } from '@/lib/digest/query'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/**
 * GET /api/digest
 *
 * New leads from the last 24 hours, conversations awaiting a reply,
 * open deals with no update for 7 days, and meetings in the next 48
 * hours. Scoped by the caller's account RLS.
 */
export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const report = await loadDigest(supabase)
    return NextResponse.json(report)
  } catch (err) {
    if (err instanceof Error && !('status' in err)) {
      console.error('[digest]', err.message)
      return NextResponse.json({ error: t('digest.failed') }, { status: 500 })
    }
    return toErrorResponse(err)
  }
}
