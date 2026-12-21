import {memo, useEffect, useState, type ReactNode} from 'react'
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ChevronsUp,
  Clock,
  Command as CommandIcon,
  ExternalLink,
  Flag,
  Inbox,
  Keyboard,
  Mail,
  MailOpen,
  RefreshCw,
  Reply,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import {keyOf, type Account, type Row} from '../shared.ts'
import {cx, fullDate, initials, parseSender, shortDate, soonDate, type Scope} from './lib.ts'
import {useBody, type BodyBlock} from './bodies.ts'

export const thin = {size: 15, strokeWidth: 1.6} as const

/** A zero with a check leaving through it. */
export const Mark = ({size = 22}: {size?: number}) => (
  <svg className="mark" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
    <rect width="24" height="24" rx="6.5" fill="var(--primary)" />
    <g stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.41 10.55A5.6 5.6 0 1 1 14.37 6.92" opacity=".55" />
      <path d="M9.1 12.2l2.3 2.3 6.6-7.7" />
    </g>
  </svg>
)

export function Sidebar(p: {
  accounts: Account[]
  colors: Record<string, string>
  counts: Record<string, number>
  snoozed: number
  scope: Scope
  demo: boolean
  status: string
  busy: boolean
  onGo(scope: Scope): void
  onRefresh(): void
  onHelp(): void
  onPalette(): void
}) {
  const item = (active: boolean, scope: Scope, lead: ReactNode, label: string, count: number, title?: string) => (
    <button key={label + title} className={cx('nav-item', active && 'active')} title={title} onClick={() => p.onGo(scope)}>
      {lead}
      <span className="nav-label">{label}</span>
      {count > 0 && <span className="nav-count">{count.toLocaleString()}</span>}
    </button>
  )
  const inbox = p.scope.box === 'inbox'
  const total = p.accounts.reduce((n, a) => n + (p.counts[a.id] ?? 0), 0)
  return (
    <aside className="sidebar">
      <div className="side-top" />
      <div className="brand">
        <Mark />
        <span>Inbox Zero</span>
      </div>
      <nav className="nav">
        {item(inbox && !p.scope.account, {box: 'inbox', account: null}, <Inbox {...thin} />, 'All Inboxes', total)}
        {p.accounts.length > 1 && <div className="nav-head">Accounts</div>}
        {p.accounts.length > 1 &&
          p.accounts.map(a =>
            item(
              inbox && p.scope.account === a.id,
              {box: 'inbox', account: a.id},
              <i className="nav-dot" style={{background: p.colors[a.id]}} />,
              a.name || a.email,
              p.counts[a.id] ?? 0,
              a.email,
            ),
          )}
        <div className="nav-head">Later</div>
        {item(!inbox, {box: 'snoozed', account: null}, <Clock {...thin} />, 'Snoozed', p.snoozed)}
      </nav>
      <div className="side-foot">
        {p.demo && (
          <div className="sample" title="Sample messages. Nothing here touches your Mail.">
            <i />
            Sample data
          </div>
        )}
        <div className="sync">
          <span>{p.status}</span>
          <button className="icon-btn" title="Refresh (⌘R)" onClick={p.onRefresh}>
            <RefreshCw {...thin} size={13} className={cx(p.busy && 'spin')} />
          </button>
          <button className="icon-btn" title="Commands (⌘K)" onClick={p.onPalette}>
            <CommandIcon {...thin} size={13} />
          </button>
          <button className="icon-btn" title="Keyboard shortcuts (?)" onClick={p.onHelp}>
            <Keyboard {...thin} size={14} />
          </button>
        </div>
      </div>
    </aside>
  )
}

export const MessageRow = memo(function MessageRow(p: {
  row: Row
  focused: boolean
  when: string
  tag?: string
  color?: string
  accountName?: string
  snoozed: boolean
}) {
  const {row} = p
  const {priority, reason} = row.decision
  return (
    <div
      className={cx('row', p.focused && 'focused', !row.read && 'unread', priority === 'low' && 'low')}
      data-key={keyOf(row)}
      role="option"
      aria-selected={p.focused}
    >
      <i className="unread-dot" />
      <span className="sender">{parseSender(row.sender).name}</span>
      <span className="subject">
        {priority === 'high' && (
          <span className="high" title={reason}>
            <ChevronsUp size={13} strokeWidth={2} />
          </span>
        )}
        <span>{row.subject || '(no subject)'}</span>
      </span>
      <span className="meta">
        {p.tag && (
          <span className="tag" title={reason}>
            {p.tag}
          </span>
        )}
        {row.flagged && <Flag className="flag" size={11} strokeWidth={2} fill="currentColor" />}
        {p.color && <i className="acct" style={{background: p.color}} title={p.accountName} />}
        <time>{p.when}</time>
      </span>
      <span className="quick">
        <button data-act="archive" title="Archive (E)">
          <Archive {...thin} />
        </button>
        <button data-act="snooze" title={p.snoozed ? 'Back to inbox (H)' : 'Snooze (H)'}>
          <Clock {...thin} />
        </button>
        <button data-act="flag" title={row.flagged ? 'Unflag (F)' : 'Flag (F)'}>
          <Flag {...thin} />
        </button>
        <button data-act="read" title={row.read ? 'Mark unread (U)' : 'Mark read (U)'}>
          {row.read ? <Mail {...thin} /> : <MailOpen {...thin} />}
        </button>
      </span>
    </div>
  )
})

/** Mail is untrusted: rendered strictly as text, never as HTML or links. */
function Body({blocks}: {blocks: readonly BodyBlock[]}) {
  if (!blocks.length) return <p className="body-note">This message has no text content. Press O to open it in Mail.</p>
  return (
    <div className="body">
      {blocks.map((b, i) => (
        <p key={i} className={cx(b.quote && 'quote')}>
          {b.text}
        </p>
      ))}
    </div>
  )
}

export function Reader(p: {
  row: Row
  account?: Account
  color?: string
  back: string
  position: string
  snoozedUntil?: number
  now: number
  onBack(): void
  onMove(delta: number): void
  onArchive(): void
  onSnooze(): void
  onFlag(): void
  onRead(): void
  onReply(): void
  onOpen(): void
}) {
  const {row} = p
  const body = useBody(row)
  const {name, email} = parseSender(row.sender)
  const {category, priority, reason, source} = row.decision
  const tool = (Icon: LucideIcon, tip: string, run: () => void, on = false) => (
    <button className={cx('tool', on && 'on')} aria-label={tip} data-tip={tip} onClick={run}>
      <Icon {...thin} size={16} fill={on ? 'currentColor' : 'none'} />
    </button>
  )
  return (
    <section className="reader">
      <header className="bar">
        <button className="btn" onClick={p.onBack}>
          <ArrowLeft {...thin} />
          {p.back}
          <kbd>esc</kbd>
        </button>
        <div className="spacer" />
        {tool(Archive, 'Archive · E', p.onArchive)}
        {tool(Clock, p.snoozedUntil ? 'Back to inbox · H' : 'Snooze · H', p.onSnooze)}
        {tool(Flag, row.flagged ? 'Unflag · F' : 'Flag · F', p.onFlag, row.flagged)}
        {tool(row.read ? Mail : MailOpen, row.read ? 'Mark unread · U' : 'Mark read · U', p.onRead)}
        <i className="sep" />
        {tool(Reply, 'Reply in Mail · R', p.onReply)}
        {tool(ExternalLink, 'Open in Mail · O', p.onOpen)}
        <i className="sep" />
        <span className="position">{p.position}</span>
        {tool(ChevronUp, 'Previous · K', () => p.onMove(-1))}
        {tool(ChevronDown, 'Next · J', () => p.onMove(1))}
      </header>
      <div className="reader-scroll" key={keyOf(row)}>
        <article>
          <div className="tags">
            {priority === 'high' && <span className="chip high">Important</span>}
            <span className="chip">{category}</span>
            {!row.read && <span className="chip">Unread</span>}
            {p.snoozedUntil && <span className="chip">Snoozed until {soonDate(p.snoozedUntil)}</span>}
            <span className="reason">
              {source === 'codex' && <Sparkles size={11} strokeWidth={1.8} />}
              {reason}
            </span>
          </div>
          <h1>{row.subject || '(no subject)'}</h1>
          <div className="from">
            <span className="avatar">{initials(name) || '?'}</span>
            <div className="from-text">
              <div>
                <b>{name}</b>
                {email && email !== name && <span>{email}</span>}
              </div>
              <div className="to">
                {p.account && (
                  <>
                    <i className="acct" style={{background: p.color}} />
                    {p.account.email || p.account.name}
                    <span className="mid">·</span>
                  </>
                )}
                <time title={shortDate(row.date, p.now)}>{fullDate(row.date)}</time>
              </div>
            </div>
          </div>
          {body.blocks !== undefined ? (
            <Body blocks={body.blocks} />
          ) : body.error ? (
            <p className="body-note">
              Couldn’t load this message — {body.error}{' '}
              <button className="link" onClick={body.retry}>
                Try again
              </button>
            </p>
          ) : (
            <div className="body-loading">
              {[92, 100, 84, 96, 61].map(w => (
                <i key={w} style={{width: w + '%'}} />
              ))}
            </div>
          )}
        </article>
      </div>
    </section>
  )
}

export type Command = {icon: LucideIcon; label: string; hint?: string; keys?: string; run(): void}

export function Palette(p: {commands: Command[]; placeholder: string; onClose(): void}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = p.commands.filter(c => words.every(w => c.label.toLowerCase().includes(w)))
  const pick = (c?: Command) => {
    if (!c) return
    p.onClose()
    c.run()
  }
  useEffect(() => { document.querySelector('.cmd.active')?.scrollIntoView({block: 'nearest'}) }, [active])
  return (
    <div className="scrim" onMouseDown={p.onClose}>
      <div className="panel palette" onMouseDown={e => e.stopPropagation()}>
        <input
          autoFocus
          value={query}
          placeholder={p.placeholder}
          spellCheck={false}
          onChange={e => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={e => {
            const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (!step && e.key !== 'Enter') return
            // Handled here; preventDefault also keeps the global shortcut handler from seeing this key.
            e.preventDefault()
            if (step) setActive(i => (i + step + shown.length) % Math.max(1, shown.length))
            else pick(shown[active])
          }}
        />
        <div className="cmds">
          {shown.map((c, i) => (
            <button key={c.label} className={cx('cmd', i === active && 'active')} onMouseMove={() => setActive(i)} onClick={() => pick(c)}>
              <c.icon {...thin} />
              <span>{c.label}</span>
              {c.hint && <em>{c.hint}</em>}
              {c.keys && <kbd>{c.keys}</kbd>}
            </button>
          ))}
          {!shown.length && <div className="none">No matching commands</div>}
        </div>
      </div>
    </div>
  )
}

const SHORTCUTS: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
  [
    'Navigate',
    [
      ['J  ↓', 'Next message'],
      ['K  ↑', 'Previous message'],
      ['↵', 'Open reading view'],
      ['esc', 'Back to the list'],
      ['tab', 'Next split · ⇧ for previous'],
      ['0', 'All inboxes'],
      ['1 – 9', 'Switch account'],
    ],
  ],
  [
    'Triage',
    [
      ['E', 'Archive'],
      ['Z', 'Undo archive'],
      ['H', 'Snooze · wake if snoozed'],
      ['U', 'Mark read / unread'],
      ['F', 'Flag / unflag'],
    ],
  ],
  [
    'Mail',
    [
      ['C', 'Compose in Mail'],
      ['R', 'Reply in Mail'],
      ['O', 'Open in Mail'],
      ['/', 'Search loaded mail'],
      ['⌘K', 'Command palette'],
      ['⌘R', 'Refresh'],
      ['?', 'This sheet'],
    ],
  ],
]

export const Help = ({onClose}: {onClose(): void}) => (
  <div className="scrim center" onMouseDown={onClose}>
    <div className="panel sheet" onMouseDown={e => e.stopPropagation()}>
      <h2>Keyboard shortcuts</h2>
      <div className="help-grid">
        {SHORTCUTS.map(([title, keys]) => (
          <div key={title}>
            <h3>{title}</h3>
            {keys.map(([key, label]) => (
              <div className="help-row" key={key}>
                <span>{label}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="fine">Opening a message never marks it read. Archive waits a moment so Z can take it back.</p>
    </div>
  </div>
)

export const AiConsent = (p: {count: number; onCancel(): void; onConfirm(): void}) => (
  <div className="scrim center" onMouseDown={p.onCancel}>
    <div className="panel consent" onMouseDown={e => e.stopPropagation()}>
      <div className="consent-icon">
        <Sparkles size={18} strokeWidth={1.6} />
      </div>
      <h2>Prioritize with AI</h2>
      <p>
        This sends the <b>sender and subject</b> of {p.count === 1 ? 'one loaded message' : `${p.count} loaded messages`} in
        this view to <b>OpenAI</b>, through the Codex CLI signed in on this Mac.
      </p>
      <ul>
        <li>Message bodies and attachments are never sent.</li>
        <li>It counts against your ChatGPT plan’s Codex usage — one request per run.</li>
        <li>Only priority and category labels change. Nothing is moved, flagged or marked read.</li>
        <li>It runs only when you ask, at most 25 messages at a time.</li>
      </ul>
      <div className="consent-actions">
        <button className="btn outline" onClick={p.onCancel}>
          Cancel <kbd>esc</kbd>
        </button>
        <button className="btn primary" onClick={p.onConfirm}>
          Send {p.count} to OpenAI <kbd>↵</kbd>
        </button>
      </div>
    </div>
  </div>
)

export const Empty = (p: {art: ReactNode; title: string; sub?: string; children?: ReactNode}) => (
  <div className="empty">
    <div className="empty-art">{p.art}</div>
    <h2>{p.title}</h2>
    {p.sub && <p>{p.sub}</p>}
    {p.children && <div className="empty-actions">{p.children}</div>}
  </div>
)
