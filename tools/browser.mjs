import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
const games = process.argv.length > 2 ? process.argv.slice(2) : readdirSync('games')
// The Studio bundle embeds every game even when only the two older
// browser journeys were selected. Don't rely on a previous build.
const studio = games.includes('divina-comedia') && games.includes('titanic')
const targets = studio ? [...new Set([...games, 'veredas'])] : games
execFileSync(process.execPath, ['tools/build.mjs', '--test', ...targets], { stdio: 'inherit' })
// One dedicated authentic neural-worker/AudioContext proof, in an idle
// page without the game's render loop. The remaining game journeys need
// deterministic transport/PCM lifecycle, not repeated neural inference.
if(games.includes('divina-comedia')){
  await import('../games/divina-comedia/tests/native-voice-smoke-browser.mjs')
  // Studio shares the authentic voice pack of its embedded Divina.
  // Only the subsequent gameplay journeys should see the transport fixture.
  if(studio)execFileSync(process.execPath,['tools/build-studio.mjs','--test'],{stdio:'inherit'})
  execFileSync(process.execPath,['tools/build.mjs','--test','--voice-fixture','divina-comedia'],{stdio:'inherit'})
  await import('../games/divina-comedia/tests/brasa-arm-contact-browser.mjs')
}
// The compiled Studio proofs are independent of the game browser sessions.
// Run them first for faster failure feedback; all game/renderer proofs below
// still execute on every successful full suite.
if (studio) {
  process.env.STUDIO_WORKSPACE_TARGET='dist/test-workspace.html'
  await import('../studio/workspace/browser.mjs')
  delete process.env.STUDIO_WORKSPACE_TARGET
  await import('./studio-transform-browser.mjs')
  await import('./studio-facial-browser.mjs')
  await import('./studio-glb-browser.mjs')
  await import('./studio-vfx-browser.mjs')
  await import('./studio-rigid-bodies-browser.mjs')
  await import('./studio-body-browser.mjs')
  await import('./studio-lab-browser.mjs')
  await import('./studio-vegetation-browser.mjs')
  await import('./studio-vegetation-catalogue-browser.mjs')
  await import('./studio-movement-browser.mjs')
  await import('./studio-play-profile-browser.mjs')
  await import('./studio-interaction-browser.mjs')
  await import('./studio-authored-operations-browser.mjs')
  await import('./studio-transition-browser.mjs')
  await import('./studio-checkpoint-browser.mjs')
  await import('./studio-environment-browser.mjs')
  await import('./studio-presentation-browser.mjs')
  await import('./studio-water-browser.mjs')
  await import('./studio-navigation-browser.mjs')
  await import('./studio-sector-document-browser.mjs')
  await import('./studio-terrain-profile-browser.mjs')
  await import('./studio-river-crossing-browser.mjs')
  await import('./studio-sector-operations-browser.mjs')
  await import('./studio-browser.mjs')
  await import('./studio-hands-browser.mjs')
}
await import('./post-browser.mjs')
await import('./daylight-browser.mjs')
await import('./atmosphere-visibility-browser.mjs')
await import('./vegetation-browser.mjs')
await import('./indirect-browser.mjs')
const probePages = games
  .filter(id => ['divina-comedia', 'titanic'].includes(id))
  .map(id => id === 'divina-comedia' ? 'index' : id)
if (probePages.length) {
  execFileSync(process.execPath, ['tools/indirect-games.mjs', ...probePages], { stdio: 'inherit' })
}
await import('./acoustic-browser.mjs')
await import('./hand-pose-lab-browser.mjs')
for (const id of games) await import('../games/' + id + '/tests/browser.mjs')
if(games.includes('divina-comedia'))await import('../games/divina-comedia/tests/defeat-mastery-browser.mjs')

// One genuine campaign crossing guards the bridge lifecycle on every Divina
// browser run. The explicit seven-region harness remains available separately.
if(games.includes('divina-comedia')&&process.env.TRAVESSIA_BRIDGE_JOB!=='dedicated')execFileSync(process.execPath,['games/divina-comedia/tests/all-bridges-browser.mjs'],{stdio:'inherit',env:{...process.env,BRIDGE_CASES:process.env.BRIDGE_CASES||'0'}})

if(games.includes('divina-comedia'))await import('../games/divina-comedia/tests/world-interactions-browser.mjs')
