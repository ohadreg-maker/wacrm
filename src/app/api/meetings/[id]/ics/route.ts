import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { isUuid } from '@/lib/api/v1/pagination'
import { buildMeetingIcs, type MeetingType } from '@/lib/meetings/ics'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/** GET /api/meetings/:id/ics — Outlook / Microsoft 365 calendar file. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await getCurrentAccount()
    const { id } = await params
    if (!isUuid(id)) {
      return NextResponse.json({ error: t('meetings.notFound') }, { status: 404 })
    }

    const { data, error } = await supabase
      .from('client_meetings')
      .select('id, title, starts_at, ends_at, meeting_type, location, zoom_url, notes, contact:contacts(name)')
      .eq('id', id)
      .maybeSingle()
    if (error) {
      console.error('[meetings] ics lookup failed:', error.message)
      return NextResponse.json({ error: t('meetings.invalid') }, { status: 500 })
    }
    if (!data) {
      return NextResponse.json({ error: t('meetings.notFound') }, { status: 404 })
    }

    const contact = Array.isArray(data.contact) ? data.contact[0] : data.contact
    const startsAt = new Date(data.starts_at)
    const endsAt = data.ends_at
      ? new Date(data.ends_at)
      : new Date(startsAt.getTime() + 60 * 60 * 1000)
    const ics = buildMeetingIcs({
      id: data.id,
      title: data.title,
      startsAt,
      endsAt,
      meetingType: data.meeting_type as MeetingType,
      location: data.location,
      zoomUrl: data.zoom_url,
      notes: data.notes,
      contactName: contact?.name ?? null,
    })

    return new NextResponse(ics, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="meeting-${data.id}.ics"`,
        'Cache-Control': 'private, no-store',
      },
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
