import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inbox } from '../src/main/service'
import { sampleInbox } from '../src/main/sample'

test('only current, account-scoped references may act on a message', async () => {
  const source = sampleInbox()
  const service = inbox(source, true)
  const { messages } = await service.list(60)
  const [first] = messages
  const other = messages.find((m) => m.accountId !== first.accountId)!
  await assert.rejects(service.act({ ...first, accountId: other.accountId }, 'archive'))
  await assert.rejects(service.act(first, 'delete'))
  assert.equal((await source.list(60)).messages.length, messages.length)
  await service.act(first, 'archive')
  await assert.rejects(service.body(first))
  assert.equal((await service.list(60)).messages.length, messages.length - 1)
})

test('a failed Mail action releases the queue and preserves the original row', async () => {
  const source = sampleInbox()
  const service = inbox(
    {
      ...source,
      async act() {
        throw new Error('Mailbox unavailable')
      },
    },
    true,
  )
  const [message] = (await service.list(1)).messages
  const archive = service.act(message, 'archive')
  const body = service.body(message)
  await assert.rejects(archive, /Mailbox unavailable/)
  assert.equal(await body, await source.body(message))
})

test('a refresh cannot block opening a message or warming its neighbors', async () => {
  const source = sampleInbox()
  const gate = Promise.withResolvers<void>()
  const api = inbox(source, true)
  const { messages } = await api.list(60)
  const list = source.list
  source.list = async (limit) => {
    await gate.promise
    return list(limit)
  }
  const refresh = api.list(60)
  try {
    assert.equal(await api.body(messages[0]), await source.body(messages[0]))
    const batch = await api.warm([messages[1]])
    assert.equal(batch[0].text, await source.body(messages[1]))
    await assert.rejects(api.warm(messages.slice(0, 7)))
    await assert.rejects(api.warm([{ id: messages[0].id, accountId: 'wrong-account' }]))
  } finally {
    gate.resolve()
    await refresh
  }
})
