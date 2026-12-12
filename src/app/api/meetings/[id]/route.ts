import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { isUuid } from '@/lib/api/v1/pagination'
import { parseMeetingInput } from '@/lib/meetings/validate'
import { JERUSALEM_TZ } from '@/lib/time/jerusalem'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

const MEETING_COLUMNS =
  'id, account_id, contact_id, conversation_id, title, starts_at, ends_at, timezone, meeting_type, location, zoom_url, notes, reminder_status, reminded_at, created_at, updated_at'

/** PATCH /api/meetings/:id  (agent+) */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase, userId } = await requireRole('agent')
    const limit = checkRateLimit(`meetings:${userId}`, RATE_LIMITS.send)
    if (!limit.success) return rateLimitResponse(limit)

    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ error: t('meetings.notFound') }, { status: 404 })
    }
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return NextResponse.json({ error: t('meetings.invalid') }, { status: 400 })

    const { data: existing, error: lookupError } = await supabase
      .from('client_meetings')
      .select('id, contact_id, conversation_id')
      .eq('id', id)
      .maybeSingle()
    if (lookupError) {
      console.error('[meetings] lookup failed:', lookupError.message)
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 500 })
    }
    if (!existing) {
      return NextResponse.json({ error: t('meetings.notFound') }, { status: 404 })
    }

    const parsed = parseMeetingInput({
      ...body,
      contact_id: existing.contact_id,
      conversation_id: body.conversation_id ?? existing.conversation_id,
    })
    if (!parsed.ok) {
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 400 })
    }

    const { data, error } = await supabase
      .from('client_meetings')
      .update({
        title: parsed.value.title,
        starts_at: parsed.value.starts_at,
        ends_at: parsed.value.ends_at,
        timezone: JERUSALEM_TZ,
        meeting_type: parsed.value.meeting_type,
        location: parsed.value.location,
        zoom_url: parsed.value.zoom_url,
        notes: parsed.value.notes,
        conversation_id: parsed.value.conversation_id,
      })
      .eq('id', id)
      .select(MEETING_COLUMNS)
      .single()
    if (error || !data) {
      console.error('[meetings] update failed:', error?.message)
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 500 })
    }
    return NextResponse.json({ meeting: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}
