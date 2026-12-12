/**
 * Which key, endpoint, and model transcribe a voice note.
 *
 * A dedicated transcription key wins. Otherwise the chat key is reused
 * when the provider is OpenAI or OpenAI-compatible (Groq and others).
 * Anthropic chat keys are never sent to a transcription endpoint.
 *
 * A dedicated transcription base URL wins. Otherwise an
 * OpenAI-compatible chat base URL is reused. OpenAI chat uses
 * api.openai.com. `/audio/transcriptions` is appended to the root.
 */

import { joinTranscriptionUrl } from './compatible-base-url'

export const OPENAI_TRANSCRIPTION_URL = 'https://api.openai.com/v1/audio/transcriptions'
export const DEFAULT_TRANSCRIPTION_MODEL = 'gpt-4o-mini-transcribe'
export const TRANSCRIPTION_FALLBACK_MODEL = 'whisper-1'
export const GROQ_TRANSCRIPTION_MODEL = 'whisper-large-v3-turbo'
export const GROQ_TRANSCRIPTION_FALLBACK_MODEL = 'whisper-large-v3'
/** Used when the endpoint is neither OpenAI nor Groq and no model is set. */
export const COMPATIBLE_TRANSCRIPTION_MODEL = 'whisper-large-v3'
export const TRANSCRIPTION_LANGUAGE = 'he'
export const TRANSCRIPTION_MODEL_MAX = 128

const MODEL_ID = new RegExp(`^[A-Za-z0-9._:/-]{1,${TRANSCRIPTION_MODEL_MAX}}$`)

export interface TranscriptionTarget {
  apiKey: string
  model: string
  /** Second model when the first is rejected. Null means do not retry. */
  fallbackModel: string | null
  url: string
}

export function normalizeTranscriptionModel(value: string | null | undefined): string {
  const explicit = explicitModel(value)
  return explicit ?? DEFAULT_TRANSCRIPTION_MODEL
}

/**
 * `undefined` keeps Hebrew. `auto` or a blank string omits the language
 * field so Whisper detects it. Any other ISO-639-1 code is sent as-is.
 * Groq accepts `he`.
 */
export function resolveTranscriptionLanguage(value?: string | null): string | null {
  if (value === undefined) return TRANSCRIPTION_LANGUAGE
  const trimmed = (value ?? '').trim().toLowerCase()
  if (!trimmed || trimmed === 'auto') return null
  if (/^[a-z]{2}$/.test(trimmed)) return trimmed
  return TRANSCRIPTION_LANGUAGE
}

export function transcriptionUrlFromBase(
  baseUrl: string,
  allowHttpHosts?: ReadonlySet<string>,
): string | null {
  try {
    return joinTranscriptionUrl(baseUrl, { allowHttpHosts })
  } catch {
    return null
  }
}

function explicitModel(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed || !MODEL_ID.test(trimmed)) return null
  return trimmed
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

export function isGroqHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return host === 'groq.com' || host.endsWith('.groq.com')
}

export function isOpenAiHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return host === 'openai.com' || host.endsWith('.openai.com')
}

function fallbackFor(url: string, model: string, explicit: boolean): string | null {
  const host = hostnameOf(url)
  if (isOpenAiHost(host)) {
    return model === TRANSCRIPTION_FALLBACK_MODEL ? null : TRANSCRIPTION_FALLBACK_MODEL
  }
  if (isGroqHost(host)) {
    if (model === GROQ_TRANSCRIPTION_FALLBACK_MODEL) return null
    // The Groq default may retry whisper-large-v3. A custom model is
    // sent once — never swapped for an OpenAI-only id.
    if (!explicit || model === GROQ_TRANSCRIPTION_MODEL) return GROQ_TRANSCRIPTION_FALLBACK_MODEL
    return null
  }
  return null
}

function defaultModel(url: string): string {
  const host = hostnameOf(url)
  if (isGroqHost(host)) return GROQ_TRANSCRIPTION_MODEL
  if (isOpenAiHost(host)) return DEFAULT_TRANSCRIPTION_MODEL
  return COMPATIBLE_TRANSCRIPTION_MODEL
}

export function pickTranscriptionKey(input: {
  provider: string | null
  chatApiKey: string | null
  chatBaseUrl?: string | null
  dedicatedKey: string | null
  transcriptionBaseUrl?: string | null
  model: string | null
  /** Hosts allowed to use http://, matching the chat provider allow-list. */
  allowHttpHosts?: ReadonlySet<string>
}): TranscriptionTarget | null {
  const dedicated = input.dedicatedKey?.trim() || null
  const reuseChat = input.provider === 'openai' || input.provider === 'openai_compatible'
  const chat = reuseChat ? input.chatApiKey?.trim() || null : null
  const apiKey = dedicated || chat
  if (!apiKey) return null

  const explicitBase = input.transcriptionBaseUrl?.trim() || ''
  let url: string | null
  if (explicitBase) {
    url = transcriptionUrlFromBase(explicitBase, input.allowHttpHosts)
  } else if (input.provider === 'openai_compatible') {
    url = transcriptionUrlFromBase(input.chatBaseUrl ?? '', input.allowHttpHosts)
  } else {
    url = OPENAI_TRANSCRIPTION_URL
  }
  if (!url) return null

  const chosen = explicitModel(input.model)
  const model = chosen ?? defaultModel(url)
  return {
    apiKey,
    model,
    fallbackModel: fallbackFor(url, model, chosen !== null),
    url,
  }
}
