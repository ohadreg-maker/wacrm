/**
 * Which OpenAI key and model transcribe a voice note.
 *
 * A dedicated transcription key wins. Otherwise an OpenAI chat key is
 * reused. Anthropic and OpenAI-compatible chat keys are not sent to
 * OpenAI's audio API.
 */

export const DEFAULT_TRANSCRIPTION_MODEL = 'gpt-4o-mini-transcribe'
export const TRANSCRIPTION_FALLBACK_MODEL = 'whisper-1'
export const TRANSCRIPTION_LANGUAGE = 'he'

const MODEL_ID = /^[A-Za-z0-9._:-]{1,64}$/

export function normalizeTranscriptionModel(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? ''
  if (!trimmed || !MODEL_ID.test(trimmed)) return DEFAULT_TRANSCRIPTION_MODEL
  return trimmed
}

export function pickTranscriptionKey(input: {
  provider: string | null
  chatApiKey: string | null
  dedicatedKey: string | null
  model: string | null
}): { apiKey: string; model: string } | null {
  const dedicated = input.dedicatedKey?.trim() || null
  const chat =
    input.provider === 'openai' ? input.chatApiKey?.trim() || null : null
  const apiKey = dedicated || chat
  if (!apiKey) return null
  return { apiKey, model: normalizeTranscriptionModel(input.model) }
}
