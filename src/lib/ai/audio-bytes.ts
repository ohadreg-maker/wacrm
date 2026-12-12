import type { SupabaseClient } from '@supabase/supabase-js'
import { parseMediaUrl } from '@/lib/storage/media-ref'
import { isMetaMediaId } from '@/lib/whatsapp/meta-media-url'
import { downloadMedia, getMediaUrl } from '@/lib/whatsapp/meta-api'
import { decrypt } from '@/lib/whatsapp/encryption'

/** WhatsApp voice notes are well under this; refuse anything larger. */
export const MAX_TRANSCRIPTION_BYTES = 16 * 1024 * 1024

const META_PROXY = /^\/api\/whatsapp\/media\/([^/?#]+)$/

/**
 * MIME type of the uploaded part, without parameters.
 * WhatsApp voice notes arrive as `audio/ogg; codecs=opus`. Groq (and
 * OpenAI) allow-list the base type; the codec parameter is not a type
 * they accept, and a newline in the parameter would break the multipart
 * header. Anything that is not a single type/subtype falls back to ogg,
 * which is what a WhatsApp voice note actually is.
 */
export function audioContentType(mime: string | null | undefined): string {
  const base = audioMimeBase(mime)
  return base.includes('/') ? base : 'audio/ogg'
}

function audioMimeBase(mime: string | null | undefined): string {
  const base = (mime ?? '').split(';')[0].trim().toLowerCase()
  if (!base || /[\r\n\0]/.test(base)) return ''
  return base
}

export function filenameForAudioMime(mime: string | null | undefined): string {
  const base = audioMimeBase(mime)
  const ext =
    base === 'audio/mpeg' || base === 'audio/mp3'
      ? 'mp3'
      : base === 'audio/mp4' || base === 'audio/aac' || base === 'audio/m4a'
        ? 'm4a'
        : base === 'audio/webm'
          ? 'webm'
          : base === 'audio/wav' || base === 'audio/x-wav'
            ? 'wav'
            : base === 'audio/flac'
              ? 'flac'
              : 'ogg'
  return `voice.${ext}`
}

export type AudioBytes =
  | { ok: true; bytes: Uint8Array; mime: string }
  | { ok: false; code: 'download_failed' | 'too_large' | 'unsupported' }

export async function loadAudioBytes(args: {
  db: SupabaseClient
  accountId: string
  mediaUrl: string
  mediaType: string | null
  accessToken?: string | null
}): Promise<AudioBytes> {
  const stored = parseMediaUrl(args.mediaUrl)
  if (stored) {
    if (stored.owner.kind === 'account' && stored.owner.id !== args.accountId.toLowerCase()) {
      return { ok: false, code: 'unsupported' }
    }
    const { data, error } = await args.db.storage.from(stored.bucket).download(stored.path)
    if (error || !data) return { ok: false, code: 'download_failed' }
    const bytes = new Uint8Array(await data.arrayBuffer())
    if (bytes.byteLength > MAX_TRANSCRIPTION_BYTES) return { ok: false, code: 'too_large' }
    return { ok: true, bytes, mime: args.mediaType || data.type || 'audio/ogg' }
  }

  const meta = META_PROXY.exec(args.mediaUrl.trim())
  if (!meta || !isMetaMediaId(meta[1])) return { ok: false, code: 'unsupported' }

  const token = await resolveAccessToken(args.db, args.accountId, args.accessToken)
  if (!token) return { ok: false, code: 'download_failed' }
  try {
    const info = await getMediaUrl({ mediaId: meta[1], accessToken: token })
    const downloaded = await downloadMedia({
      downloadUrl: info.url,
      accessToken: token,
      maxBytes: MAX_TRANSCRIPTION_BYTES,
    })
    return {
      ok: true,
      bytes: new Uint8Array(downloaded.buffer),
      mime: args.mediaType || downloaded.contentType || info.mimeType || 'audio/ogg',
    }
  } catch (err) {
    const tooLarge = err instanceof Error && err.name === 'MediaTooLargeError'
    console.error('[transcribe] media download failed:', err instanceof Error ? err.message : err)
    return { ok: false, code: tooLarge ? 'too_large' : 'download_failed' }
  }
}

async function resolveAccessToken(
  db: SupabaseClient,
  accountId: string,
  supplied: string | null | undefined,
): Promise<string | null> {
  if (supplied?.trim()) return supplied.trim()
  const { data, error } = await db
    .from('whatsapp_config')
    .select('access_token')
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !data?.access_token) return null
  try {
    return decrypt(data.access_token)
  } catch {
    console.error('[transcribe] WhatsApp token could not be decrypted')
    return null
  }
}
