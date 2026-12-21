import type {Decision, Ref, Row} from '../shared.ts'

export type Scope = {box: 'inbox' | 'snoozed'; account: string | null}
export type Split = 'all' | 'high' | Decision['category']

export const SPLITS: readonly {id: Split; label: string}[] = [
  {id: 'all', label: 'All'},
  {id: 'high', label: 'Important'},
  {id: 'People', label: 'People'},
  {id: 'Updates', label: 'Updates'},
  {id: 'Newsletters', label: 'Newsletters'},
  {id: 'Receipts', label: 'Receipts'},
]

export const inSplit = (row: Row, split: Split) =>
  split === 'all' || (split === 'high' ? row.decision.priority === 'high' : row.decision.category === split)

export const ACCOUNT_COLORS = [
  'var(--accent)', 'light-dark(#b4533a, #f59578)', 'light-dark(#2f7d6b, #6ed2bb)',
  'light-dark(#a67a1c, #f2c267)', 'light-dark(#8b3f7f, #e090d8)', 'light-dark(#3f73a8, #83bbf2)',
  'light-dark(#6d7a2c, #b8cc69)', 'light-dark(#b0486a, #ff95b7)', 'light-dark(#6b675f, #c7beb3)',
]

export const refOf = ({accountId, id}: Ref): Ref => ({accountId, id})
export const errorText = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : String(e))
export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')

export function parseSender(raw: string) {
  const match = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
  const email = match?.[2] ?? (raw.includes('@') ? raw.trim() : '')
  const name = match?.[1]?.trim() || email.split('@')[0] || raw.trim() || 'Unknown sender'
  return {name, email}
}

export const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => [...word][0]?.toUpperCase())
    .join('')

const DAY = 864e5
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)
const time = new Intl.DateTimeFormat(undefined, {hour: 'numeric', minute: '2-digit'})
const day = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'})
const dayYear = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', year: 'numeric'})
const weekdayTime = new Intl.DateTimeFormat(undefined, {weekday: 'short', hour: 'numeric', minute: '2-digit'})
const full = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export function shortDate(t: number, now: number) {
  if (t >= startOfDay(now) && t < startOfDay(now) + DAY) return time.format(t)
  return new Date(t).getFullYear() === new Date(now).getFullYear() ? day.format(t) : dayYear.format(t)
}
export const fullDate = (t: number) => full.format(t)
export const soonDate = (t: number) => weekdayTime.format(t)

export function dateGroup(t: number, now: number) {
  const today = startOfDay(now)
  if (t >= today) return 'Today'
  if (t >= today - DAY) return 'Yesterday'
  return t >= today - 6 * DAY ? 'This week' : 'Earlier'
}

export function snoozeOptions(now: number) {
  const at = (days: number, hour: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() + days)
    return d.setHours(hour, 0, 0, 0)
  }
  const toMonday = (8 - new Date(now).getDay()) % 7 || 7
  return [
    {label: 'In 3 hours', until: now + 3 * 36e5},
    {label: 'Tomorrow morning', until: at(1, 8)},
    {label: 'Next week', until: at(toMonday, 8)},
  ]
}

// Snoozes are local to this Mac: Mail has no such concept, so nothing is written back.
const SNOOZE_KEY = 'inbox-zero.snoozed'
export function loadSnoozed(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SNOOZE_KEY) ?? '{}')
    if (!raw || typeof raw !== 'object') return {}
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > Date.now()),
    )
  } catch {
    return {}
  }
}
export function saveSnoozed(snoozed: Record<string, number>) {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(snoozed))
  } catch {
    // Storage unavailable: snoozes last for this session only.
  }
}
