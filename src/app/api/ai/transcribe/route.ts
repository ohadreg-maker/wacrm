import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { isUuid } from '@/lib/api/v1/pagination'
import { transcribeStoredAudio } from '@/lib/ai/transcribe-message'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/**
 * POST /api/ai/transcribe  (agent+)
 * Body: { message_id }
 *
 * Transcribes an existing audio message with the account's transcription
 * endpoint (OpenAI, Groq, or another OpenAI-compatible base URL).
 * A missing key or a provider failure is returned as data, not a 500,
 * so the inbox can explain it without looking like a crash.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`ai-transcribe:${userId}`, RATE_LIMITS.aiDraft)
    if (!limit.success) return rateLimitResponse(limit)

    const body = await request.json().catch(() => null)
    const messageId =
      body && typeof body.message_id === 'string' ? body.message_id.trim() : ''
    if (!isUuid(messageId)) {
      return NextResponse.json({ error: t('transcription.notFound') }, { status: 400 })
    }

    const { data: message, error } = await supabase
      .from('messages')
      .select('id, conversation_id, content_type, media_url, media_type')
      .eq('id', messageId)
      .maybeSingle()
    if (error) {
      console.error('[ai/transcribe] lookup failed:', error.message)
      return NextResponse.json({ error: t('transcription.notFound') }, { status: 500 })
    }
    if (!message) {
      return NextResponse.json({ error: t('transcription.notFound') }, { status: 404 })
    }
    if (message.content_type !== 'audio') {
      return NextResponse.json({ error: t('transcription.notAudio') }, { status: 400 })
    }
    if (!message.media_url) {
      return NextResponse.json({ error: t('transcription.noMedia') }, { status: 400 })
    }

    const outcome = await transcribeStoredAudio({
      accountId,
      messageId: message.id,
      conversationId: message.conversation_id,
      mediaUrl: message.media_url,
      mediaType: message.media_type,
    })

    if (outcome.status === 'ready') {
      return NextResponse.json({
        ok: true,
        transcript: outcome.transcript,
        transcript_status: 'ready',
      })
    }
    return NextResponse.json({
      ok: false,
      code: outcome.reason,
      transcript_status: outcome.status === 'skipped' ? 'skipped' : 'failed',
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}
