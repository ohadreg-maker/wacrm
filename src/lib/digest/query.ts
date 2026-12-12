import type { SupabaseClient } from '@supabase/supabase-js'

export const STALLED_DEAL_MS = 7 * 24 * 60 * 60 * 1000
const LEAD_WINDOW_MS = 24 * 60 * 60 * 1000
const MEETING_WINDOW_MS = 48 * 60 * 60 * 1000
const LIST_LIMIT = 20

export interface DigestLead {
  id: string
  name: string | null
  phone: string | null
  createdAt: string
}

export interface DigestWaiting {
  conversationId: string
  contactName: string | null
  phone: string | null
  preview: string | null
  waitingSince: string
}

export interface DigestDeal {
  id: string
  title: string
  stageName: string | null
  updatedAt: string
}

export interface DigestMeeting {
  id: string
  title: string
  startsAt: string
  meetingType: string
  contactName: string | null
}

export interface DigestReport {
  generatedAt: string
  newLeads: DigestLead[]
  awaitingReply: DigestWaiting[]
  stalledDeals: DigestDeal[]
  upcomingMeetings: DigestMeeting[]
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export function stalledCutoff(now: Date): string {
  return new Date(now.getTime() - STALLED_DEAL_MS).toISOString()
}

/**
 * Daily digest for the signed-in account. The caller passes an
 * RLS-scoped client, so every row is already limited to that account.
 */
export async function loadDigest(db: SupabaseClient, now = new Date()): Promise<DigestReport> {
  const leadSince = new Date(now.getTime() - LEAD_WINDOW_MS).toISOString()
  const meetingUntil = new Date(now.getTime() + MEETING_WINDOW_MS).toISOString()
  const stalledBefore = stalledCutoff(now)

  const [leadsRes, waitingRes, dealsRes, meetingsRes] = await Promise.all([
    db
      .from('contacts')
      .select('id, name, phone, created_at')
      .gte('created_at', leadSince)
      .order('created_at', { ascending: false })
      .limit(LIST_LIMIT),
    db
      .from('conversations')
      .select('id, last_message_text, last_inbound_at, last_reply_at, status, contact:contacts(name, phone)')
      .neq('status', 'closed')
      .not('last_inbound_at', 'is', null)
      .order('last_inbound_at', { ascending: true })
      .limit(100),
    db
      .from('deals')
      .select('id, title, updated_at, status, stage:pipeline_stages(name)')
      .eq('status', 'open')
      .lt('updated_at', stalledBefore)
      .order('updated_at', { ascending: true })
      .limit(LIST_LIMIT),
    db
      .from('client_meetings')
      .select('id, title, starts_at, meeting_type, contact:contacts(name)')
      .gte('starts_at', now.toISOString())
      .lte('starts_at', meetingUntil)
      .order('starts_at', { ascending: true })
      .limit(LIST_LIMIT),
  ])

  for (const result of [leadsRes, waitingRes, dealsRes, meetingsRes]) {
    if (result.error) throw new Error(result.error.message)
  }

  const awaitingReply: DigestWaiting[] = []
  for (const row of (waitingRes.data ?? []) as Array<{
    id: string
    last_message_text: string | null
    last_inbound_at: string
    last_reply_at: string | null
    contact: { name: string | null; phone: string | null } | { name: string | null; phone: string | null }[] | null
  }>) {
    if (row.last_reply_at && row.last_reply_at >= row.last_inbound_at) continue
    const contact = one(row.contact)
    awaitingReply.push({
      conversationId: row.id,
      contactName: contact?.name ?? null,
      phone: contact?.phone ?? null,
      preview: row.last_message_text,
      waitingSince: row.last_inbound_at,
    })
    if (awaitingReply.length >= LIST_LIMIT) break
  }

  return {
    generatedAt: now.toISOString(),
    newLeads: ((leadsRes.data ?? []) as Array<{
      id: string
      name: string | null
      phone: string | null
      created_at: string
    }>).map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      createdAt: row.created_at,
    })),
    awaitingReply,
    stalledDeals: ((dealsRes.data ?? []) as Array<{
      id: string
      title: string
      updated_at: string
      stage: { name: string } | { name: string }[] | null
    }>).map((row) => ({
      id: row.id,
      title: row.title,
      stageName: one(row.stage)?.name ?? null,
      updatedAt: row.updated_at,
    })),
    upcomingMeetings: ((meetingsRes.data ?? []) as Array<{
      id: string
      title: string
      starts_at: string
      meeting_type: string
      contact: { name: string | null } | { name: string | null }[] | null
    }>).map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: row.starts_at,
      meetingType: row.meeting_type,
      contactName: one(row.contact)?.name ?? null,
    })),
  }
}
