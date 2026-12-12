import { isUuid } from '@/lib/api/v1/pagination'
import { jerusalemWallToUtc } from '@/lib/time/jerusalem'
import type { MeetingType } from './ics'

const TYPES = new Set<MeetingType>(['home_visit', 'zoom', 'office'])
const TITLE_MAX = 200
const TEXT_MAX = 2000

export interface MeetingInput {
  contact_id: string
  conversation_id: string | null
  title: string
  starts_at: string
  ends_at: string
  meeting_type: MeetingType
  location: string | null
  zoom_url: string | null
  notes: string | null
}

export type MeetingInputResult =
  | { ok: true; value: MeetingInput }
  | { ok: false; error: string }

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

function httpsUrl(value: unknown): string | null {
  const raw = text(value, 500)
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.toString()
  } catch {
    return null
  }
}

function instant(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const wall = jerusalemWallToUtc(value.trim())
  if (wall) return wall
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

export function parseMeetingInput(
  body: Record<string, unknown>,
  opts: { partial?: boolean } = {},
): MeetingInputResult {
  const contactId = typeof body.contact_id === 'string' ? body.contact_id.trim() : ''
  if (!opts.partial && !isUuid(contactId)) {
    return { ok: false, error: 'contact_required' }
  }
  if (contactId && !isUuid(contactId)) return { ok: false, error: 'invalid' }

  const conversationId =
    typeof body.conversation_id === 'string' && body.conversation_id.trim()
      ? body.conversation_id.trim()
      : null
  if (conversationId && !isUuid(conversationId)) return { ok: false, error: 'invalid' }

  const title = text(body.title, TITLE_MAX)
  if (!opts.partial && !title) return { ok: false, error: 'invalid' }

  const typeRaw = typeof body.meeting_type === 'string' ? body.meeting_type : ''
  if (!opts.partial && !TYPES.has(typeRaw as MeetingType)) {
    return { ok: false, error: 'invalid' }
  }
  if (typeRaw && !TYPES.has(typeRaw as MeetingType)) return { ok: false, error: 'invalid' }

  const starts = 'starts_at' in body || !opts.partial ? instant(body.starts_at) : null
  if (!opts.partial && !starts) return { ok: false, error: 'invalid' }
  if ('starts_at' in body && body.starts_at != null && !starts) {
    return { ok: false, error: 'invalid' }
  }

  const ends = body.ends_at == null || body.ends_at === '' ? null : instant(body.ends_at)
  if (body.ends_at != null && body.ends_at !== '' && !ends) return { ok: false, error: 'invalid' }
  const startDate = starts ?? new Date()
  const endDate = ends ?? new Date(startDate.getTime() + 60 * 60 * 1000)
  if (ends && starts && ends.getTime() < starts.getTime()) {
    return { ok: false, error: 'invalid' }
  }

  const zoom = body.zoom_url == null || body.zoom_url === '' ? null : httpsUrl(body.zoom_url)
  if (typeof body.zoom_url === 'string' && body.zoom_url.trim() && !zoom) {
    return { ok: false, error: 'invalid' }
  }

  return {
    ok: true,
    value: {
      contact_id: contactId,
      conversation_id: conversationId,
      title: title ?? '',
      starts_at: (starts ?? startDate).toISOString(),
      ends_at: endDate.toISOString(),
      meeting_type: (typeRaw || 'office') as MeetingType,
      location: text(body.location, TEXT_MAX),
      zoom_url: zoom,
      notes: text(body.notes, TEXT_MAX),
    },
  }
}
