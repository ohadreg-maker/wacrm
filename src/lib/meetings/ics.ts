import { jerusalemOffsetLabel, jerusalemParts } from '@/lib/time/jerusalem'

export type MeetingType = 'home_visit' | 'zoom' | 'office'

export interface IcsMeeting {
  id: string
  title: string
  startsAt: Date
  endsAt: Date
  meetingType: MeetingType
  location: string | null
  zoomUrl: string | null
  notes: string | null
  contactName: string | null
}

function icsEscape(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\n|\r/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
}

function icsUtc(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

function icsWall(date: Date): string {
  const parts = jerusalemParts(date)
  return `${parts.year}${parts.month}${parts.day}T${parts.hour}${parts.minute}${parts.second}`
}

function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const chunks: string[] = []
  let start = 0
  let width = 75
  while (start < bytes.length) {
    let end = Math.min(start + width, bytes.length)
    while (end > start && (bytes[end] & 0xc0) === 0x80) end -= 1
    if (end === start) end = Math.min(start + width, bytes.length)
    chunks.push(bytes.subarray(start, end).toString('utf8'))
    start = end
    width = 74
  }
  return chunks.map((chunk, index) => (index === 0 ? chunk : ` ${chunk}`)).join('\r\n')
}

/**
 * A single-event calendar file Outlook and Microsoft 365 can import.
 * The event is stamped in Asia/Jerusalem with the offset that applies
 * on that date, so a winter home visit and a summer Zoom keep the
 * wall time the lawyer picked.
 */
export function buildMeetingIcs(meeting: IcsMeeting): string {
  const offset = jerusalemOffsetLabel(meeting.startsAt)
  const tzName = offset === '+0300' ? 'IDT' : 'IST'
  const where =
    meeting.meetingType === 'zoom'
      ? meeting.zoomUrl || meeting.location
      : meeting.location
  const description = [
    meeting.contactName ? `Contact: ${meeting.contactName}` : null,
    `Type: ${meeting.meetingType}`,
    meeting.notes,
  ]
    .filter(Boolean)
    .join('\n')

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aharoni and Aharoni//WA CRM//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Jerusalem',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    `TZOFFSETFROM:${offset}`,
    `TZOFFSETTO:${offset}`,
    `TZNAME:${tzName}`,
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:${meeting.id}@wacrm`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART;TZID=Asia/Jerusalem:${icsWall(meeting.startsAt)}`,
    `DTEND;TZID=Asia/Jerusalem:${icsWall(meeting.endsAt)}`,
    `SUMMARY:${icsEscape(meeting.title)}`,
  ]
  if (where) lines.push(`LOCATION:${icsEscape(where)}`)
  if (meeting.meetingType === 'zoom' && meeting.zoomUrl) {
    lines.push(`URL:${icsEscape(meeting.zoomUrl)}`)
  }
  if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`)
  lines.push('END:VEVENT', 'END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
