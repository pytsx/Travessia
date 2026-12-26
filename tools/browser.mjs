import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const games = process.argv.length > 2 ? process.argv.slice(2) : readdirSync('games')
execFileSync(process.execPath, ['tools/build.mjs', '--test', ...games], { stdio: 'inherit' })
await import('./post-browser.mjs')
await import('./daylight-browser.mjs')
await import('./indirect-browser.mjs')
await import('./acoustic-browser.mjs')
for (const id of games) await import('../games/' + id + '/tests/browser.mjs')
if (games.includes('divina-comedia') && games.includes('titanic')) {
  execFileSync(process.execPath, ['tools/build-studio.mjs', '--test'], { stdio: 'inherit' })
  await import('./studio-browser.mjs')
}
