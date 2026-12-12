import type { SupabaseClient } from '@supabase/supabase-js'
import type { ChatMessage } from './types'
import { aiContextMessageLimit } from './defaults'

interface DbMessage {
  sender_type: 'customer' | 'agent' | 'bot'
  content_type?: string | null
  content_text: string | null
  transcript?: string | null
}

/** Text the model should see for one stored message, or null to skip it. */
export function contextTextForMessage(message: DbMessage): string | null {
  if (message.content_type === 'audio') {
    const transcript = message.transcript?.trim()
    if (!transcript) return null
    const caption = message.content_text?.trim()
    const body = caption ? `${transcript}\n${caption}` : transcript
    return `[voice] ${body}`
  }
  const text = message.content_text?.trim()
  return text || null
}

/**
 * Fetch the last N text messages of a conversation, plus audio messages
 * that already have a transcript, and map them to the provider-neutral
 * chat shape. Customer messages become `user`; agent and bot messages
 * become `assistant`. Other media, templates, and interactive rows are
 * excluded — they carry no text to model. Voice notes are prefixed with
 * `[voice]` so drafts and summaries can tell them from typed text.
 *
 * Ordered oldest-first (chronological) so the transcript reads
 * naturally and the most recent customer message lands last.
 */
export async function buildConversationContext(
  db: SupabaseClient,
  conversationId: string,
  limit: number = aiContextMessageLimit(),
): Promise<ChatMessage[]> {
  const { data, error } = await db
    .from('messages')
    .select('sender_type, content_type, content_text, transcript')
    .eq('conversation_id', conversationId)
    .or('content_type.eq.text,and(content_type.eq.audio,transcript.not.is.null)')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const rows = ((data ?? []) as DbMessage[]).reverse()
  return rows.flatMap((m) => {
    const content = contextTextForMessage(m)
    if (!content) return []
    return [
      {
        role: m.sender_type === 'customer' ? 'user' as const : 'assistant' as const,
        content,
      },
    ]
  })
}
