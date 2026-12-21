import { useEffect, useRef, useState } from 'react'
import { keyOf, type Row } from '../shared'
import { errorText, refOf } from './lib'

export type BodyBlock = { quote: boolean; text: string }
type ParsedBody = { blocks: BodyBlock[]; bytes: number }

/** Preparse untrusted mail text into quote/paragraph blocks once on cache insertion. */
function parseBody(text: string): ParsedBody {
  const clean = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (!clean) return { blocks: [], bytes: 0 }
  const grouped: { quote: boolean; lines: string[] }[] = []
  for (const line of clean.split('\n')) {
    const quote = line.startsWith('>')
    const last = grouped.at(-1)
    const content = quote ? line.replace(/^>\s?/, '') : line
    if (last?.quote === quote) last.lines.push(content)
    else grouped.push({ quote, lines: [content] })
  }
  let bytes = 0
  const blocks = grouped.map(({ quote, lines }) => {
    const joined = lines.join('\n')
    bytes += joined.length * 2 + 32
    return { quote, text: joined }
  })
  return { blocks, bytes }
}

// Render from memory during render itself. No effect or IPC round trip on a hit.
const cache = new Map<string, ParsedBody>()
const cacheKey = (row: Row) => keyOf(row) + '/' + row.date
const byteLimit = 12 * 1024 * 1024
let bytes = 0
function remember(key: string, text: string) {
  const body = parseBody(text)
  if (body.bytes > byteLimit) return body
  bytes -= cache.get(key)?.bytes ?? 0
  cache.delete(key)
  cache.set(key, body)
  bytes += body.bytes
  while (cache.size > 120 || bytes > byteLimit) {
    const oldest = cache.keys().next().value!
    bytes -= cache.get(oldest)!.bytes
    cache.delete(oldest)
  }
  return body
}

// There is only one reader. Keep the current read independent of the two small
// lookahead batches. Rapid navigation replaces queued work instead of appending.
let foreground: { key: string; request: Promise<ParsedBody> } | undefined
let queued: Row[] = []
let workers = 0
const inBatch = new Map<string, Promise<void>>()
const skipped = new Set<string>()

async function warm(batch: Row[]) {
  try {
    const results = await window.mail.warm(batch.map(refOf))
    for (const row of batch) {
      const entry = results.find((e) => keyOf(e.ref) === keyOf(row))
      if (entry) remember(cacheKey(row), entry.text)
      else skipped.add(cacheKey(row))
    }
    if (skipped.size > 120) skipped.clear()
  } catch {
    // Speculation is optional. A foreground read will surface real errors.
  } finally {
    for (const row of batch) inBatch.delete(cacheKey(row))
    workers--
    prefetch()
  }
}

function prefetch() {
  while (workers < 2 && queued.length) {
    const batch = queued
      .splice(0, 3)
      .filter(
        (row) =>
          !cache.has(cacheKey(row)) && !inBatch.has(cacheKey(row)) && foreground?.key !== cacheKey(row),
      )
    if (!batch.length) continue
    workers++
    const request = warm(batch)
    for (const row of batch) inBatch.set(cacheKey(row), request)
  }
}

export function useWarmBodies(visible: Row[], index: number, reading: boolean) {
  const last = useRef(0)
  const anchor = Math.max(index, 0)
  const dir = useRef(1)
  const direction = anchor === 0 ? 1 : Math.sign(anchor - last.current) || dir.current
  const targets: Row[] = []
  // Read ahead while the user is still choosing, then follow their direction.
  for (const offset of [0, 1, 2, -1, 3, 4, -2, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const row = visible[anchor + direction * offset]
    if (row && (!reading || offset !== 0)) targets.push(row)
  }
  const signature = targets.map(cacheKey).join(',')
  useEffect(() => {
    last.current = anchor
    dir.current = direction
    queued = targets.filter(
      (row) => !cache.has(cacheKey(row)) && !skipped.has(cacheKey(row)) && !inBatch.has(cacheKey(row)),
    )
    prefetch()
    return () => {
      queued = []
    }
  }, [signature])
}

export function useBody(row: Row) {
  const key = cacheKey(row)
  const [state, setState] = useState<{ key: string; body?: ParsedBody; error?: string }>()
  const [attempt, retry] = useState(0)
  const rendered = cache.get(key)
  useEffect(() => {
    let active = true
    async function read() {
      try {
        const pending = inBatch.get(key)
        if (pending) await pending
        if (!cache.has(key) && foreground) await foreground.request.catch(() => {})
        if (!active) return
        const hit = cache.get(key)
        if (hit) {
          cache.delete(key)
          cache.set(key, hit)
          if (hit !== rendered) setState({ key, body: hit })
          return
        }
        const request = window.mail.body(refOf(row)).then((text) => remember(key, text))
        foreground = { key, request }
        try {
          const body = await request
          if (active) setState({ key, body })
        } finally {
          foreground = undefined
        }
      } catch (e) {
        if (active) setState({ key, error: errorText(e) })
      }
    }
    void read()
    return () => {
      active = false
    }
  }, [key, attempt])
  const current = state?.key === key ? state : undefined
  return {
    blocks: (rendered ?? current?.body)?.blocks,
    error: current?.error,
    retry: () => {
      setState(undefined)
      retry((n) => n + 1)
    },
  }
}
