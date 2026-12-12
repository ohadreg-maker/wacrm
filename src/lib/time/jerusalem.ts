export const JERUSALEM_TZ = 'Asia/Jerusalem'

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

interface ClockParts {
  year: string
  month: string
  day: string
  hour: string
  minute: string
  second: string
}

function pad(value: string): string {
  return value.padStart(2, '0')
}

/** Wall-clock parts of an instant in Asia/Jerusalem. */
export function jerusalemParts(date: Date): ClockParts {
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: JERUSALEM_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const picked: Record<string, string> = {}
  for (const part of formatted) {
    if (part.type !== 'literal') picked[part.type] = part.value
  }
  const hour = picked.hour === '24' ? '00' : picked.hour
  return {
    year: picked.year,
    month: pad(picked.month),
    day: pad(picked.day),
    hour: pad(hour),
    minute: pad(picked.minute),
    second: pad(picked.second),
  }
}

/** Offset of Asia/Jerusalem at `date`, in minutes east of UTC. */
export function jerusalemOffsetMinutes(date: Date): number {
  const parts = jerusalemParts(date)
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  return Math.round((asUtc - date.getTime()) / 60000)
}

/** `+0200` / `+0300` for the Israel offset at `date`. */
export function jerusalemOffsetLabel(date: Date): string {
  const minutes = jerusalemOffsetMinutes(date)
  const sign = minutes >= 0 ? '+' : '-'
  const abs = Math.abs(minutes)
  const hours = String(Math.floor(abs / 60)).padStart(2, '0')
  const mins = String(abs % 60).padStart(2, '0')
  return `${sign}${hours}${mins}`
}

/** `YYYY-MM-DDTHH:mm` in Asia/Jerusalem, for a datetime-local input. */
export function utcToJerusalemWall(date: Date): string {
  const parts = jerusalemParts(date)
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

/**
 * Interpret a datetime-local value as Asia/Jerusalem wall time and
 * return the UTC instant. Null when the value is not a real clock time
 * (including the missing hour when Israel springs forward).
 */
export function jerusalemWallToUtc(wall: string): Date | null {
  const match = WALL.exec(wall.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null
  }
  const guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
  let result = new Date(guess.getTime() - jerusalemOffsetMinutes(guess) * 60000)
  const second = jerusalemOffsetMinutes(result)
  result = new Date(guess.getTime() - second * 60000)
  if (utcToJerusalemWall(result) !== wall.trim()) return null
  return result
}

export function formatJerusalem(iso: string, locale: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat(locale === 'he' ? 'he-IL' : 'en-GB', {
    timeZone: JERUSALEM_TZ,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
