import { NextResponse } from 'next/server'
import { authorizeCron } from '@/lib/cron-auth'
import { supabaseAdmin } from '@/lib/ai/admin-client'

const REMIND_BEFORE_MS = 2 * 60 * 60 * 1000
const GRACE_MS = 15 * 60 * 1000

/**
 * GET /api/meetings/reminders
 *
 * Cron hook with the same auth as /api/automations/cron and
 * /api/flows/cron (`x-cron-secret` or `Authorization: Bearer`).
 *
 * Marks pending meetings that start within the next two hours as
 * `sent`, and pending meetings that already started more than 15
 * minutes ago as `skipped`. It does not send WhatsApp; a scheduler
 * can read the JSON and notify from there.
 */
export async function GET(request: Request) {
  const auth = authorizeCron(request)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  const now = Date.now()
  const windowEnd = new Date(now + REMIND_BEFORE_MS).toISOString()
  const grace = new Date(now - GRACE_MS).toISOString()
  const admin = supabaseAdmin()

  const { data: due, error: dueError } = await admin
    .from('client_meetings')
    .select('id')
    .eq('reminder_status', 'pending')
    .gte('starts_at', grace)
    .lte('starts_at', windowEnd)
  if (dueError) {
    console.error('[meetings/reminders] due scan failed:', dueError.message)
    return NextResponse.json({ error: dueError.message }, { status: 500 })
  }

  const dueIds = (due ?? []).map((row) => row.id as string)
  let reminded = 0
  if (dueIds.length > 0) {
    const { data: updated, error } = await admin
      .from('client_meetings')
      .update({ reminder_status: 'sent', reminded_at: new Date(now).toISOString() })
      .in('id', dueIds)
      .eq('reminder_status', 'pending')
      .select('id')
    if (error) {
      console.error('[meetings/reminders] update failed:', error.message)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    reminded = updated?.length ?? 0
  }

  const { data: missed, error: missedError } = await admin
    .from('client_meetings')
    .update({ reminder_status: 'skipped' })
    .eq('reminder_status', 'pending')
    .lt('starts_at', grace)
    .select('id')
  if (missedError) {
    console.error('[meetings/reminders] skip scan failed:', missedError.message)
    return NextResponse.json({ error: missedError.message, reminded }, { status: 500 })
  }

  return NextResponse.json({ reminded, skipped: missed?.length ?? 0 })
}
