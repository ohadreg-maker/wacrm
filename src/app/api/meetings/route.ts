import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { isUuid } from '@/lib/api/v1/pagination'
import { parseMeetingInput } from '@/lib/meetings/validate'
import { JERUSALEM_TZ } from '@/lib/time/jerusalem'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

const MEETING_COLUMNS =
  'id, account_id, contact_id, conversation_id, title, starts_at, ends_at, timezone, meeting_type, location, zoom_url, notes, reminder_status, reminded_at, created_at, updated_at'

/**
 * GET /api/meetings?contact_id=
 * Upcoming and recent meetings for a contact, Israel time.
 */
export async function GET(request: Request) {
  try {
    const { supabase } = await getCurrentAccount()
    const contactId = new URL(request.url).searchParams.get('contact_id') ?? ''
    if (!isUuid(contactId)) {
      return NextResponse.json({ error: t('meetings.contactRequired') }, { status: 400 })
    }
    const { data, error } = await supabase
      .from('client_meetings')
      .select(MEETING_COLUMNS)
      .eq('contact_id', contactId)
      .order('starts_at', { ascending: true })
    if (error) {
      console.error('[meetings] list failed:', error.message)
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 500 })
    }
    return NextResponse.json({ meetings: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** POST /api/meetings  (agent+) */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`meetings:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: t('meetings.invalid') }, { status: 400 })
    const parsed = parseMeetingInput(body)
    if (!parsed.ok) {
      const key = parsed.error === 'contact_required' ? 'meetings.contactRequired' : 'meetings.invalid'
      return NextResponse.json({ error: t(key) }, { status: 400 })
    }

    const { data: contact } = await supabase
      .from('contacts')
      .select('id')
      .eq('id', parsed.value.contact_id)
      .maybeSingle()
    if (!contact) {
      return NextResponse.json({ error: t('meetings.contactRequired') }, { status: 404 })
    }

    const { data, error } = await supabase
      .from('client_meetings')
      .insert({
        account_id: accountId,
        contact_id: parsed.value.contact_id,
        conversation_id: parsed.value.conversation_id,
        created_by: userId,
        title: parsed.value.title,
        starts_at: parsed.value.starts_at,
        ends_at: parsed.value.ends_at,
        timezone: JERUSALEM_TZ,
        meeting_type: parsed.value.meeting_type,
        location: parsed.value.location,
        zoom_url: parsed.value.zoom_url,
        notes: parsed.value.notes,
      })
      .select(MEETING_COLUMNS)
      .single()
    if (error || !data) {
      console.error('[meetings] insert failed:', error?.message)
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 500 })
    }
    return NextResponse.json({ meeting: data }, { status: 201 })
  } catch (err) {
    return toErrorResponse(err)
  }
}
