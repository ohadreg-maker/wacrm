import {
  TRANSCRIPTION_FALLBACK_MODEL,
  TRANSCRIPTION_LANGUAGE,
} from './transcription-key'
import { filenameForAudioMime } from './audio-bytes'

export interface TranscribeAudioArgs {
  apiKey: string
  model: string
  bytes: Uint8Array
  mimeType: string
  language?: string
  fetchImpl?: typeof fetch
}

export type TranscribeAudioResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: 'provider_failed' | 'empty' }

const TRANSCRIBE_URL = 'https://api.openai.com/v1/audio/transcriptions'
const TIMEOUT_MS = 45_000

function shouldFallback(status: number, body: string, model: string): boolean {
  if (model === TRANSCRIPTION_FALLBACK_MODEL) return false
  if (status === 404) return true
  if (status !== 400) return false
  const lower = body.toLowerCase()
  return (
    lower.includes('model') ||
    lower.includes('response_format') ||
    lower.includes('language')
  )
}

async function postTranscription(
  args: TranscribeAudioArgs,
  model: string,
  fetchImpl: typeof fetch,
): Promise<{ ok: true; text: string } | { ok: false; status: number; body: string }> {
  const form = new FormData()
  const copy = new Uint8Array(args.bytes.byteLength)
  copy.set(args.bytes)
  const blob = new Blob([copy], { type: args.mimeType || 'audio/ogg' })
  form.append('file', blob, filenameForAudioMime(args.mimeType))
  form.append('model', model)
  form.append('response_format', 'json')
  if (args.language) form.append('language', args.language)

  const response = await fetchImpl(TRANSCRIBE_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${args.apiKey}` },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = await response.text()
  if (!response.ok) return { ok: false, status: response.status, body }
  let text = ''
  try {
    const parsed = JSON.parse(body) as { text?: unknown }
    text = typeof parsed.text === 'string' ? parsed.text.trim() : ''
  } catch {
    text = body.trim()
  }
  return { ok: true, text }
}

/**
 * Transcribe one audio blob with the account's OpenAI key.
 * Tries the configured model (default gpt-4o-mini-transcribe) and, when
 * that model rejects the request, retries once with whisper-1.
 */
export async function transcribeAudio(
  args: TranscribeAudioArgs,
): Promise<TranscribeAudioResult> {
  const fetchImpl = args.fetchImpl ?? fetch
  const language = args.language ?? TRANSCRIPTION_LANGUAGE
  const withLanguage = { ...args, language }
  try {
    const first = await postTranscription(withLanguage, args.model, fetchImpl)
    if (first.ok) {
      return first.text
        ? { ok: true, text: first.text, model: args.model }
        : { ok: false, code: 'empty' }
    }
    if (!shouldFallback(first.status, first.body, args.model)) {
      return { ok: false, code: 'provider_failed' }
    }
    const second = await postTranscription(
      withLanguage,
      TRANSCRIPTION_FALLBACK_MODEL,
      fetchImpl,
    )
    if (!second.ok || !second.text) {
      return { ok: false, code: second.ok ? 'empty' : 'provider_failed' }
    }
    return { ok: true, text: second.text, model: TRANSCRIPTION_FALLBACK_MODEL }
  } catch (err) {
    console.error(
      '[transcribe] provider request failed:',
      err instanceof Error ? err.message : err,
    )
    return { ok: false, code: 'provider_failed' }
  }
}
