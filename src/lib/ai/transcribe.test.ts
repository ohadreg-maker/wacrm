import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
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
  const file = form.get('file')
  if (!(file instanceof File)) throw new Error('expected an audio file part')
  return {
    url: call[0],
    model: form.get('model'),
    language: form.get('language'),
    responseFormat: form.get('response_format'),
    headers: call[1].headers,
    filename: file.name,
    contentType: file.type,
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
    expect(sent.filename).toBe('voice.ogg')
    expect(sent.contentType).toBe('audio/ogg')
    expect(sent.responseFormat).toBe('json')
  })

  it.each([
    ['audio/ogg; codecs=opus', 'voice.ogg', 'audio/ogg'],
    ['audio/ogg;codecs=opus', 'voice.ogg', 'audio/ogg'],
    ['Audio/OGG; codecs="opus"', 'voice.ogg', 'audio/ogg'],
    ['  audio/ogg ; codecs=opus', 'voice.ogg', 'audio/ogg'],
    ['audio/webm; codecs=opus', 'voice.webm', 'audio/webm'],
    ['audio/mpeg; codecs=mp3', 'voice.mp3', 'audio/mpeg'],
    ['audio/mp4; codecs=mp4a.40.2', 'voice.m4a', 'audio/mp4'],
    ['audio/aac; codecs=mp4a.40.2', 'voice.m4a', 'audio/aac'],
    ['audio/wav; codecs=1', 'voice.wav', 'audio/wav'],
    ['audio/x-wav; codecs=1', 'voice.wav', 'audio/x-wav'],
    ['audio/flac; rate=48000', 'voice.flac', 'audio/flac'],
  ])(
    'uploads %s to Groq Whisper as %s (%s)',
    async (mimeType, filename, contentType) => {
      const target = pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'gsk_test',
        chatBaseUrl: 'https://api.groq.com/openai/v1',
        dedicatedKey: null,
        transcriptionBaseUrl: null,
        model: null,
      })
      const fetchImpl = vi.fn(async () => jsonResponse(200, { text: 'שלום' }))
      const result = await transcribeAudio({
        apiKey: target!.apiKey,
        model: target!.model,
        fallbackModel: target!.fallbackModel,
        url: target!.url,
        bytes,
        mimeType,
        fetchImpl,
      })
      expect(result).toEqual({
        ok: true,
        text: 'שלום',
        model: GROQ_TRANSCRIPTION_MODEL,
      })
      const sent = posted(fetchImpl)
      expect(sent.url).toBe('https://api.groq.com/openai/v1/audio/transcriptions')
      expect(sent.model).toBe(GROQ_TRANSCRIPTION_MODEL)
      expect(sent.language).toBe('he')
      expect(sent.responseFormat).toBe('json')
      expect(sent.filename).toBe(filename)
      expect(sent.contentType).toBe(contentType)
      expect(sent.contentType).not.toContain(';')
    },
  )

  it('posts a WhatsApp ogg/opus note through the production fetch as multipart', async () => {
    const requests: { contentType?: string; authorization?: string; body: string }[] = []
    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      requests.push({
        contentType: req.headers['content-type'],
        authorization: req.headers.authorization,
        body: Buffer.concat(chunks).toString('latin1'),
      })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ text: 'שלום, כאן משרד אהרוני' }))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as AddressInfo).port
    const previous = process.env.AI_PROVIDER_ALLOWED_PRIVATE_HOSTS
    process.env.AI_PROVIDER_ALLOWED_PRIVATE_HOSTS = '127.0.0.1'
    try {
      const result = await transcribeAudio({
        apiKey: 'gsk_test',
        model: GROQ_TRANSCRIPTION_MODEL,
        fallbackModel: GROQ_TRANSCRIPTION_FALLBACK_MODEL,
        url: `http://127.0.0.1:${port}/openai/v1/audio/transcriptions`,
        bytes: new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]),
        mimeType: 'audio/ogg; codecs=opus',
      })
      expect(result).toEqual({
        ok: true,
        text: 'שלום, כאן משרד אהרוני',
        model: GROQ_TRANSCRIPTION_MODEL,
      })
      expect(requests).toHaveLength(1)
      const raw = requests[0].body
      expect(requests[0].contentType).toMatch(/^multipart\/form-data; boundary=/i)
      expect(requests[0].authorization).toBe('Bearer gsk_test')
      expect(raw).not.toContain('[object FormData]')
      expect(raw).not.toContain('gsk_test')
      expect(raw).not.toContain('codecs')
      expect(raw).toContain('filename="voice.ogg"')
      expect(raw).toContain('Content-Type: audio/ogg\r\n')
      expect(raw).toContain('name="model"')
      expect(raw).toContain('whisper-large-v3-turbo')
      expect(raw).toMatch(/name="language"\r\n\r\nhe\r\n/)
      expect(raw).toMatch(/name="response_format"\r\n\r\njson\r\n/)
      expect(raw).toContain('OggS')
    } finally {
      if (previous === undefined) delete process.env.AI_PROVIDER_ALLOWED_PRIVATE_HOSTS
      else process.env.AI_PROVIDER_ALLOWED_PRIVATE_HOSTS = previous
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })

  it('logs the provider status without the API key', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const fetchImpl = vi.fn(async () =>
        jsonResponse(400, {
          error: {
            type: 'invalid_request_error',
            message: 'bad key gsk_supersecret and sk-supersecret',
          },
        }),
      )
      const result = await transcribeAudio({
        apiKey: 'gsk_supersecret',
        model: GROQ_TRANSCRIPTION_MODEL,
        fallbackModel: null,
        url: 'https://api.groq.com/openai/v1/audio/transcriptions',
        bytes,
        mimeType: 'audio/ogg; codecs=opus',
        fetchImpl,
      })
      expect(result).toEqual({ ok: false, code: 'provider_failed' })
      const logged = error.mock.calls.flat().join(' ')
      expect(logged).toContain('HTTP 400')
      expect(logged).toContain('invalid_request_error')
      expect(logged).toContain('file=voice.ogg')
      expect(logged).toContain('type=audio/ogg')
      expect(logged).not.toContain('gsk_supersecret')
      expect(logged).not.toContain('sk-supersecret')
      expect(logged).not.toContain('codecs')
    } finally {
      error.mockRestore()
    }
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
