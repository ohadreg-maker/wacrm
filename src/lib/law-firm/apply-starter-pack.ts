import type { SupabaseClient } from '@supabase/supabase-js'
import {
  LAW_FIRM_PIPELINE_NAME,
  planStarterPack,
  starterPackCounts,
  type StarterPackPlan,
} from './starter-pack'

export interface StarterPackResult {
  created: number
  skipped: number
  plan: StarterPackPlan
}

/**
 * Insert the law-firm pipeline, fields, tags, and quick replies that
 * are not already present. Safe to run more than once.
 */
export async function applyStarterPack(
  db: SupabaseClient,
  accountId: string,
  userId: string,
): Promise<StarterPackResult> {
  const [pipelinesRes, fieldsRes, tagsRes, repliesRes] = await Promise.all([
    db.from('pipelines').select('id, name').eq('account_id', accountId),
    db.from('custom_fields').select('field_name').eq('account_id', accountId),
    db.from('tags').select('name').eq('account_id', accountId),
    db.from('quick_replies').select('title').eq('account_id', accountId),
  ])
  for (const result of [pipelinesRes, fieldsRes, tagsRes, repliesRes]) {
    if (result.error) throw new Error(result.error.message)
  }

  const pipelines = (pipelinesRes.data ?? []) as { id: string; name: string }[]
  const existingPipeline = pipelines.find((row) => row.name.trim() === LAW_FIRM_PIPELINE_NAME)
  let stageNames: string[] = []
  let nextPosition = 0
  if (existingPipeline) {
    const stagesRes = await db
      .from('pipeline_stages')
      .select('name, position')
      .eq('pipeline_id', existingPipeline.id)
    if (stagesRes.error) throw new Error(stagesRes.error.message)
    const stages = (stagesRes.data ?? []) as { name: string; position: number }[]
    stageNames = stages.map((stage) => stage.name)
    nextPosition = stages.reduce((max, stage) => Math.max(max, stage.position + 1), 0)
  }

  const plan = planStarterPack({
    pipelineNames: pipelines.map((row) => row.name),
    stageNames,
    fieldNames: ((fieldsRes.data ?? []) as { field_name: string }[]).map((row) => row.field_name),
    tagNames: ((tagsRes.data ?? []) as { name: string }[]).map((row) => row.name),
    quickReplyTitles: ((repliesRes.data ?? []) as { title: string }[]).map((row) => row.title),
  })

  let pipelineId = existingPipeline?.id ?? null
  if (plan.createPipeline) {
    const inserted = await db
      .from('pipelines')
      .insert({ user_id: userId, account_id: accountId, name: LAW_FIRM_PIPELINE_NAME })
      .select('id')
      .single()
    if (inserted.error || !inserted.data) {
      throw new Error(inserted.error?.message ?? 'pipeline insert failed')
    }
    pipelineId = inserted.data.id as string
    nextPosition = 0
  }

  if (plan.stages.length > 0) {
    if (!pipelineId) throw new Error('law-firm pipeline is missing')
    const rows = plan.stages.map((stage, index) => ({
      pipeline_id: pipelineId,
      name: stage.name,
      color: stage.color,
      position: nextPosition + index,
    }))
    const { error } = await db.from('pipeline_stages').insert(rows)
    if (error) throw new Error(error.message)
  }

  if (plan.fields.length > 0) {
    const { error } = await db.from('custom_fields').insert(
      plan.fields.map((field) => ({
        user_id: userId,
        account_id: accountId,
        field_name: field.field_name,
        field_type: field.field_type,
        field_options: field.field_options,
      })),
    )
    if (error) throw new Error(error.message)
  }

  if (plan.tags.length > 0) {
    const { error } = await db.from('tags').insert(
      plan.tags.map((tag) => ({
        user_id: userId,
        account_id: accountId,
        name: tag.name,
        color: tag.color,
      })),
    )
    if (error) throw new Error(error.message)
  }

  if (plan.quickReplies.length > 0) {
    const { error } = await db.from('quick_replies').insert(
      plan.quickReplies.map((reply) => ({
        user_id: userId,
        account_id: accountId,
        title: reply.title,
        kind: 'text',
        content_text: reply.content_text,
      })),
    )
    if (error) throw new Error(error.message)
  }

  return { ...starterPackCounts(plan), plan }
}
