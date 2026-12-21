import { Schema } from 'effect'
import PostalMime from 'postal-mime'
import { convert } from 'html-to-text'
import { execFile } from 'node:child_process'
import type { Account, Action, Message } from '../shared'

// One constant script. Everything variable arrives as argv, never as source text.
// Results are JSON. Mail content is never executed as AppleScript.
const SCRIPT = `
use framework "Foundation"
use scripting additions

on json(v)
	set d to current application's NSJSONSerialization's dataWithJSONObject:v options:0 |error|:(missing value)
	return (current application's NSString's alloc()'s initWithData:d encoding:4) as text
end json

on epochs(stamps)
	return (current application's NSArray's arrayWithArray:stamps)'s valueForKey:"timeIntervalSince1970"
end epochs

on inboxOf(accId)
	tell application "Mail"
		if not (enabled of account id accId) then error "This account is disabled in Mail." number 9001
		if exists mailbox "INBOX" of account id accId then return mailbox "INBOX" of account id accId
		if exists mailbox "Inbox" of account id accId then return mailbox "Inbox" of account id accId
		error "No Inbox mailbox was found for this account." number 9007
	end tell
end inboxOf

on messageOf(mb, msgId, receivedAt)
	tell application "Mail"
		-- Mail also defines "message id" as a string property. Use the class code for numeric IDs.
		set m to «class mssg» id msgId of mb
		-- Direct IDs can resolve outside the requested mailbox.
		if (mailbox of m) is not mb then error "Message has left this inbox." number 9002
		set received to my epochs({date received of m})
		if ((received's firstObject()) as real) is not receivedAt then error "This message changed. Refresh the inbox." number 9008
		return m
	end tell
end messageOf

on warm(argv)
	set results to {}
	set priorAccount to missing value
	repeat with i from 2 to (count argv) by 3
		try
			set accId to item i of argv
			if priorAccount is not accId then
				set mb to inboxOf(accId)
				set priorAccount to accId
			end if
			set msgId to (item (i + 1) of argv) as integer
			set receivedAt to (item (i + 2) of argv) as real
			tell application "Mail"
				set m to a reference to «class mssg» id msgId of mb
				set received to my epochs({date received of m})
				if ((received's firstObject()) as real) is receivedAt and (mailbox of m) is mb and (message size of m) ≤ 1000000 then
					set rawMail to source of m
					if rawMail is not missing value then set end of results to {(i - 2) div 3, rawMail}
				end if
			end tell
		end try
	end repeat
	return json(results)
end warm

on archiveOf(accId)
	tell application "Mail"
		repeat with candidate in {"[Gmail]/All Mail", "[Google Mail]/All Mail", "All Mail", "Archive"}
			if exists mailbox (candidate as text) of account id accId then return mailbox (candidate as text) of account id accId
		end repeat
	end tell
	error "This account has no All Mail or Archive mailbox." number 9003
end archiveOf

-- Ranges sent to Mail scale with the mailbox size * range length. Slice locally instead.
on headers(accId, lim, previousIds)
	set mb to inboxOf(accId)
	tell application "Mail"
		repeat 3 times
			set allIds to id of every message of mb
			set total to count of allIds
			set n to total
			if n > lim then set n to lim
			if n < 1 then return {total, {}, {}, {}, {}, {}, {}}
			try
				set ids to items 1 thru n of allIds
				set idString to ((current application's NSArray's arrayWithArray:ids)'s componentsJoinedByString:",") as text
				if idString is previousIds then
					set subjects to {}
					set senders to {}
					set stamps to {}
				else
					set columnValues to subject of every message of mb
					set subjects to items 1 thru n of columnValues
					set columnValues to sender of every message of mb
					set senders to items 1 thru n of columnValues
					set columnValues to date received of every message of mb
					set stamps to items 1 thru n of columnValues
				end if
				set columnValues to read status of every message of mb
				set reads to items 1 thru n of columnValues
				set columnValues to flagged status of every message of mb
				set flags to items 1 thru n of columnValues
				set columnValues to id of every message of mb
				set checkIds to items 1 thru n of columnValues
				if (count of columnValues) is total and ids is checkIds then return {total, ids, subjects, senders, my epochs(stamps), reads, flags}
			on error msg number code
				if code is not in {-1719, -1728} then error msg number code
			end try
		end repeat
	end tell
	error "The inbox kept changing while it was read." number 9004
end headers

on compose(accId)
	tell application "Mail"
		if not (enabled of account id accId) then error "This account is disabled in Mail." number 9001
		set addrs to email addresses of account id accId
		if addrs is missing value or addrs is {} then error "This account has no sender address." number 9005
		make new outgoing message with properties {visible:true, sender:(item 1 of addrs)}
		activate
	end tell
end compose

on run argv
	set cmd to item 1 of argv
	if cmd is "accounts" then
		tell application "Mail" to set cols to {id of accounts, name of accounts, enabled of accounts, email addresses of accounts}
		return json(cols)
	end if
	if cmd is "warm" then return warm(argv)
	set accId to item 2 of argv
	if cmd is "headers" then return json(headers(accId, (item 3 of argv) as integer, item 4 of argv))
	if cmd is "compose" then
		compose(accId)
		return ""
	end if
	set m to messageOf(inboxOf(accId), (item 3 of argv) as integer, (item 4 of argv) as real)
	tell application "Mail"
		if cmd is "body" then
			if (message size of m) ≤ 2000000 then return my json({true, source of m})
			set c to content of m
			if c is missing value then return my json({false, ""})
			return my json({false, c as text})
		else if cmd is "read" then
			set read status of m to true
		else if cmd is "unread" then
			set read status of m to false
		else if cmd is "flag" then
			set flagged status of m to true
		else if cmd is "unflag" then
			set flagged status of m to false
		else if cmd is "archive" then
			set destination to my archiveOf(accId)
			if id of account of destination is not accId then error "The archive belongs to another account." number 9009
			move m to destination
		else if cmd is "reply" then
			reply m with opening window
			activate
		else if cmd is "open" then
			open m
			activate
		else
			error "Unknown command." number 9006
		end if
	end tell
	return ""
end run
`

const texts = Schema.Array(Schema.String)
const optionalTexts = Schema.Array(Schema.NullOr(Schema.String))
const switches = Schema.Array(Schema.Boolean)
const accountColumns = Schema.decodeUnknownSync(
  Schema.Tuple([texts, texts, switches, Schema.Array(Schema.NullOr(texts))]),
)
const headerColumns = Schema.decodeUnknownSync(
  Schema.Tuple([
    Schema.Int,
    Schema.Array(Schema.Int),
    optionalTexts,
    optionalTexts,
    Schema.Array(Schema.Number),
    switches,
    switches,
  ]),
)

const FAILURES: Record<string, string> = {
  '-1743':
    'Inbox Zero is not allowed to control Mail. Allow it in System Settings › Privacy & Security › Automation.',
  '-1712': 'Mail is busy and did not answer in time.',
  '-600': 'Mail is not running.',
  '-609': 'Mail quit before it answered.',
  '-1719': 'Mail no longer has this account, mailbox or message.',
  '-1728': 'Mail no longer has this account, mailbox or message.',
}

function run(...args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      '/usr/bin/osascript',
      ['-e', SCRIPT, ...args],
      { timeout: args[0] === 'warm' ? 8000 : 60_000, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout.replace(/\n$/, ''))
        if (error.killed)
          return reject(
            new Error('Mail did not respond. It may be busy or waiting for Automation permission.'),
          )
        const [, text, code] =
          /execution error: (?:Mail got an error: )?(.*) \((-?\d+)\)\s*$/s.exec(stderr) ?? []
        const knownError = FAILURES[code] ?? (/^900[1-9]$/.test(code) ? text : undefined)
        reject(new Error(knownError ?? 'Mail could not complete the request.'))
      },
    )
  })
}

// Arguments follow the script on osascript's command line, so they must never look like an option.
function accountArg(id: string): string {
  if (!/^\w[\w.-]*$/.test(id)) throw new Error('Invalid account id.')
  return id
}

function messageArgs(message: Message) {
  if (!Number.isSafeInteger(message.id) || message.id <= 0) throw new Error('Invalid message id.')
  return [accountArg(message.accountId), String(message.id), String(Math.floor(message.date / 1000))]
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))

export async function list(
  limit: number,
  previous: Iterable<Message> = [],
): Promise<{ accounts: Account[]; messages: Message[]; errors: string[] }> {
  const count = Number.isFinite(limit) ? Math.min(50000, Math.max(0, Math.trunc(limit))) : 0
  const accounts: Account[] = []
  const messages: Message[] = []
  const errors: string[] = []

  const known = Map.groupBy(previous, (m) => m.accountId)
  const [accountIds, names, enabled, emails] = accountColumns(JSON.parse(await run('accounts')))
  if ([names, enabled, emails].some((column) => column.length !== accountIds.length))
    throw new Error('The account list changed. Refresh the inbox.')

  // Mail answers Apple events one at a time, so sequential calls keep each timeout honest.
  for (const [i, id] of accountIds.entries()) {
    if (!enabled[i]) continue
    const account: Account = { id, name: names[i] ?? '', email: emails[i]?.[0] ?? '', total: 0 }
    accounts.push(account)
    try {
      // Only pass short ID lists as argv. A fresh read is always safe on a miss.
      const cached = known.get(id) ?? []
      const previousIds = cached.length <= 4096 ? cached.map((m) => m.id).join(',') : ''
      const [total, ids, subjects, senders, dates, read, flagged] = headerColumns(
        JSON.parse(await run('headers', accountArg(id), String(count), previousIds)),
      )
      const reuse =
        ids.length > 0 &&
        !subjects.length &&
        !senders.length &&
        !dates.length &&
        ids.join(',') === previousIds
      if (
        (reuse ? [read, flagged] : [subjects, senders, dates, read, flagged]).some(
          (column) => column.length !== ids.length,
        )
      )
        throw new Error('Mail returned incomplete headers. Refresh the inbox.')
      account.total = total
      if (reuse) {
        messages.push(...cached.map((m, j) => ({ ...m, read: read[j], flagged: flagged[j] })))
        continue
      }
      for (const [j, messageId] of ids.entries()) {
        messages.push({
          id: messageId,
          accountId: id,
          subject: subjects[j] ?? '',
          sender: senders[j] ?? '',
          date: Math.round((dates[j] ?? 0) * 1000),
          read: read[j] ?? false,
          flagged: flagged[j] ?? false,
        })
      }
    } catch (error) {
      errors.push(`${account.name}: ${reason(error)}`)
    }
  }

  return { accounts, messages, errors }
}

// Requesting Mail's rich "content" invokes WebKit synchronously. Prefer raw
// MIME for ordinary messages. Never load images or pass HTML to the renderer.
export async function plainText(raw: string) {
  const { text, html } = await PostalMime.parse(raw, { forceRfc822Attachments: true })
  if (text?.trim() || !html) return text ?? ''
  return convert(html, {
    wordwrap: false,
    selectors: [
      { selector: 'img', format: 'skip' },
      { selector: 'a', options: { ignoreHref: true } },
    ],
  })
}

const warmResult = Schema.decodeUnknownSync(Schema.Array(Schema.Tuple([Schema.Int, Schema.String])))
export async function warm(messages: Message[]) {
  const pairs = warmResult(JSON.parse(await run('warm', ...messages.flatMap(messageArgs))))
  const results = []
  for (const [index, raw] of pairs) {
    const { id, accountId } = messages[index]
    try {
      results.push({ ref: { id, accountId }, text: await plainText(raw) })
    } catch {
      // Leave the entry cold so it can be requested explicitly.
    }
  }
  return results
}

const bodyResult = Schema.decodeUnknownSync(Schema.Tuple([Schema.Boolean, Schema.String]))
export async function body(message: Message) {
  const [raw, value] = bodyResult(JSON.parse(await run('body', ...messageArgs(message))))
  if (!raw) return value
  try {
    return await plainText(value)
  } catch {
    throw new Error('Could not decode the message. Press O to open it in Mail.')
  }
}

export async function act(message: Message, action: Action): Promise<void> {
  await run(action, ...messageArgs(message))
}

export async function compose(account: Account): Promise<void> {
  await run('compose', accountArg(account.id))
}
