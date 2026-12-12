import { describe, expect, it, vi } from 'vitest'
import { transcribeAudio } from './transcribe'
import {
  GROQ_TRANSCRIPTION_FALLBACK_MODEL,
  GROQ_TRANSCRIPTION_MODEL,
  OPENAI_TRANSCRIPTION_URL,
  TRANSCRIPTION_FALLBACK_MODEL,
  pickTranscriptionKey,
} from './transcription-key'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

function posted(fetchImpl: ReturnType<typeof vi.fn>, index = 0) {
  const call = fetchImpl.mock.calls[index] as [string, RequestInit]
  const form = call[1].body as FormData
  return {
    url: call[0],
    model: form.get('model'),
    language: form.get('language'),
    headers: call[1].headers,
  }
}

describe('transcribeAudio', () => {
  const bytes = new Uint8Array([1, 2, 3])

  it('returns the transcript from gpt-4o-mini-transcribe on the OpenAI endpoint', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { text: '  שלום  ' }))
    const result = await transcribeAudio({
      apiKey: 'sk-test',
      model: 'gpt-4o-mini-transcribe',
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })
    expect(result).toEqual({
      ok: true,
      text: 'שלום',
      model: 'gpt-4o-mini-transcribe',
    })
    expect(fetchImpl).toHaveBeenCalledOnce()
    const sent = posted(fetchImpl)
    expect(sent.url).toBe(OPENAI_TRANSCRIPTION_URL)
    expect(sent.headers).toEqual({ Authorization: 'Bearer sk-test' })
    expect(sent.model).toBe('gpt-4o-mini-transcribe')
    expect(sent.language).toBe('he')
  })

  it('falls back to whisper-1 when the preferred OpenAI model is rejected', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: { message: 'model not found' } }))
      .mockResolvedValueOnce(jsonResponse(200, { text: 'פגישת בית' }))
    const result = await transcribeAudio({
      apiKey: 'sk-test',
      model: 'gpt-4o-mini-transcribe',
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl,
    })
    expect(result).toEqual({
      ok: true,
      text: 'פגישת בית',
      model: TRANSCRIPTION_FALLBACK_MODEL,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(posted(fetchImpl, 0).url).toBe(OPENAI_TRANSCRIPTION_URL)
    expect(posted(fetchImpl, 1).model).toBe('whisper-1')
    expect(posted(fetchImpl, 1).language).toBe('he')
  })

  it('posts Hebrew audio to Groq using the reused chat key and base URL', async () => {
    const target = pickTranscriptionKey({
      provider: 'openai_compatible',
      chatApiKey: 'gsk_test',
      chatBaseUrl: 'https://api.groq.com/openai/v1',
      dedicatedKey: null,
      transcriptionBaseUrl: null,
      model: null,
    })
    expect(target).toEqual({
      apiKey: 'gsk_test',
      model: GROQ_TRANSCRIPTION_MODEL,
      fallbackModel: GROQ_TRANSCRIPTION_FALLBACK_MODEL,
      url: 'https://api.groq.com/openai/v1/audio/transcriptions',
    })
    const fetchImpl = vi.fn(async () => jsonResponse(200, { text: 'שלום, כאן משרד אהרוני' }))
    const result = await transcribeAudio({
      apiKey: target!.apiKey,
      model: target!.model,
      fallbackModel: target!.fallbackModel,
      url: target!.url,
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl,
    })
    expect(result).toEqual({
      ok: true,
      text: 'שלום, כאן משרד אהרוני',
      model: 'whisper-large-v3-turbo',
    })
    const sent = posted(fetchImpl)
    expect(sent.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions')
    expect(sent.model).toBe('whisper-large-v3-turbo')
    expect(sent.language).toBe('he')
    expect(sent.headers).toEqual({ Authorization: 'Bearer gsk_test' })
  })

  it('falls back to whisper-large-v3 on Groq, not to an OpenAI model', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(400, { error: { message: 'model not found' } }))
      .mockResolvedValueOnce(jsonResponse(200, { text: 'פגישה' }))
    const result = await transcribeAudio({
      apiKey: 'gsk_test',
      model: GROQ_TRANSCRIPTION_MODEL,
      fallbackModel: GROQ_TRANSCRIPTION_FALLBACK_MODEL,
      url: 'https://api.groq.com/openai/v1/audio/transcriptions',
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl,
    })
    expect(result).toEqual({
      ok: true,
      text: 'פגישה',
      model: 'whisper-large-v3',
    })
    expect(posted(fetchImpl, 1).model).toBe('whisper-large-v3')
    expect(posted(fetchImpl, 1).url).toBe('https://api.groq.com/openai/v1/audio/transcriptions')
  })

  it('sends a custom model once and does not retry with whisper-1', async () => {
    const target = pickTranscriptionKey({
      provider: 'openai_compatible',
      chatApiKey: 'gsk_chat',
      chatBaseUrl: 'https://api.groq.com/openai/v1',
      dedicatedKey: 'gsk_voice',
      transcriptionBaseUrl: 'https://stt.example.com/v1/',
      model: 'org/custom-whisper',
    })
    expect(target?.fallbackModel).toBeNull()
    const fetchImpl = vi.fn(async () => jsonResponse(400, { error: { message: 'model not found' } }))
    const result = await transcribeAudio({
      apiKey: target!.apiKey,
      model: target!.model,
      fallbackModel: target!.fallbackModel,
      url: target!.url,
      bytes,
      mimeType: 'audio/ogg',
      language: 'auto',
      fetchImpl,
    })
    expect(result).toEqual({ ok: false, code: 'provider_failed' })
    expect(fetchImpl).toHaveBeenCalledOnce()
    const sent = posted(fetchImpl)
    expect(sent.url).toBe('https://stt.example.com/v1/audio/transcriptions')
    expect(sent.model).toBe('org/custom-whisper')
    expect(sent.language).toBeNull()
    expect(sent.headers).toEqual({ Authorization: 'Bearer gsk_voice' })
  })

  it('does not retry an authentication failure', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(401, { error: { message: 'invalid api key' } }))
    const result = await transcribeAudio({
      apiKey: 'sk-bad',
      model: 'gpt-4o-mini-transcribe',
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl,
    })
    expect(result).toEqual({ ok: false, code: 'provider_failed' })
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('treats a blank transcript as empty', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { text: '   ' }))
    const result = await transcribeAudio({
      apiKey: 'sk-test',
      model: 'whisper-1',
      bytes,
      mimeType: 'audio/mpeg',
      fetchImpl,
    })
    expect(result).toEqual({ ok: false, code: 'empty' })
  })

  it('does not post the API key to a non-allowlisted http endpoint', async () => {
    const fetchImpl = vi.fn()
    const result = await transcribeAudio({
      apiKey: 'secret',
      model: 'whisper-large-v3',
      fallbackModel: null,
      url: 'http://127.0.0.1:11434/v1/audio/transcriptions',
      bytes,
      mimeType: 'audio/ogg',
      fetchImpl,
    })
    expect(result).toEqual({ ok: false, code: 'provider_failed' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
