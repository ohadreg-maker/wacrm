import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { isUuid } from '@/lib/api/v1/pagination'
import { loadAiConfig } from '@/lib/ai/config'
import { buildConversationContext } from '@/lib/ai/context'
import { generateReply } from '@/lib/ai/generate'
import {
  CONVERSATION_SUMMARY_PROMPT,
  parseConversationSummary,
  serializeConversationSummary,
} from '@/lib/ai/summary'
import { AiError } from '@/lib/ai/types'
import { getT } from '@/lib/i18n/translate'

const t = getT('Api')

/**
 * POST /api/ai/summary  (agent+)
 * Body: { conversation_id, refresh?: boolean }
 *
 * Returns the cached Hebrew intake summary, or generates and stores a
 * new one. Generation uses the account's configured provider.
 */
export async function POST(request: Request) {
  try {
    const { supabase, accountId, userId } = await requireRole('agent')
    const userLimit = checkRateLimit(`ai-summary:${userId}`, RATE_LIMITS.aiDraft)
    if (!userLimit.success) return rateLimitResponse(userLimit)
    const accountLimit = checkRateLimit(
      `ai-summary-acct:${accountId}`,
      RATE_LIMITS.aiDraftAccount,
    )
    if (!accountLimit.success) return rateLimitResponse(accountLimit)

    const body = await request.json().catch(() => null)
    const conversationId =
      body && typeof body.conversation_id === 'string' ? body.conversation_id.trim() : ''
    const refresh = Boolean(body && body.refresh === true)
    if (!isUuid(conversationId)) {
      return NextResponse.json({ error: t('summary.conversationIdRequired') }, { status: 400 })
    }

    const { data: conversation, error: convErr } = await supabase
      .from('conversations')
      .select('id, ai_summary, ai_summary_at')
      .eq('id', conversationId)
      .maybeSingle()
    if (convErr) {
      console.error('[ai/summary] lookup failed:', convErr.message)
      return NextResponse.json({ error: t('summary.failed') }, { status: 500 })
    }
    if (!conversation) {
      return NextResponse.json({ error: t('common.conversationNotFound') }, { status: 404 })
    }
    if (!refresh && conversation.ai_summary) {
      return NextResponse.json({
        summary: conversation.ai_summary,
        summary_at: conversation.ai_summary_at,
        cached: true,
      })
    }

    const config = await loadAiConfig(supabase, accountId).catch((err) => {
      console.error('[ai/summary] loadAiConfig error:', err)
      throw new AiError(t('ai.storedKeyUndecryptable'), {
        code: 'key_decrypt_failed',
        status: 400,
      })
    })
    if (!config) {
      return NextResponse.json(
        { error: t('summary.notConfigured'), code: 'ai_not_configured' },
        { status: 400 },
      )
    }

    const messages = await buildConversationContext(supabase, conversationId)
    if (messages.length === 0) {
      return NextResponse.json(
        { error: t('summary.noMessages'), code: 'no_messages' },
        { status: 400 },
      )
    }

    const generated = await generateReply({
      config,
      systemPrompt: CONVERSATION_SUMMARY_PROMPT,
      messages: [...messages, { role: 'user', content: 'סכם את השיחה לפי ההנחיות.' }],
    })
    const parsed = parseConversationSummary(generated.text)
    const summary = parsed ? serializeConversationSummary(parsed) : generated.text.trim()
    if (!summary) {
      return NextResponse.json({ error: t('summary.failed') }, { status: 502 })
    }
    const summaryAt = new Date().toISOString()
    const { error: saveErr } = await supabase
      .from('conversations')
      .update({ ai_summary: summary, ai_summary_at: summaryAt })
      .eq('id', conversationId)
    if (saveErr) {
      console.error('[ai/summary] cache write failed:', saveErr.message)
    }

    return NextResponse.json({ summary, summary_at: summaryAt, cached: false })
  } catch (err) {
    if (err instanceof AiError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
    }
    return toErrorResponse(err)
  }
}
