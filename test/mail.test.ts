import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plainText } from '../src/main/mail'

test('the reader decodes MIME plain text and flattens HTML-only mail without trackers', async () => {
  const plain =
    'Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nCaf=C3=A9'
  assert.equal((await plainText(plain)).trim(), 'Café')
  const html =
    'Content-Type: text/html\r\n\r\n<p>Hello &amp; welcome</p><img src="https://tracker.example/pixel"><script>alert(1)</script>'
  assert.equal((await plainText(html)).trim(), 'Hello & welcome')
})
