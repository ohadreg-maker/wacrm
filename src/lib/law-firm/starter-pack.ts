export const LAW_FIRM_PIPELINE_NAME = 'משרד עו״ד — טיפול בפניות'

export const LAW_FIRM_STAGES = [
  { name: 'פנייה חדשה', color: '#3b82f6' },
  { name: 'שיחת היכרות / תיאום', color: '#eab308' },
  { name: 'נשלחה הצעת שכ״ט', color: '#f97316' },
  { name: 'בטיפול', color: '#8b5cf6' },
  { name: 'הושלם', color: '#22c55e' },
] as const

export const LAW_FIRM_FIELDS = [
  { field_name: 'תחום משפטי', field_type: 'text', field_options: null },
  {
    field_name: 'סוג פגישה',
    field_type: 'text',
    field_options: ['פגישת בית', 'זום', 'משרד'],
  },
  { field_name: 'סטטוס מסמכים', field_type: 'text', field_options: null },
  { field_name: 'מקור פנייה', field_type: 'text', field_options: null },
] as const

export const LAW_FIRM_TAGS = [
  { name: 'צוואה', color: '#1e3a5f' },
  { name: 'הסכם ממון', color: '#0f766e' },
  { name: 'ייפוי כוח מתמשך', color: '#7c3aed' },
  { name: 'חוזה', color: '#b45309' },
  { name: 'דיני עבודה', color: '#be123c' },
  { name: 'מסחרי וחברות', color: '#1d4ed8' },
  { name: 'מקרקעין', color: '#15803d' },
  { name: 'נוטריון', color: '#a16207' },
] as const

export const LAW_FIRM_QUICK_REPLIES = [
  {
    title: 'מענה ראשוני לפנייה',
    content_text:
      'שלום, כאן משרד עורכי הדין אהרוני ואהרוני. קיבלנו את פנייתך ונשמח לסייע בתיאום שיחה. כדי לכוון אותך נכון, ספר/י בקצרה במה מדובר — למשל צוואה, הסכם ממון, ייפוי כוח מתמשך, חוזה, דיני עבודה, חברה או מקרקעין. אין באמור ייעוץ משפטי.',
  },
  {
    title: 'הצעת פגישת בית או זום',
    content_text:
      'נשמח לקבוע פגישה. מה נוח לך יותר — פגישת בית או פגישת זום? אם פגישת בית, באיזה אזור, ואילו ימים ושעות מתאימים? אם זום, נשלח קישור לקראת המועד.',
  },
  {
    title: 'בקשת מסמכים לקראת פגישה',
    content_text:
      'לקראת הפגישה נשמח לקבל מראש את המסמכים הרלוונטיים, למשל תעודת זהות, טיוטת הסכם, נסח או מסמכי חברה. אפשר לשלוח אותם כאן בוואטסאפ. אין בכך ייעוץ משפטי.',
  },
  {
    title: 'אישור קבלת פרטים',
    content_text:
      'תודה, הפרטים התקבלו. נחזור אליך לתיאום המשך. אם יש דחיפות מיוחדת, כתוב/י זאת כאן.',
  },
] as const

export interface StarterPackExisting {
  pipelineNames: string[]
  stageNames: string[]
  fieldNames: string[]
  tagNames: string[]
  quickReplyTitles: string[]
}

export interface StarterPackPlan {
  createPipeline: boolean
  stages: (typeof LAW_FIRM_STAGES)[number][]
  fields: (typeof LAW_FIRM_FIELDS)[number][]
  tags: (typeof LAW_FIRM_TAGS)[number][]
  quickReplies: (typeof LAW_FIRM_QUICK_REPLIES)[number][]
}

function missing<T extends { name?: string; field_name?: string; title?: string }>(
  wanted: readonly T[],
  existing: readonly string[],
  key: (item: T) => string,
): T[] {
  const have = new Set(existing.map((name) => name.trim()))
  return wanted.filter((item) => !have.has(key(item).trim()))
}

/**
 * What the starter pack still needs to insert. Matching is by the
 * Hebrew name, so a second click does not duplicate a pipeline, stage,
 * field, tag, or quick reply that is already there.
 */
export function planStarterPack(existing: StarterPackExisting): StarterPackPlan {
  const createPipeline = !existing.pipelineNames.some(
    (name) => name.trim() === LAW_FIRM_PIPELINE_NAME,
  )
  return {
    createPipeline,
    stages: createPipeline
      ? [...LAW_FIRM_STAGES]
      : missing(LAW_FIRM_STAGES, existing.stageNames, (stage) => stage.name),
    fields: missing(LAW_FIRM_FIELDS, existing.fieldNames, (field) => field.field_name),
    tags: missing(LAW_FIRM_TAGS, existing.tagNames, (tag) => tag.name),
    quickReplies: missing(
      LAW_FIRM_QUICK_REPLIES,
      existing.quickReplyTitles,
      (reply) => reply.title,
    ),
  }
}

export function starterPackCounts(plan: StarterPackPlan): { created: number; skipped: number } {
  const created =
    (plan.createPipeline ? 1 : 0) +
    plan.stages.length +
    plan.fields.length +
    plan.tags.length +
    plan.quickReplies.length
  const total =
    1 +
    LAW_FIRM_STAGES.length +
    LAW_FIRM_FIELDS.length +
    LAW_FIRM_TAGS.length +
    LAW_FIRM_QUICK_REPLIES.length
  return { created, skipped: total - created }
}
