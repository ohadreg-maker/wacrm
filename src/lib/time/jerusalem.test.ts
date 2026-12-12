import { describe, expect, it } from 'vitest'
import { jerusalemOffsetMinutes, jerusalemWallToUtc, utcToJerusalemWall } from './jerusalem'

describe('Asia/Jerusalem clock', () => {
  it('converts a winter wall time to UTC+2', () => {
    const instant = jerusalemWallToUtc('2026-12-15T10:30')
    expect(instant?.toISOString()).toBe('2026-12-15T08:30:00.000Z')
    expect(instant && jerusalemOffsetMinutes(instant)).toBe(120)
    expect(instant && utcToJerusalemWall(instant)).toBe('2026-12-15T10:30')
  })

  it('converts a summer wall time to UTC+3', () => {
    const instant = jerusalemWallToUtc('2026-07-15T10:00')
    expect(instant?.toISOString()).toBe('2026-07-15T07:00:00.000Z')
    expect(instant && jerusalemOffsetMinutes(instant)).toBe(180)
  })

  it('rejects a value that is not a clock time', () => {
    expect(jerusalemWallToUtc('tomorrow')).toBeNull()
    expect(jerusalemWallToUtc('2026-13-01T10:00')).toBeNull()
  })
})
