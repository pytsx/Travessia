import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const games = process.argv.length > 2 ? process.argv.slice(2) : readdirSync('games')
execFileSync(process.execPath, ['tools/build.mjs', '--test', ...games], { stdio: 'inherit' })
await import('./post-browser.mjs')
await import('./daylight-browser.mjs')
await import('./indirect-browser.mjs')
const probePages = games
  .filter(id => ['aurora', 'divina-comedia', 'titanic'].includes(id))
  .map(id => id === 'divina-comedia' ? 'index' : id)
if (probePages.length) {
  execFileSync(process.execPath, ['tools/indirect-games.mjs', ...probePages], { stdio: 'inherit' })
}
await import('./acoustic-browser.mjs')
for (const id of games) await import('../games/' + id + '/tests/browser.mjs')
if (games.includes('divina-comedia') && games.includes('titanic')) {
  execFileSync(process.execPath, ['tools/build-studio.mjs', '--test'], { stdio: 'inherit' })
  await import('./studio-lab-browser.mjs')
  await import('./studio-glb-browser.mjs')
  await import('./studio-transform-browser.mjs')
  await import('./studio-rigid-bodies-browser.mjs')
  await import('./studio-browser.mjs')
}
