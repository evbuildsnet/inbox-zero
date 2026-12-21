import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { productName: name, version } = require('./package.json')
const temp = mkdtempSync(join(tmpdir(), 'inbox-icon-'))
const icons = join(temp, 'Inbox.iconset')
const icon = join(temp, 'Inbox.icns')
try {
  mkdirSync(icons)
  for (const size of [16, 32, 128, 256, 512])
    for (const scale of [1, 2]) {
      const file = join(icons, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`)
      execFileSync('sips', [
        '-s',
        'format',
        'png',
        '-Z',
        String(size * scale),
        'assets/icon.svg',
        '--out',
        file,
      ])
    }
  execFileSync('iconutil', ['-c', 'icns', icons, '-o', icon])
  writeFileSync(
    'dist/package.json',
    JSON.stringify({ name: 'inbox-zero', productName: name, version, main: 'main.cjs' }),
  )
  const [out] = await packager({
    dir: resolve('dist'),
    out: resolve('release'),
    name,
    platform: 'darwin',
    arch: process.arch,
    electronVersion: require('electron/package.json').version,
    overwrite: true,
    icon,
    asar: true,
    prune: false,
    appBundleId: 'net.evbuilds.inboxzero',
    appCategoryType: 'public.app-category.productivity',
    extendInfo: {
      NSAppleEventsUsageDescription:
        'Inbox Zero uses Mail to read your inboxes and carry out the actions you choose.',
    },
  })
  const path = join(out, name + '.app')
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', path])
  execFileSync('codesign', ['--verify', '--deep', '--strict', path])
  console.log(path)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
