import dns from 'node:dns'
import { isIP, type LookupFunction } from 'node:net'
import { Agent, buildConnector, fetch as undiciFetch, FormData as UndiciFormData } from 'undici'
import { isPrivateOrReservedIp, normalizedHostSet, type DeliverableUrlOptions } from './ssrf'

export const BLOCKED_DESTINATION_CODE = 'ERR_BLOCKED_DESTINATION'

export class BlockedDestinationError extends Error {
  readonly code = BLOCKED_DESTINATION_CODE

  constructor(host: string) {
    super(`Refusing to connect to non-public destination ${host}`)
    this.name = 'BlockedDestinationError'
  }
}

export function isBlockedDestinationError(err: unknown): boolean {
  let current: unknown = err
  for (let depth = 0; current instanceof Error && depth < 5; depth++) {
    if ((current as { code?: unknown }).code === BLOCKED_DESTINATION_CODE) return true
    current = current.cause
  }
  return false
}

export interface PinnedFetchInit {
  method?: string
  headers?: Record<string, string>
  /** JSON string or multipart form (voice transcription). */
  body?: string | FormData
  redirect: 'manual'
  signal?: AbortSignal
}

function bareHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
}

function pinnedLookup(allowed: Set<string>): LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) {
        callback(err, '')
        return
      }
      const isAllowed = allowed.has(bareHost(hostname))
      if (
        !isAllowed &&
        (addresses.length === 0 || addresses.some((a) => isPrivateOrReservedIp(a.address)))
      ) {
        callback(new BlockedDestinationError(hostname), '')
        return
      }
      if (options.all) {
        callback(null, addresses)
        return
      }
      callback(null, addresses[0].address, addresses[0].family)
    })
  }
}

function createPinnedAgent(allowed: Set<string>): Agent {
  const connector = buildConnector({ lookup: pinnedLookup(allowed) })
  return new Agent({
    connect: (options, callback) => {
      const host = bareHost(options.hostname)
      if (isIP(host) && !allowed.has(host) && isPrivateOrReservedIp(host)) {
        callback(new BlockedDestinationError(host), null)
        return
      }
      connector(options, callback)
    },
  })
}

const agents = new Map<string, Agent>()

function agentFor(options: DeliverableUrlOptions): Agent {
  const allowed = normalizedHostSet(options.allowPrivateHosts)
  const key = [...allowed].sort().join(',')
  let agent = agents.get(key)
  if (!agent) {
    agent = createPinnedAgent(allowed)
    agents.set(key, agent)
  }
  return agent
}

/**
 * undici's `fetch` only multipart-encodes undici's own `FormData`.
 * Node's global `FormData` is a different class: undici posts it as the
 * literal text `[object FormData]` with `Content-Type: text/plain`.
 * Groq then has no audio file and rejects the transcription.
 * Copy each field across before the request leaves.
 */
async function bodyForUndici(
  body: string | FormData | undefined,
): Promise<string | UndiciFormData | undefined> {
  if (!(body instanceof FormData)) return body
  const copy = new UndiciFormData()
  for (const [name, value] of body.entries()) {
    if (typeof value === 'string') {
      copy.append(name, value)
      continue
    }
    const bytes = new Uint8Array(await value.arrayBuffer())
    // Keep the caller's type, but never a raw parameter or a CR/LF —
    // both are written into the part header verbatim.
    const type = value.type.split(';')[0]?.trim().toLowerCase() ?? ''
    const blob =
      type && !/[\r\n\0]/.test(type) && /^[\w.+-]+\/[\w.+-]+$/.test(type)
        ? new Blob([bytes], { type })
        : new Blob([bytes])
    copy.append(name, blob, value.name || 'blob')
  }
  return copy
}

export async function pinnedFetch(
  url: string,
  init: PinnedFetchInit,
  options: DeliverableUrlOptions = {},
): Promise<Response> {
  const res = await undiciFetch(url, {
    ...init,
    body: (await bodyForUndici(init.body)) as never,
    dispatcher: agentFor(options),
  })
  return res as unknown as Response
}
