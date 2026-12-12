import { describe, expect, it } from 'vitest'
import {
  COMPATIBLE_TRANSCRIPTION_MODEL,
  DEFAULT_TRANSCRIPTION_MODEL,
  GROQ_TRANSCRIPTION_FALLBACK_MODEL,
  GROQ_TRANSCRIPTION_MODEL,
  OPENAI_TRANSCRIPTION_URL,
  TRANSCRIPTION_FALLBACK_MODEL,
  pickTranscriptionKey,
  resolveTranscriptionLanguage,
  transcriptionUrlFromBase,
} from './transcription-key'

const GROQ_AUDIO = 'https://api.groq.com/openai/v1/audio/transcriptions'

describe('transcriptionUrlFromBase', () => {
  it('appends /audio/transcriptions once, including a trailing slash or chat path', () => {
    for (const base of [
      'https://api.groq.com/openai/v1',
      'https://api.groq.com/openai/v1/',
      'https://api.groq.com/openai/v1//',
      'https://api.groq.com/openai/v1/chat/completions',
      'https://api.groq.com/openai/v1/audio/transcriptions',
      'https://api.groq.com/openai/v1/audio/transcriptions/',
    ]) {
      expect(transcriptionUrlFromBase(base)).toBe(GROQ_AUDIO)
    }
    expect(GROQ_AUDIO.split('://')[1]).not.toContain('//')
  })
})

describe('resolveTranscriptionLanguage', () => {
  it('keeps Hebrew by default and lets auto omit the field', () => {
    expect(resolveTranscriptionLanguage(undefined)).toBe('he')
    expect(resolveTranscriptionLanguage('HE')).toBe('he')
    expect(resolveTranscriptionLanguage('auto')).toBeNull()
    expect(resolveTranscriptionLanguage('  ')).toBeNull()
    expect(resolveTranscriptionLanguage('hebrew')).toBe('he')
  })
})

describe('pickTranscriptionKey', () => {
  it('prefers the dedicated transcription key', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: 'voice',
        model: 'whisper-1',
      }),
    ).toEqual({
      apiKey: 'voice',
      model: 'whisper-1',
      fallbackModel: null,
      url: OPENAI_TRANSCRIPTION_URL,
    })
  })

  it('reuses an OpenAI chat key and the OpenAI defaults when no dedicated key is set', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: null,
        model: null,
      }),
    ).toEqual({
      apiKey: 'chat',
      model: DEFAULT_TRANSCRIPTION_MODEL,
      fallbackModel: TRANSCRIPTION_FALLBACK_MODEL,
      url: OPENAI_TRANSCRIPTION_URL,
    })
  })

  it('reuses a Groq chat key and base URL with whisper-large-v3-turbo', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'gsk_test',
        chatBaseUrl: 'https://api.groq.com/openai/v1/',
        dedicatedKey: null,
        transcriptionBaseUrl: null,
        model: null,
      }),
    ).toEqual({
      apiKey: 'gsk_test',
      model: GROQ_TRANSCRIPTION_MODEL,
      fallbackModel: GROQ_TRANSCRIPTION_FALLBACK_MODEL,
      url: GROQ_AUDIO,
    })
  })

  it('uses an explicit transcription key, base URL, and model without an OpenAI fallback', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'gsk_chat',
        chatBaseUrl: 'https://api.groq.com/openai/v1',
        dedicatedKey: 'gsk_voice',
        transcriptionBaseUrl: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'custom-whisper',
      }),
    ).toEqual({
      apiKey: 'gsk_voice',
      model: 'custom-whisper',
      fallbackModel: null,
      url: GROQ_AUDIO,
    })
  })

  it('does not send an OpenAI-only model when a non-Groq compatible host has no model', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'key',
        chatBaseUrl: 'https://stt.example.com/v1',
        dedicatedKey: null,
        model: null,
      }),
    ).toEqual({
      apiKey: 'key',
      model: COMPATIBLE_TRANSCRIPTION_MODEL,
      fallbackModel: null,
      url: 'https://stt.example.com/v1/audio/transcriptions',
    })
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

  it('rejects a model id with spaces and falls back to the host default', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai',
        chatApiKey: 'chat',
        dedicatedKey: null,
        model: 'not a model',
      })?.model,
    ).toBe(DEFAULT_TRANSCRIPTION_MODEL)
    expect(
      pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'gsk',
        chatBaseUrl: 'https://api.groq.com/openai/v1',
        dedicatedKey: null,
        model: 'not a model',
      })?.model,
    ).toBe(GROQ_TRANSCRIPTION_MODEL)
  })

  it('does not guess an endpoint when an OpenAI-compatible account has no base URL', () => {
    expect(
      pickTranscriptionKey({
        provider: 'openai_compatible',
        chatApiKey: 'gsk',
        chatBaseUrl: null,
        dedicatedKey: null,
        model: null,
      }),
    ).toBeNull()
  })
})
