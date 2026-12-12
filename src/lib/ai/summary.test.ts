import { describe, expect, it } from 'vitest'
import { parseConversationSummary } from './summary'

describe('parseConversationSummary', () => {
  it('reads a fenced Hebrew JSON summary', () => {
    const raw = [
      '```json',
      '{"practice_area":"צוואה","issue":"עדכון צוואה","meeting_preference":"פגישת בית","urgency":"השבוע","missing_details":"כתובת"}',
      '```',
    ].join('\n')
    expect(parseConversationSummary(raw)).toEqual({
      practice_area: 'צוואה',
      issue: 'עדכון צוואה',
      meeting_preference: 'פגישת בית',
      urgency: 'השבוע',
      missing_details: 'כתובת',
    })
  })

  it('returns null when the model did not produce the fields', () => {
    expect(parseConversationSummary('אין לי סיכום')).toBeNull()
    expect(parseConversationSummary('{"practice_area":"","issue":""}')).toBeNull()
  })
})
