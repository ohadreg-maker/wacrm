import type { SupabaseClient } from '@supabase/supabase-js'

const MAX_QUERY = 80

/**
 * Strip LIKE wildcards and characters that would change the filter,
 * then wrap the remainder as a contains-pattern. Null when there is
 * nothing safe to search for.
 */
export function messageSearchPattern(raw: string): string | null {
  const compact = raw
    .trim()
    .slice(0, MAX_QUERY)
    .replace(/[%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (compact.length < 2) return null
  return `%${compact}%`
}

/**
 * Conversation ids whose message text or audio transcript contains the
 * query. Used by the inbox search box so a voice note is findable even
 * when it is not the thread's latest preview.
 */
export async function searchConversationIdsByText(
  db: SupabaseClient,
  raw: string,
): Promise<string[]> {
  const pattern = messageSearchPattern(raw)
  if (!pattern) return []
  const [transcripts, bodies] = await Promise.all([
    db.from('messages').select('conversation_id').ilike('transcript', pattern).limit(50),
    db.from('messages').select('conversation_id').ilike('content_text', pattern).limit(50),
  ])
  if (transcripts.error) {
    console.error('[inbox search] transcript query failed:', transcripts.error.message)
  }
  if (bodies.error) {
    console.error('[inbox search] message query failed:', bodies.error.message)
  }
  const ids = new Set<string>()
  for (const row of transcripts.data ?? []) {
    if (row.conversation_id) ids.add(row.conversation_id as string)
  }
  for (const row of bodies.data ?? []) {
    if (row.conversation_id) ids.add(row.conversation_id as string)
  }
  return [...ids]
}
