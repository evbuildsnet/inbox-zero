import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright-core'

// Sample-only. Measure the correct body, not just the selection moving.
// Track paint separately because a fast DOM update can still miss a frame.
test('J/K reader latency and body identity', async () => {
  const app = await electron.launch({ args: ['.', '--sample'] })
  try {
    const page = await app.firstWindow()
    await page.getByText('Sample data', { exact: true }).waitFor({ timeout: 5000 })
    await page.evaluate(async () => {
      const { messages } = await window.mail.list(60)
      const expected = await Promise.all(
        messages.map(async (m) => {
          const text = await window.mail.body(m)
          return { subject: m.subject, firstLine: text.trim().split('\n')[0] }
        }),
      )
      const timings = []
      const wrong = []
      let start,
        index = 0
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'j') index++
          if (e.key === 'k') index--
          start = performance.now()
        },
        true,
      )
      new MutationObserver(() => {
        const body = document.querySelector('article .body')
        if (!body || start === undefined) return
        const target = expected[index]
        if (
          document.querySelector('article h1').textContent !== target.subject ||
          !body.textContent.startsWith(target.firstLine)
        ) {
          wrong.push(index)
          return
        }
        const at = start
        start = undefined
        const dom = performance.now() - at
        requestAnimationFrame(() => {
          const channel = new MessageChannel()
          channel.port1.onmessage = () => {
            timings.push({ dom, frame: performance.now() - at })
            channel.port1.close()
            channel.port2.close()
          }
          channel.port2.postMessage(null)
        })
      }).observe(document.querySelector('.main'), { childList: true, subtree: true })
      window.result = { timings, wrong }
    })
    let count = 0
    for (const key of ['Enter', ...'jjjjjjjjjjkkkkkkkkkk']) {
      await page.keyboard.press(key)
      await page.waitForFunction(
        (n) => window.result.timings.length >= n || window.result.wrong.length > 0,
        ++count,
        { timeout: 2500 },
      )
    }
    const { timings, wrong } = await page.evaluate(() => window.result)
    assert.deepEqual(wrong, [])
    assert.equal(timings.length, count)
    for (const metric of ['dom', 'frame']) {
      const values = timings
        .slice(1)
        .map((t) => t[metric])
        .sort((a, b) => a - b)
      const p = (q) => values[Math.ceil(values.length * q) - 1].toFixed(1)
      console.log(metric, 'p50', p(0.5), 'ms, p95', p(0.95), 'ms')
    }
  } finally {
    await app.close()
  }
})
