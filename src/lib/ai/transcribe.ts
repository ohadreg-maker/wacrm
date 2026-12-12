import { isBlockedDestinationError, pinnedFetch } from '@/lib/webhooks/pinned-fetch'
import { isDeliverableUrl } from '@/lib/webhooks/ssrf'
import { audioContentType, filenameForAudioMime } from './audio-bytes'
import { allowedPrivateHosts, openAiCompatibleRoot } from './providers/openai-compatible'
import {
  OPENAI_TRANSCRIPTION_URL,
  TRANSCRIPTION_FALLBACK_MODEL,
  resolveTranscriptionLanguage,
} from './transcription-key'

export interface TranscribeAudioArgs {
  apiKey: string
  model: string
  /**
   * Model to try once when the first model is rejected.
   * Omit to keep the OpenAI fallback (`whisper-1`).
   * Pass null to send the configured model only.
   */
  fallbackModel?: string | null
  /** Full `/audio/transcriptions` URL. Defaults to OpenAI. */
  url?: string
  bytes: Uint8Array
  mimeType: string
  /** ISO-639-1 code, `auto` to omit, or omit the field for Hebrew. */
  language?: string | null
  fetchImpl?: TranscriptionFetch
}

export type TranscribeAudioResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: 'provider_failed' | 'empty' }

const TIMEOUT_MS = 45_000

type TranscriptionFetch = (url: string, init: RequestInit) => Promise<Response>

function shouldFallback(
  status: number,
  body: string,
  model: string,
  fallbackModel: string | null,
): boolean {
  if (!fallbackModel || model === fallbackModel) return false
  if (status === 404) return true
  if (status !== 400) return false
  const lower = body.toLowerCase()
  return (
    lower.includes('model') ||
    lower.includes('response_format') ||
    lower.includes('language')
  )
}

async function productionFetch(url: string, init: RequestInit): Promise<Response> {
  const allowPrivateHosts = allowedPrivateHosts()
  let deliverable = false
  try {
    deliverable = await isDeliverableUrl(url, { allowPrivateHosts })
  } catch {
    deliverable = false
  }
  if (!deliverable) throw new Error('transcription endpoint is not a public URL')

  const headers =
    init.headers &&
    typeof init.headers === 'object' &&
    !Array.isArray(init.headers) &&
    !(init.headers instanceof Headers)
      ? (init.headers as Record<string, string>)
      : {}
  if (!(init.body instanceof FormData)) throw new Error('transcription body must be form data')

  try {
    return await pinnedFetch(
      url,
      {
        method: 'POST',
        redirect: 'manual',
        headers,
        body: init.body,
        signal: init.signal ?? undefined,
      },
      { allowPrivateHosts },
    )
  } catch (err) {
    if (isBlockedDestinationError(err)) {
      throw new Error('transcription endpoint is not a public URL')
    }
    throw err
  }
}

function providerFailureDetail(status: number, body: string): string {
  let detail = ''
  try {
    const parsed = JSON.parse(body) as {
      error?: { message?: unknown; type?: unknown; code?: unknown }
    }
    const error = parsed.error
    if (error && typeof error === 'object') {
      detail = [error.code, error.type, error.message]
        .filter((part): part is string => typeof part === 'string')
        .join(' ')
    }
  } catch {
    detail = body
  }
  if (!detail.trim()) detail = body
  const cleaned = detail
    .replace(/\bgsk_[A-Za-z0-9_-]+\b/g, '[redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]+\b/g, '[redacted]')
    .replace(/bearer\s+\S+/gi, 'bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
  return cleaned ? `HTTP ${status} ${cleaned}` : `HTTP ${status}`
}

function logProviderRejection(
  model: string,
  mimeType: string,
  status: number,
  body: string,
): void {
  const file = filenameForAudioMime(mimeType)
  const type = audioContentType(mimeType).slice(0, 80)
  console.error(
    `[transcribe] provider rejected ${providerFailureDetail(status, body)} (model=${model}, file=${file}, type=${type})`,
  )
}

async function postTranscription(
  args: TranscribeAudioArgs,
  model: string,
  url: string,
  language: string | null,
  fetchImpl: TranscriptionFetch,
): Promise<{ ok: true; text: string } | { ok: false; status: number; body: string }> {
  const form = new FormData()
  const copy = new Uint8Array(args.bytes.byteLength)
  copy.set(args.bytes)
  // `audio/ogg; codecs=opus` (WhatsApp) must be uploaded as audio/ogg
  // named voice.ogg. Groq reads the extension and rejects the parameter.
  const mime = audioContentType(args.mimeType)
  const blob = new Blob([copy], { type: mime })
  form.append('file', blob, filenameForAudioMime(mime))
  form.append('model', model)
  form.append('response_format', 'json')
  // Groq Whisper uses ISO-639-1. `he` is Hebrew. Omit the field for auto-detect.
  if (language) form.append('language', language)

  const response = await fetchImpl(url, {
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
 * Transcribe one audio blob.
 * OpenAI defaults retry with whisper-1. Groq defaults
 * (`whisper-large-v3-turbo`) retry with whisper-large-v3. A custom
 * model on a non-OpenAI endpoint is not retried with an OpenAI model.
 */
export async function transcribeAudio(
  args: TranscribeAudioArgs,
): Promise<TranscribeAudioResult> {
  const endpoint = args.url?.trim() || OPENAI_TRANSCRIPTION_URL
  try {
    openAiCompatibleRoot(endpoint)
  } catch (err) {
    console.error(
      '[transcribe] rejected transcription URL:',
      err instanceof Error ? err.message : err,
    )
    return { ok: false, code: 'provider_failed' }
  }

  const fetchImpl = args.fetchImpl ?? productionFetch
  const language = resolveTranscriptionLanguage(args.language)
  const fallbackModel =
    args.fallbackModel === undefined ? TRANSCRIPTION_FALLBACK_MODEL : args.fallbackModel
  try {
    const first = await postTranscription(args, args.model, endpoint, language, fetchImpl)
    if (first.ok) {
      return first.text
        ? { ok: true, text: first.text, model: args.model }
        : { ok: false, code: 'empty' }
    }
    logProviderRejection(args.model, args.mimeType, first.status, first.body)
    if (!fallbackModel || !shouldFallback(first.status, first.body, args.model, fallbackModel)) {
      return { ok: false, code: 'provider_failed' }
    }
    const second = await postTranscription(args, fallbackModel, endpoint, language, fetchImpl)
    if (!second.ok || !second.text) {
      if (!second.ok) logProviderRejection(fallbackModel, args.mimeType, second.status, second.body)
      return { ok: false, code: second.ok ? 'empty' : 'provider_failed' }
    }
    return { ok: true, text: second.text, model: fallbackModel }
  } catch (err) {
    console.error(
      '[transcribe] provider request failed:',
      err instanceof Error ? err.message : err,
    )
    return { ok: false, code: 'provider_failed' }
  }
}
