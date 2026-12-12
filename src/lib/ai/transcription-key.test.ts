import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TRANSCRIPTION_MODEL,
  pickTranscriptionKey,
} from './transcription-key'

describe('pickTranscriptionKey', () => {
  it('prefers the dedicated transcription key', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: 'voice',
        model: 'whisper-1',
      }),
    ).toEqual({ apiKey: 'voice', model: 'whisper-1' })
  })

  it('reuses an OpenAI chat key when no dedicated key is set', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: null,
        model: null,
      }),
    ).toEqual({ apiKey: 'chat', model: DEFAULT_TRANSCRIPTION_MODEL })
  })

  it('does not send an Anthropic chat key to Whisper', () => {
    expect(
      pickTranscriptionKey({
        provider: 'anthropic',
        chatApiKey: 'sk-ant',
        dedicatedKey: '  ',
        model: null,
      }),
    ).toBeNull()
  })

  it('rejects a model id with spaces and falls back to the default', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: null,
        model: 'not a model',
      })?.model,
    ).toBe(DEFAULT_TRANSCRIPTION_MODEL)
  })
})
