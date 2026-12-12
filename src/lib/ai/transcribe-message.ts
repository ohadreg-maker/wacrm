import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { supabaseAdmin } from './admin-client'
import { loadAudioBytes } from './audio-bytes'
import { allowedPrivateHosts } from './providers/openai-compatible'
import { transcribeAudio } from './transcribe'
import { pickTranscriptionKey } from './transcription-key'

export type TranscriptOutcome =
  | { status: 'ready'; transcript: string }
  | { status: 'skipped'; reason: 'no_key' }
  | { status: 'failed'; reason: 'download_failed' | 'provider_failed' | 'empty' | 'too_large' | 'unsupported' }

const PREVIEW_LENGTH = 180

interface MessagePatch {
  transcript: string | null
  transcript_status: 'pending' | 'ready' | 'failed' | 'skipped'
  transcript_error: string | null
  transcribed_at: string | null
}

async function loadCredentials(db: SupabaseClient, accountId: string) {
  const { data, error } = await db
    .from('ai_configs')
    .select(
      'provider, api_key, base_url, transcription_api_key, transcription_model, transcription_base_url',
    )
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !data) return null

  let dedicated: string | null = null
  let chat: string | null = null
  if (data.transcription_api_key) {
    try {
      dedicated = decrypt(data.transcription_api_key)
    } catch {
      console.error(`[transcribe] dedicated key for account ${accountId} could not be decrypted`)
    }
  }
  if (data.api_key) {
    try {
      chat = decrypt(data.api_key)
    } catch {
      console.error(`[transcribe] chat key for account ${accountId} could not be decrypted`)
    }
  }
  return pickTranscriptionKey({
    provider: data.provider,
    chatApiKey: chat,
    chatBaseUrl: data.base_url,
    dedicatedKey: dedicated,
    transcriptionBaseUrl: data.transcription_base_url,
    model: data.transcription_model,
    allowHttpHosts: allowedPrivateHosts(),
  })
}

async function mark(db: SupabaseClient, messageId: string, patch: MessagePatch) {
  const { error } = await db.from('messages').update(patch).eq('id', messageId)
  if (error) console.error('[transcribe] failed to store transcript status:', error.message)
}

async function refreshPreview(
  db: SupabaseClient,
  conversationId: string,
  messageId: string,
  transcript: string,
) {
  const { data } = await db
    .from('messages')
    .select('id')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (data?.id !== messageId) return
  const preview = transcript.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH)
  if (!preview) return
  await db.from('conversations').update({ last_message_text: preview }).eq('id', conversationId)
}

/**
 * Transcribe one stored audio message and write the result back.
 * Never throws: webhook ingestion must keep going when no key is
 * configured or the provider fails.
 */
export async function transcribeStoredAudio(input: {
  accountId: string
  messageId: string
  conversationId: string
  mediaUrl: string
  mediaType: string | null
  accessToken?: string | null
}): Promise<TranscriptOutcome> {
  const db = supabaseAdmin()
  try {
    const credentials = await loadCredentials(db, input.accountId)
    if (!credentials) {
      await mark(db, input.messageId, {
        transcript: null,
        transcript_status: 'skipped',
        transcript_error: 'no_key',
        transcribed_at: null,
      })
      return { status: 'skipped', reason: 'no_key' }
    }

    await mark(db, input.messageId, {
      transcript: null,
      transcript_status: 'pending',
      transcript_error: null,
      transcribed_at: null,
    })

    const audio = await loadAudioBytes({
      db,
      accountId: input.accountId,
      mediaUrl: input.mediaUrl,
      mediaType: input.mediaType,
      accessToken: input.accessToken,
    })
    if (!audio.ok) {
      await mark(db, input.messageId, {
        transcript: null,
        transcript_status: 'failed',
        transcript_error: audio.code,
        transcribed_at: null,
      })
      return { status: 'failed', reason: audio.code }
    }

    const result = await transcribeAudio({
      apiKey: credentials.apiKey,
      model: credentials.model,
      fallbackModel: credentials.fallbackModel,
      url: credentials.url,
      bytes: audio.bytes,
      mimeType: audio.mime,
    })
    if (!result.ok) {
      await mark(db, input.messageId, {
        transcript: null,
        transcript_status: 'failed',
        transcript_error: result.code,
        transcribed_at: null,
      })
      return { status: 'failed', reason: result.code }
    }

    const transcript = result.text.slice(0, 8000)
    await mark(db, input.messageId, {
      transcript,
      transcript_status: 'ready',
      transcript_error: null,
      transcribed_at: new Date().toISOString(),
    })
    await refreshPreview(db, input.conversationId, input.messageId, transcript)
    return { status: 'ready', transcript }
  } catch (err) {
    console.error('[transcribe] unexpected failure:', err instanceof Error ? err.message : err)
    try {
      await mark(db, input.messageId, {
        transcript: null,
        transcript_status: 'failed',
        transcript_error: 'provider_failed',
        transcribed_at: null,
      })
    } catch {
      // The message row is already saved. A status write must not escape.
    }
    return { status: 'failed', reason: 'provider_failed' }
  }
}
