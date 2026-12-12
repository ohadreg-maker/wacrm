import { describe, expect, it, vi } from 'vitest'
import { TRANSCRIPTION_FALLBACK_MODEL } from './transcription-key'
import { transcribeAudio } from './transcribe'

function jsonResponse(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('transcribeAudio', () => {
  const bytes = new Uint8Array([1, 2, 3])

  it('returns the transcript from gpt-4o-mini-transcribe', async () => {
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
    const init = (fetchImpl.mock.calls as unknown as [unknown, RequestInit][])[0][1]
    expect(init.headers).toEqual({ Authorization: 'Bearer sk-test' })
    expect(init.body).toBeInstanceOf(FormData)
  })

  it('falls back to whisper-1 when the preferred model is rejected', async () => {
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
})
