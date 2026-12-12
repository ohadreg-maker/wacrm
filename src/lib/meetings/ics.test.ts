import { describe, expect, it } from 'vitest'
import { buildMeetingIcs } from './ics'

describe('buildMeetingIcs', () => {
  it('stamps a winter home visit in Asia/Jerusalem at UTC+2', () => {
    const ics = buildMeetingIcs({
      id: 'meet-1',
      title: 'פגישת בית, צוואה',
      startsAt: new Date('2026-12-15T08:30:00.000Z'),
      endsAt: new Date('2026-12-15T09:30:00.000Z'),
      meetingType: 'home_visit',
      location: 'רחוב הרצל 1, תל אביב',
      zoomUrl: null,
      notes: 'להביא תעודת זהות',
      contactName: 'דנה לוי',
    })
    expect(ics).toContain('TZID:Asia/Jerusalem')
    expect(ics).toContain('TZOFFSETTO:+0200')
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20261215T103000')
    expect(ics).toContain('DTEND;TZID=Asia/Jerusalem:20261215T113000')
    expect(ics).toContain('SUMMARY:פגישת בית\\, צוואה')
    expect(ics).toContain('LOCATION:רחוב הרצל 1\\, תל אביב')
    expect(ics.endsWith('\r\n')).toBe(true)
  })

  it('uses the summer offset and puts the Zoom link on URL', () => {
    const ics = buildMeetingIcs({
      id: 'meet-2',
      title: 'Zoom',
      startsAt: new Date('2026-07-15T07:00:00.000Z'),
      endsAt: new Date('2026-07-15T08:00:00.000Z'),
      meetingType: 'zoom',
      location: null,
      zoomUrl: 'https://zoom.us/j/123',
      notes: null,
      contactName: null,
    })
    expect(ics).toContain('TZOFFSETTO:+0300')
    expect(ics).toContain('DTSTART;TZID=Asia/Jerusalem:20260715T100000')
    expect(ics).toContain('URL:https://zoom.us/j/123')
  })
})
