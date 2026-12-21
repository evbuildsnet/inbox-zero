import {Fragment, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {
  Archive,
  Clock,
  ExternalLink,
  Flag,
  Inbox,
  Keyboard,
  ListFilter,
  LoaderCircle,
  Mail,
  PenLine,
  RefreshCw,
  Reply,
  Search,
  Settings,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import {keyOf, type Action, type Decision, type Message, type Row, type Snapshot} from '../shared.ts'
import {
  ACCOUNT_COLORS,
  SPLITS,
  cx,
  dateGroup,
  errorText,
  inSplit,
  loadSnoozed,
  refOf,
  saveSnoozed,
  shortDate,
  snoozeOptions,
  soonDate,
  type Scope,
  type Split,
} from './lib.ts'
import {AiConsent, Empty, Help, Mark, MessageRow, Palette, Reader, Sidebar, thin, type Command} from './ui.tsx'
import {useWarmBodies} from './bodies'
import './styles.css'

const PAGE = 60
const AI_BATCH = 25
const UNDO_MS = 4000
const REFRESH_MS = 60_000
const ALL: Scope = {box: 'inbox', account: null}

type Overlay = 'palette' | 'snooze' | 'help' | 'ai' | null

const tally = (rows: Row[]) =>
  rows.reduce<Record<string, number>>((n, r) => {
    n[r.accountId] = (n[r.accountId] ?? 0) + 1
    return n
  }, {})

function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const [stalled, setStalled] = useState(false)
  const [syncedAt, setSyncedAt] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [pending, setPending] = useState<Row[]>([])
  const [snoozed, setSnoozed] = useState(loadSnoozed)
  const [ai, setAi] = useState<Record<string, Decision>>({})
  const [batch, setBatch] = useState<Row[]>([])
  const [aiBusy, setAiBusy] = useState(false)
  const [scope, setScope] = useState(ALL)
  const [split, setSplit] = useState<Split>('all')
  const [query, setQuery] = useState('')
  const [focusKey, setFocusKey] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [toast, setToast] = useState<{text: string; error: boolean} | null>(null)

  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastIndex = useRef(0)
  const want = useRef(PAGE)
  const seq = useRef(0)
  const mutations = useRef(0)
  const attempt = useRef({at: 0, running: false})
  const loaded = useRef({limit: 0, count: 0})
  const timers = useRef(new Map<string, {row: Row; timer: ReturnType<typeof setTimeout>}>())

  const notify = (text: string, error = false) => setToast({text, error})

  // ── Loading ────────────────────────────────────────────────────────────────
  const load = useCallback(async (limit = want.current) => {
    want.current = limit
    if (attempt.current.running) return
    const id = ++seq.current
    const before = mutations.current
    attempt.current = {at: Date.now(), running: true}
    setBusy(true)
    setLoadError(null)
    try {
      const next = await window.mail.list(limit)
      if (id !== seq.current) return
      // A change went to Mail while this read was in flight, so it may be stale. Read again.
      if (before !== mutations.current) {
        attempt.current.running = false
        return void load()
      }
      const prev = loaded.current
      const count = next.messages.length
      // Mail says there is more but a larger page returned nothing new: stop asking until that changes.
      setStalled(was => (limit > prev.limit ? count <= prev.count : was && count === prev.count))
      loaded.current = {limit, count}
      const keys = new Set(next.messages.map(keyOf))
      setHidden(h => new Set([...h].filter(k => keys.has(k))))
      setSnap(next)
      setLoadError(null)
      setSyncedAt(Date.now())
    } catch (e) {
      if (id === seq.current) setLoadError(errorText(e))
    } finally {
      if (id === seq.current) {
        attempt.current.running = false
        setBusy(false)
      }
    }
  }, [])

  useEffect(() => {
    void load()
    const tick = () => {
      setNow(Date.now())
      const {at, running} = attempt.current
      if (!document.hidden && !running && loaded.current.limit && Date.now() - at >= REFRESH_MS) void load()
    }
    const timer = setInterval(tick, 20_000)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [load])

  // ── Derived view ───────────────────────────────────────────────────────────
  const accounts = snap?.accounts ?? []
  const demo = snap?.demo ?? false
  const colors = useMemo(
    () => Object.fromEntries(accounts.map((a, i) => [a.id, ACCOUNT_COLORS[i % ACCOUNT_COLORS.length]!])),
    [snap?.accounts],
  )
  const rows = useMemo(
    () =>
      (snap?.messages ?? [])
        .map(m => {
          const refined = ai[keyOf(m)]
          return refined && m.decision.source === 'rules' ? {...m, decision: refined} : m
        })
        .sort((a, b) => b.date - a.date),
    [snap, ai],
  )
  const isSnoozed = (r: Row) => (snoozed[keyOf(r)] ?? 0) > now
  const live = rows.filter(r => !hidden.has(keyOf(r)))
  const later = live.filter(isSnoozed)
  const inScope = (r: Row) => !scope.account || r.accountId === scope.account
  const scoped = (scope.box === 'snoozed' ? later : live.filter(r => !isSnoozed(r))).filter(inScope)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const visible = scoped.filter(r => {
    if (!inSplit(r, split)) return false
    if (!words.length) return true
    const text = (r.sender + ' ' + r.subject).toLowerCase()
    return words.every(w => text.includes(w))
  })
  const index = visible.findIndex(r => keyOf(r) === focusKey)
  const cur = visible[index]
  useWarmBodies(visible, index, reading)

  // Counts come from Mail's own totals, less what was archived or snoozed here.
  const have = tally(rows)
  const gone = tally(rows.filter(r => hidden.has(keyOf(r)) || isSnoozed(r)))
  const counts = Object.fromEntries(accounts.map(a => [a.id, Math.max(a.total, have[a.id] ?? 0) - (gone[a.id] ?? 0)]))
  const scopeAccounts = accounts.filter(a => !scope.account || a.id === scope.account)
  const moreCount =
    scope.box === 'inbox' ? scopeAccounts.reduce((n, a) => n + Math.max(0, a.total - (have[a.id] ?? 0)), 0) : 0
  const hasMore = moreCount > 0 && !stalled
  const errors = [...(loadError ? [loadError] : []), ...(snap?.errors ?? [])]
  const account = accounts.find(a => a.id === scope.account)
  const title = scope.box === 'snoozed' ? 'Snoozed' : (account?.name ?? 'All Inboxes')
  const titleCount = scope.box === 'snoozed' ? later.length : scopeAccounts.reduce((n, a) => n + (counts[a.id] ?? 0), 0)
  const unclassified = visible.filter(r => r.decision.source !== 'codex')
  const aiTargets = (unclassified.length ? unclassified : visible).slice(0, AI_BATCH)

  // Keep focus on a real row: when the focused one leaves, the next slides into its place.
  useEffect(() => {
    if (index >= 0) {
      lastIndex.current = index
      return
    }
    const next = visible[Math.min(lastIndex.current, visible.length - 1)]
    setFocusKey(next ? keyOf(next) : null)
    if (!next) setReading(false)
  })

  useEffect(() => {
    if (index <= 0) listRef.current?.scrollTo({top: 0})
    else listRef.current?.querySelector('.row.focused')?.scrollIntoView({block: 'nearest'})
  }, [focusKey])

  // Never show an empty inbox while Mail still holds messages we haven't loaded.
  const starved = !!snap && !busy && !loadError && hasMore && scope.box === 'inbox' && scoped.length === 0
  useEffect(() => {
    if (starved) void load(want.current + PAGE)
  }, [starved, load])

  useEffect(() => {
    if (snap && !snap.demo) saveSnoozed(snoozed)
  }, [snoozed, snap?.demo])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.error ? 7000 : 2600)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    // Archives still inside their undo window are sent rather than lost when the window closes.
    const flush = () => {
      for (const {row, timer} of timers.current.values()) {
        clearTimeout(timer)
        void window.mail.act(refOf(row), 'archive')
      }
      timers.current.clear()
    }
    // Keyboard-first: a clicked button must not hold focus and swallow the next Enter.
    const unfocus = () => {
      if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    }
    window.addEventListener('beforeunload', flush)
    window.addEventListener('click', unfocus)
    return () => {
      window.removeEventListener('beforeunload', flush)
      window.removeEventListener('click', unfocus)
    }
  }, [])

  // ── Actions ────────────────────────────────────────────────────────────────
  const patch = (row: Row, change: Partial<Pick<Message, 'read' | 'flagged'>>) =>
    setSnap(s => s && {...s, messages: s.messages.map(m => (keyOf(m) === keyOf(row) ? {...m, ...change} : m))})

  const act = async (row: Row, action: Action, change?: Partial<Pick<Message, 'read' | 'flagged'>>) => {
    mutations.current++
    if (change) patch(row, change)
    try {
      await window.mail.act(refOf(row), action)
    } catch (e) {
      if (change) patch(row, {read: row.read, flagged: row.flagged})
      notify(errorText(e), true)
    } finally {
      mutations.current++
    }
  }
  const toggleRead = (row: Row) => act(row, row.read ? 'unread' : 'read', {read: !row.read})
  const toggleFlag = (row: Row) => act(row, row.flagged ? 'unflag' : 'flag', {flagged: !row.flagged})

  const setHiddenKey = (key: string, on: boolean) =>
    setHidden(h => {
      const next = new Set(h)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })

  const commit = async (row: Row) => {
    const key = keyOf(row)
    timers.current.delete(key)
    setPending(p => p.filter(r => keyOf(r) !== key))
    mutations.current++
    try {
      await window.mail.act(refOf(row), 'archive')
    } catch (e) {
      setHiddenKey(key, false)
      notify(`Couldn’t archive “${row.subject}” — ${errorText(e)}`, true)
    } finally {
      mutations.current++
    }
  }
  const archive = (row: Row) => {
    const key = keyOf(row)
    setHiddenKey(key, true)
    setPending(p => [...p, row])
    timers.current.set(key, {row, timer: setTimeout(() => void commit(row), UNDO_MS)})
  }
  const lastPending = pending.at(-1)
  const undo = () => {
    if (!lastPending) return
    const key = keyOf(lastPending)
    clearTimeout(timers.current.get(key)?.timer)
    timers.current.delete(key)
    setPending(p => p.slice(0, -1))
    setHiddenKey(key, false)
    setFocusKey(key)
  }

  const snooze = (row: Row, until: number | null) => {
    setSnoozed(({[keyOf(row)]: _, ...rest}) => (until ? {...rest, [keyOf(row)]: until} : rest))
    notify(until ? `Snoozed until ${soonDate(until)}` : 'Back in your inbox')
  }
  const snoozeOrWake = (row: Row) => (isSnoozed(row) ? snooze(row, null) : setOverlay('snooze'))

  const compose = () => window.mail.compose(scope.account ?? undefined).catch((e: unknown) => notify(errorText(e), true))
  const openSettings = () => window.mail.settings().catch((e: unknown) => notify(errorText(e), true))
  const loadMore = () => void load(want.current + PAGE)

  const confirmAi = () => {
    if (!aiTargets.length || aiBusy) return
    setBatch(aiTargets)
    setOverlay('ai')
  }
  const runAi = async () => {
    setOverlay(null)
    if (!batch.length || aiBusy) return
    setAiBusy(true)
    try {
      const out = await window.mail.prioritize(batch.map(refOf))
      const refined = out.filter(r => r.decision.source === 'codex')
      setAi(a => ({...a, ...Object.fromEntries(refined.map(r => [keyOf(r), r.decision]))}))
      const high = refined.filter(r => r.decision.priority === 'high').length
      if (refined.length) notify(`AI prioritized ${refined.length} · ${high} important`)
      else notify('No AI result came back — kept the local rules.', true)
    } catch (e) {
      notify(`AI prioritization failed — ${errorText(e)}`, true)
    } finally {
      setAiBusy(false)
    }
  }

  // ── Navigation ─────────────────────────────────────────────────────────────
  const toTop = () => {
    lastIndex.current = 0
    setFocusKey(null)
  }
  const go = (next: Scope) => {
    setScope(next)
    setSplit('all')
    setReading(false)
    toTop()
  }
  const pickSplit = (next: Split) => {
    setSplit(next)
    toTop()
  }
  const move = (delta: number) => {
    const next = visible[Math.max(0, Math.min(visible.length - 1, Math.max(index, 0) + delta))]
    if (next) setFocusKey(keyOf(next))
  }
  const focusSearch = () => {
    setReading(false)
    searchRef.current?.select()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      if (e.repeat && e.target instanceof HTMLInputElement) return
      if (e.repeat && !['ArrowUp', 'ArrowDown', 'j', 'k', ' '].includes(e.key)) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key === 'k') {
        e.preventDefault()
        return setOverlay(o => (o === 'palette' ? null : 'palette'))
      }
      if (overlay) {
        if (e.key === 'Escape' || (overlay === 'help' && e.key === '?')) setOverlay(null)
        else if (overlay === 'ai' && e.key === 'Enter') void runAi()
        return
      }
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape') setQuery('')
        if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'ArrowDown') e.target.blur()
        return
      }
      if (mod && (e.key === 'r' || e.key === 'z')) {
        e.preventDefault()
        return e.key === 'r' ? void load() : undo()
      }
      if (mod || e.altKey) return
      if (/^\d$/.test(e.key)) {
        const target = accounts[Number(e.key) - 1]
        if (e.key === '0') go(ALL)
        else if (target) go({box: 'inbox', account: target.id})
        return
      }
      const keys: Record<string, () => unknown> = {
        j: () => move(1),
        ArrowDown: () => move(1),
        k: () => move(-1),
        ArrowUp: () => move(-1),
        Enter: () => cur && setReading(true),
        Escape: () => (reading ? setReading(false) : setQuery('')),
        e: () => cur && archive(cur),
        z: undo,
        u: () => cur && toggleRead(cur),
        f: () => cur && toggleFlag(cur),
        h: () => cur && snoozeOrWake(cur),
        r: () => cur && act(cur, 'reply'),
        o: () => cur && act(cur, 'open'),
        c: compose,
        '/': focusSearch,
        '?': () => setOverlay('help'),
        Tab: () => {
          if (reading || scope.box !== 'inbox') return
          const at = SPLITS.findIndex(s => s.id === split) + (e.shiftKey ? -1 : 1)
          pickSplit(SPLITS[(at + SPLITS.length) % SPLITS.length]!.id)
        },
        ' ': () =>
          reading &&
          document.querySelector('.reader-scroll')?.scrollBy({top: (e.shiftKey ? -0.75 : 0.75) * innerHeight, behavior: 'smooth'}),
      }
      if (!Object.hasOwn(keys, e.key)) return
      e.preventDefault()
      keys[e.key]?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onListClick = (e: MouseEvent) => {
    if (!(e.target instanceof Element)) return
    const key = e.target.closest<HTMLElement>('[data-key]')?.dataset.key
    const at = visible.findIndex(r => keyOf(r) === key)
    const row = visible[at]
    if (!row) return
    lastIndex.current = at
    setFocusKey(keyOf(row))
    const action = e.target.closest<HTMLElement>('[data-act]')?.dataset.act
    if (action === 'archive') archive(row)
    else if (action === 'snooze') snoozeOrWake(row)
    else if (action === 'flag') void toggleFlag(row)
    else if (action === 'read') void toggleRead(row)
    else setReading(true)
  }

  // ── Commands ───────────────────────────────────────────────────────────────
  const commands = (): Command[] => [
    ...(cur
      ? [
          {icon: Mail, label: 'Open message', keys: '↵', run: () => setReading(true)},
          {icon: Archive, label: 'Archive', keys: 'E', run: () => archive(cur)},
          {icon: Clock, label: isSnoozed(cur) ? 'Move back to inbox' : 'Snooze…', keys: 'H', run: () => snoozeOrWake(cur)},
          {icon: Mail, label: cur.read ? 'Mark as unread' : 'Mark as read', keys: 'U', run: () => void toggleRead(cur)},
          {icon: Flag, label: cur.flagged ? 'Remove flag' : 'Flag', keys: 'F', run: () => void toggleFlag(cur)},
          {icon: Reply, label: 'Reply in Mail', keys: 'R', run: () => void act(cur, 'reply')},
          {icon: ExternalLink, label: 'Open in Mail', keys: 'O', run: () => void act(cur, 'open')},
        ]
      : []),
    {icon: PenLine, label: 'Compose new message', keys: 'C', run: compose},
    {icon: Search, label: 'Search loaded mail', keys: '/', run: focusSearch},
    ...(aiTargets.length ? [{icon: Sparkles, label: 'Prioritize with AI…', hint: 'asks first', run: confirmAi}] : []),
    {icon: RefreshCw, label: 'Refresh from Mail', keys: '⌘R', run: () => void load()},
    ...(hasMore ? [{icon: Inbox, label: 'Load more messages', hint: `${moreCount.toLocaleString()} in Mail`, run: loadMore}] : []),
    {icon: Inbox, label: 'Go to All Inboxes', keys: '0', run: () => go(ALL)},
    ...accounts.map((a, i) => ({
      icon: Inbox,
      label: `Go to ${a.name || a.email}`,
      hint: a.name ? a.email : undefined,
      keys: i < 9 ? String(i + 1) : undefined,
      run: () => go({box: 'inbox', account: a.id}),
    })),
    {icon: Clock, label: 'Go to Snoozed', run: () => go({box: 'snoozed', account: null})},
    ...(scope.box === 'inbox'
      ? SPLITS.map(s => ({icon: ListFilter, label: `Show ${s.label.toLowerCase()} mail`, run: () => pickSplit(s.id)}))
      : []),
    {icon: Keyboard, label: 'Keyboard shortcuts', keys: '?', run: () => setOverlay('help')},
    {icon: Settings, label: 'Open Automation settings', run: openSettings},
  ]
  const snoozeCommands = (): Command[] =>
    snoozeOptions(now).map(o => ({icon: Clock, label: o.label, hint: soonDate(o.until), run: () => cur && snooze(cur, o.until)}))

  // ── Render ─────────────────────────────────────────────────────────────────
  const more = hasMore && (
    <button className="btn outline" onClick={loadMore} disabled={busy}>
      {busy ? 'Loading…' : `Load more · ${moreCount.toLocaleString()} in Mail`}
    </button>
  )
  const retry = (
    <button className="btn outline" onClick={() => void load()} disabled={busy}>
      {busy ? 'Checking…' : 'Try again'}
    </button>
  )
  const settings = (
    <button className="btn" onClick={openSettings}>
      Automation settings
    </button>
  )
  const quiet = (Icon: typeof Search) => <Icon size={22} strokeWidth={1.4} />

  const empty = (): ReactNode => {
    if (!accounts.length && !errors.length)
      return <Empty art={quiet(Inbox)} title="No enabled Mail accounts" sub="Turn on Mail for an account in System Settings → Internet Accounts, then refresh.">{retry}</Empty>
    if (words.length)
      return (
        <Empty art={quiet(Search)} title={`No matches for “${query.trim()}”`} sub={`Searched ${scoped.length.toLocaleString()} loaded messages.`}>
          {more}
        </Empty>
      )
    if (scope.box === 'snoozed') return <Empty art={quiet(Clock)} title="Nothing snoozed" sub="Press H on a message to hide it until later." />
    if (scoped.length)
      return (
        <Empty
          art={quiet(ListFilter)}
          title={`No ${SPLITS.find(s => s.id === split)?.label.toLowerCase()} mail`}
          sub={`Among ${scoped.length.toLocaleString()} loaded messages.`}
        >
          {more}
        </Empty>
      )
    if (hasMore) return <Empty art={<LoaderCircle className="spin" size={22} strokeWidth={1.4} />} title="Loading more from Mail…" />
    if (errors.length)
      return (
        <Empty art={quiet(TriangleAlert)} title="Can’t confirm your inbox is empty" sub={errors[0]}>
          {retry}
          {settings}
        </Empty>
      )
    if (moreCount > 0)
      return (
        <Empty art={quiet(Inbox)} title="Nothing more would load" sub={`Mail reports ${moreCount.toLocaleString()} more messages here.`}>
          {retry}
        </Empty>
      )
    return (
      <Empty
        art={<Mark size={52} />}
        title="Inbox zero"
        sub={later.length ? `Nothing left to triage. ${later.length} snoozed for later.` : 'Nothing left to triage.'}
      />
    )
  }

  const showTag = split === 'all' || split === 'high'
  const list = !snap ? (
    loadError ? (
      <Empty art={quiet(TriangleAlert)} title="Can’t reach Mail" sub={loadError}>
        {retry}
        {settings}
      </Empty>
    ) : (
      <div className="skeleton">
        <p className="connect-note">Connecting to Apple Mail… Allow Inbox Zero to control Mail if macOS asks.</p>
        {Array.from({length: 9}, (_, i) => (
          <i key={i} />
        ))}
      </div>
    )
  ) : visible.length ? (
    <>
      {visible.map((row, i) => {
        const prev = visible[i - 1]
        const group = scope.box === 'inbox' ? dateGroup(row.date, now) : 'Snoozed'
        const until = snoozed[keyOf(row)]
        return (
          <Fragment key={keyOf(row)}>
            {(!prev || (scope.box === 'inbox' && dateGroup(prev.date, now) !== group)) && <div className="group">{group}</div>}
            <MessageRow
              row={row}
              focused={i === index}
              when={scope.box === 'snoozed' && until ? `until ${soonDate(until)}` : shortDate(row.date, now)}
              tag={showTag ? row.decision.category : undefined}
              color={accounts.length > 1 && !scope.account ? colors[row.accountId] : undefined}
              accountName={accounts.find(a => a.id === row.accountId)?.name}
              snoozed={scope.box === 'snoozed'}
            />
          </Fragment>
        )
      })}
      {hasMore && (
        <button className="more" onClick={loadMore} disabled={busy}>
          {busy ? 'Loading…' : 'Load more'}
          <span>{moreCount.toLocaleString()} more in Mail</span>
        </button>
      )}
    </>
  ) : (
    empty()
  )

  const hint = (key: string, label: string) => (
    <span>
      <kbd>{key}</kbd>
      {label}
    </span>
  )
  const status = loadError ? 'Mail unreachable' : busy ? 'Syncing…' : syncedAt ? `Updated ${shortDate(syncedAt, now)}` : ''
  const curAccount = cur && accounts.find(a => a.id === cur.accountId)

  return (
    <div className="app">
      <Sidebar
        accounts={accounts}
        colors={colors}
        counts={counts}
        snoozed={later.length}
        scope={scope}
        demo={demo}
        status={status}
        busy={busy}
        onGo={go}
        onRefresh={() => void load()}
        onHelp={() => setOverlay('help')}
        onPalette={() => setOverlay('palette')}
      />
      <main className="main">
        <header className="bar">
          <h1 className="title">{title}</h1>
          {titleCount > 0 && <span className="title-count">{titleCount.toLocaleString()}</span>}
          <div className="spacer" />
          <label className="search">
            <Search {...thin} size={14} />
            <input
              ref={searchRef}
              value={query}
              placeholder="Search"
              spellCheck={false}
              onChange={e => {
                setQuery(e.target.value)
                toTop()
              }}
            />
            <kbd>/</kbd>
          </label>
          <button
            className="btn"
            disabled={!aiTargets.length || aiBusy}
            title="Rank loaded messages with AI. Asks before anything is sent."
            onClick={confirmAi}
          >
            {aiBusy ? <LoaderCircle {...thin} className="spin" /> : <Sparkles {...thin} className="accent" />}
            {aiBusy ? 'Prioritizing…' : 'Prioritize'}
          </button>
          <button className="btn" title="Compose in Mail (C)" onClick={compose}>
            <PenLine {...thin} />
            Compose
          </button>
        </header>
        {scope.box === 'inbox' && (
          <div className="tabs">
            {SPLITS.map(s => {
              const count = scoped.filter(r => inSplit(r, s.id)).length
              return (
                <button key={s.id} className={cx('tab', s.id === split && 'active')} onClick={() => pickSplit(s.id)}>
                  {s.label}
                  {count > 0 && <span>{count}</span>}
                </button>
              )
            })}
            <span className="tabs-hint">
              <kbd>tab</kbd>
            </span>
          </div>
        )}
        {snap && errors.length > 0 && (
          <div className="banner" title={errors.join('\n')}>
            <TriangleAlert {...thin} />
            <span>
              {errors[0]}
              {errors.length > 1 && ` (+${errors.length - 1} more)`}
            </span>
            <button className="link" onClick={() => void load()}>
              Retry
            </button>
            <button className="link" onClick={openSettings}>
              Settings
            </button>
          </div>
        )}
        <div className="list" ref={listRef} role="listbox" inert={reading} onClick={onListClick}>
          {list}
        </div>
        <footer className="hints">
          {hint('J K', 'move')}
          {hint('↵', 'open')}
          {hint('E', 'archive')}
          {hint('H', 'snooze')}
          {hint('U', 'read')}
          {hint('F', 'flag')}
          <div className="spacer" />
          {hint('⌘K', 'commands')}
          {hint('?', 'shortcuts')}
        </footer>
        {reading && cur && (
          <Reader
            row={cur}
            account={curAccount}
            color={colors[cur.accountId]}
            back={title}
            position={`${index + 1} of ${visible.length}`}
            snoozedUntil={isSnoozed(cur) ? snoozed[keyOf(cur)] : undefined}
            now={now}
            onBack={() => setReading(false)}
            onMove={move}
            onArchive={() => archive(cur)}
            onSnooze={() => snoozeOrWake(cur)}
            onFlag={() => void toggleFlag(cur)}
            onRead={() => void toggleRead(cur)}
            onReply={() => void act(cur, 'reply')}
            onOpen={() => void act(cur, 'open')}
          />
        )}
        <div className="toasts">
          {toast && <div className={cx('toast', toast.error && 'error')}>{toast.text}</div>}
          {lastPending && (
            <div className="toast" key={keyOf(lastPending)}>
              <span>{pending.length > 1 ? `${pending.length} archived` : 'Archived'}</span>
              <em>{lastPending.subject || '(no subject)'}</em>
              <button onClick={undo}>
                Undo <kbd>Z</kbd>
              </button>
              <i className="fuse" style={{animationDuration: UNDO_MS + 'ms'}} />
            </div>
          )}
        </div>
      </main>
      {overlay === 'palette' && <Palette key="palette" commands={commands()} placeholder="Type a command…" onClose={() => setOverlay(null)} />}
      {overlay === 'snooze' && <Palette key="snooze" commands={snoozeCommands()} placeholder="Snooze until…" onClose={() => setOverlay(null)} />}
      {overlay === 'help' && <Help onClose={() => setOverlay(null)} />}
      {overlay === 'ai' && <AiConsent count={batch.length} onCancel={() => setOverlay(null)} onConfirm={() => void runAi()} />}
    </div>
  )
}

const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
