import { describe, expect, it } from 'vitest'
import { messageSearchPattern } from './message-search'

describe('messageSearchPattern', () => {
  it('wraps a normal query as a contains pattern', () => {
    expect(messageSearchPattern('  צוואה  ')).toBe('%צוואה%')
  })

  it('drops LIKE wildcards so a query cannot broaden the match', () => {
    expect(messageSearchPattern('%_')).toBeNull()
    expect(messageSearchPattern('a%b_c')).toBe('%a b c%')
  })

  it('ignores a one-character query', () => {
    expect(messageSearchPattern('a')).toBeNull()
  })
})
