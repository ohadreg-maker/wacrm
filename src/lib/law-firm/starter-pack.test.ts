import { describe, expect, it } from 'vitest'
import {
  LAW_FIRM_PIPELINE_NAME,
  LAW_FIRM_QUICK_REPLIES,
  LAW_FIRM_TAGS,
  planStarterPack,
  starterPackCounts,
} from './starter-pack'

describe('planStarterPack', () => {
  const empty = {
    pipelineNames: [],
    stageNames: [],
    fieldNames: [],
    tagNames: [],
    quickReplyTitles: [],
  }

  it('plans every law-firm item on an empty account', () => {
    const plan = planStarterPack(empty)
    expect(plan.createPipeline).toBe(true)
    expect(plan.stages.map((stage) => stage.name)).toEqual([
      'פנייה חדשה',
      'שיחת היכרות / תיאום',
      'נשלחה הצעת שכ״ט',
      'בטיפול',
      'הושלם',
    ])
    expect(plan.tags).toHaveLength(LAW_FIRM_TAGS.length)
    expect(plan.quickReplies.map((reply) => reply.title)).toEqual(
      LAW_FIRM_QUICK_REPLIES.map((reply) => reply.title),
    )
    expect(starterPackCounts(plan).skipped).toBe(0)
  })

  it('skips items that already exist and only adds missing stages', () => {
    const plan = planStarterPack({
      pipelineNames: [LAW_FIRM_PIPELINE_NAME],
      stageNames: ['פנייה חדשה', 'בטיפול', 'הושלם'],
      fieldNames: ['תחום משפטי', 'סוג פגישה'],
      tagNames: ['צוואה'],
      quickReplyTitles: ['מענה ראשוני לפנייה'],
    })
    expect(plan.createPipeline).toBe(false)
    expect(plan.stages.map((stage) => stage.name)).toEqual([
      'שיחת היכרות / תיאום',
      'נשלחה הצעת שכ״ט',
    ])
    expect(plan.fields.map((field) => field.field_name)).toEqual([
      'סטטוס מסמכים',
      'מקור פנייה',
    ])
    expect(plan.tags.map((tag) => tag.name)).not.toContain('צוואה')
    expect(plan.quickReplies.map((reply) => reply.title)).not.toContain('מענה ראשוני לפנייה')
    expect(starterPackCounts(plan).created).toBe(
      plan.stages.length + plan.fields.length + plan.tags.length + plan.quickReplies.length,
    )
  })
})
