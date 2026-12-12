export interface ConversationSummary {
  practice_area: string
  issue: string
  meeting_preference: string
  urgency: string
  missing_details: string
}

const FIELDS = [
  'practice_area',
  'issue',
  'meeting_preference',
  'urgency',
  'missing_details',
] as const

export const CONVERSATION_SUMMARY_PROMPT = `אתה עוזר פנימי של משרד עורכי הדין אהרוני ואהרוני. סכם את שיחת הוואטסאפ עבור עורך הדין, בעברית, בקצרה, ובלי ייעוץ משפטי.

החזר JSON בלבד, בלי טקסט מסביב, במבנה הזה:
{
  "practice_area": "תחום משפטי משוער, או לא צוין",
  "issue": "עיקר הפנייה במשפט או שניים",
  "meeting_preference": "פגישת בית, זום, משרד, או לא צוין",
  "urgency": "דחיפות כפי שעולה מהשיחה, או לא צוין",
  "missing_details": "פרטים שחסרים כדי לתאם המשך, או אין"
}

שורות שמתחילות ב-[voice] הן תמלול של הודעה קולית ויש לכלול אותן בסיכום. אל תמציא עובדות שלא נאמרו.`

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function parseConversationSummary(raw: string): ConversationSummary | null {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const value = JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>
    const summary = {} as ConversationSummary
    for (const field of FIELDS) summary[field] = asText(value[field])
    if (FIELDS.every((field) => summary[field] === '')) return null
    return summary
  } catch {
    return null
  }
}

export function serializeConversationSummary(summary: ConversationSummary): string {
  return JSON.stringify(summary)
}
