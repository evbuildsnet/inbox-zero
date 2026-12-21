import { Effect, Semaphore, Schema } from 'effect'
import { keyOf, type Account, type Decision, type Message, type Ref, type Row } from '../shared'
import { classify, prioritize } from './triage'
import type * as Mail from './mail'

const reference = Schema.Struct({ accountId: Schema.String, id: Schema.Int })
const decodeRef = Schema.decodeUnknownSync(reference)
const decodeAction = Schema.decodeUnknownSync(
  Schema.Literals(['archive', 'read', 'unread', 'flag', 'unflag', 'reply', 'open']),
)
const attempt = <T>(run: () => Promise<T>) =>
  Effect.tryPromise({
    try: run,
    catch: (e) => (e instanceof Error ? e : new Error('Mail did not respond.')),
  })

// Resolve references against the last successful list. Mutations share the refresh queue.
type Source = Pick<typeof Mail, 'list' | 'body' | 'act' | 'compose'> & Partial<Pick<typeof Mail, 'warm'>>

export function inbox(source: Source, demo: boolean) {
  const queue = Semaphore.makeUnsafe(1)
  let accounts: Account[] = []
  let loaded = new Map<string, Message>()
  const decisions = new Map<string, Decision>()
  const resolve = (value: unknown) => {
    const message = loaded.get(keyOf(decodeRef(value)))
    if (!message) throw new Error('This message is no longer in the current inbox. Refresh and try again.')
    return message
  }
  const row = (message: Message): Row => ({
    ...message,
    decision: decisions.get(keyOf(message)) ?? classify(message),
  })
  const serial = <T>(run: () => Promise<T>) => attempt(run).pipe(queue.withPermit, Effect.runPromise)
  let analyzing = false

  return {
    list: (limit: number) =>
      serial(async () => {
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50000) throw new Error('Invalid inbox size.')
        const result = await source.list(limit, loaded.values())
        accounts = result.accounts
        loaded = new Map(result.messages.map((m) => [keyOf(m), m]))
        return { accounts, messages: Array.from(loaded.values(), row), errors: result.errors, demo }
      }),
    // Foreground reads must never wait for a refresh or speculative reads.
    // The adapter rechecks the inbox, ID and date before returning the body.
    body: (ref: Ref) => Effect.runPromise(attempt(() => source.body(resolve(ref)))),
    warm: (refs: Ref[]) =>
      Effect.runPromise(
        attempt(async () => {
          if (!Array.isArray(refs) || refs.length > 6) throw new Error('Invalid prefetch size.')
          const messages = refs.map(resolve)
          if (!messages.length) return []
          if (source.warm) return source.warm(messages)
          return Promise.all(
            messages.map(async (m) => ({
              ref: { accountId: m.accountId, id: m.id },
              text: await source.body(m),
            })),
          )
        }),
      ),
    act: (ref: Ref, value: unknown) =>
      serial(async () => {
        const message = resolve(ref)
        const action = decodeAction(value)
        await source.act(message, action)
        switch (action) {
          case 'archive':
            loaded.delete(keyOf(message))
            decisions.delete(keyOf(message))
            break
          case 'read':
          case 'unread':
            message.read = action === 'read'
            break
          case 'flag':
          case 'unflag':
            message.flagged = action === 'flag'
            break
        }
      }),
    compose: (id?: string) =>
      serial(async () => {
        const account = id === undefined ? accounts[0] : accounts.find((a) => a.id === id)
        if (!account) throw new Error('Select an available Mail account first.')
        return source.compose(account)
      }),
    // A model request must never block the Mail queue.
    prioritize: (refs: Ref[]) =>
      Effect.runPromise(
        attempt(async () => {
          if (analyzing) throw new Error('Already analyzing mail.')
          if (!Array.isArray(refs) || !refs.length || refs.length > 25)
            throw new Error('Choose 1 to 25 messages.')
          const batch = refs.map(resolve)
          analyzing = true
          try {
            const results = await prioritize(batch)
            if (!results.some((d) => d.source === 'codex'))
              throw new Error(
                'Codex did not return a ranking. Check your ChatGPT login and usage. Local sorting is still available.',
              )
            return batch.flatMap((m, i) => {
              const current = loaded.get(keyOf(m))
              if (!current || current.date !== m.date) return []
              if (results[i].source === 'codex') decisions.set(keyOf(m), results[i])
              return [row(current)]
            })
          } finally {
            analyzing = false
          }
        }),
      ),
  }
}
