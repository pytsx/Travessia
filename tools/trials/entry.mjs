import { createQueries } from './rapier.mjs'
import { inspectBody, reviewSocial, auditBodyActions, auditAcceptedImpact } from './body.mjs'
import { ccdSolver } from './ccd.mjs'
import { composerTrial } from './composer.mjs'
import { setContactSolver } from '../../engine/src/locomotion.js'
import { moveBody, sweepCamera, bindQueries } from '../../engine/src/index.js'
const mode = new URLSearchParams(location.search).get('trial')
if (mode === 'body') Object.assign(window,{inspectBody,reviewSocial,auditBodyActions,auditAcceptedImpact})
if (mode === 'ccd') setContactSolver(ccdSolver)
window.trial = async (game, display) => {
  if (mode === 'composer') {
    display.setPostprocessing(false)
    display.post = composerTrial(display.gl)
  } else if (mode === 'post') display.setPostprocessing(true)
  const obs = game.obstacles ?? window.lab.obstacles
  if (!obs || !['rapier', 'grid'].includes(mode)) return
  const backend = mode === 'rapier' ? await createQueries(obs) : null
  const origin = game.p ?? game.boat
  const b = { ...origin }
  let n = 0
  const bounds = { x: 132, z: 114 }
  const floor = () => 0
  window.probe = () => {
    b.x = origin.x
    b.z = origin.z
    moveBody(obs, b, Math.sin(n++ * 0.1) * 0.08, -0.09, bounds)
    const stop = sweepCamera(b, 3, obs, floor, 1, 0.1, 4)
    if (!Number.isFinite(stop + b.x + b.z)) throw Error('invalid movement')
  }
  addEventListener('pagehide', () => bindQueries(obs, null), { once: true })
  return { init: backend?.init, setup: backend?.setup, obstacles: obs.length }
}
