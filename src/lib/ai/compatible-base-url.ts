/**
 * Pure OpenAI-compatible base URL checks. No Node builtins, so client
 * code can import the transcription helpers that build on this.
 *
 * Callers that know the private-host allow-list pass it in. HTTP is
 * rejected unless the exact host is in that set.
 */

const CHAT_SUFFIX = '/chat/completions'
const AUDIO_SUFFIX = '/audio/transcriptions'

export type CompatibleBaseUrlIssue =
  | 'required'
  | 'invalid'
  | 'protocol'
  | 'https'
  | 'credentials'
  | 'query'

export class CompatibleBaseUrlError extends Error {
  readonly issue: CompatibleBaseUrlIssue

  constructor(issue: CompatibleBaseUrlIssue) {
    super(issue)
    this.name = 'CompatibleBaseUrlError'
    this.issue = issue
  }
}

export function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

export function parseOpenAiCompatibleRoot(
  baseUrl: string,
  options: { allowHttpHosts?: ReadonlySet<string> } = {},
): string {
  const value = baseUrl.trim().replace(/\/+$/, '')
  if (!value) throw new CompatibleBaseUrlError('required')

  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new CompatibleBaseUrlError('invalid')
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new CompatibleBaseUrlError('protocol')
  }

  if (
    parsed.protocol === 'http:' &&
    !options.allowHttpHosts?.has(normalizeHost(parsed.hostname))
  ) {
    throw new CompatibleBaseUrlError('https')
  }

  if (parsed.username || parsed.password) throw new CompatibleBaseUrlError('credentials')
  if (parsed.search || parsed.hash) throw new CompatibleBaseUrlError('query')

  let path = parsed.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '')
  if (path.endsWith(CHAT_SUFFIX)) path = path.slice(0, -CHAT_SUFFIX.length)
  if (path.endsWith(AUDIO_SUFFIX)) path = path.slice(0, -AUDIO_SUFFIX.length)
  path = path.replace(/\/+$/, '')
  parsed.pathname = path || '/'
  parsed.search = ''
  parsed.hash = ''
  return parsed.toString().replace(/\/+$/, '')
}

/** Append `/audio/transcriptions` once, without a double slash. */
export function joinTranscriptionUrl(
  baseUrl: string,
  options: { allowHttpHosts?: ReadonlySet<string> } = {},
): string {
  return `${parseOpenAiCompatibleRoot(baseUrl, options)}${AUDIO_SUFFIX}`
}
