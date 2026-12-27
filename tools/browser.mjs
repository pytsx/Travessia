import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const games = process.argv.length > 2 ? process.argv.slice(2) : readdirSync('games')
execFileSync(process.execPath, ['tools/build.mjs', '--test', ...games], { stdio: 'inherit' })
// The compiled Studio proofs are independent of the game browser sessions.
// Run them first for faster failure feedback; all game/renderer proofs below
// still execute on every successful full suite.
if (games.includes('divina-comedia') && games.includes('titanic')) {
  if (!games.includes('aurora')) execFileSync(process.execPath, ['tools/build.mjs', '--test', 'aurora'], { stdio: 'inherit' })
  execFileSync(process.execPath, ['tools/build-studio.mjs', '--test'], { stdio: 'inherit' })
  await import('./studio-transform-browser.mjs')
  await import('./studio-glb-browser.mjs')
  await import('./studio-rigid-bodies-browser.mjs')
  await import('./studio-lab-browser.mjs')
  await import('./studio-movement-browser.mjs')
  await import('./studio-browser.mjs')
}
await import('./post-browser.mjs')
await import('./daylight-browser.mjs')
await import('./atmosphere-visibility-browser.mjs')
await import('./indirect-browser.mjs')
const probePages = games
  .filter(id => ['aurora', 'divina-comedia', 'titanic'].includes(id))
  .map(id => id === 'divina-comedia' ? 'index' : id)
if (probePages.length) {
  execFileSync(process.execPath, ['tools/indirect-games.mjs', ...probePages], { stdio: 'inherit' })
}
await import('./acoustic-browser.mjs')
await import('./hand-pose-lab-browser.mjs')
for (const id of games) await import('../games/' + id + '/tests/browser.mjs')
if(games.includes('divina-comedia'))await import('../games/divina-comedia/tests/defeat-mastery-browser.mjs')
