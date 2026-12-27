import {checkSceneAtmosphere} from './check-scene-atmosphere.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--enable-precise-memory-info', '--enable-webgl', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text().slice(0, 800))
    }
  })
  await page.goto(pathToFileURL('dist/test-aurora.html').href + '?seed=17836')
  await page.waitForFunction(() => window.aurora?.v.cells === 25)
  const dry=await checkSceneAtmosphere(page,'#world','aurora-clear')
  await page.keyboard.press('g');await page.waitForFunction(()=>aurora.s.rain)
  const wet=await checkSceneAtmosphere(page,'#world','aurora-rain');assert.ok(wet.weather.far<dry.weather.far)
  await page.keyboard.press('g');await page.waitForFunction(()=>!aurora.s.rain)
  console.log(
    'Abertura até 25 setores',
    await page.evaluate(() => ({
      ms: performance.now(),
      pico: aurora.monitor.worst?.ms,
      acimaDoOrcamento: aurora.monitor.stats.missed,
    })),
  )
  assert(
    await page.evaluate(() => {
      const { root, bones, skeleton } = aurora.v.people.player
      const parcel = root.getObjectByName('Encomenda')
      return (
        skeleton.bones.includes(bones.hand_r) &&
        root.children.some((part) => part.isSkinnedMesh && part.skeleton === skeleton) &&
        parcel?.parent.parent === bones.hand_r
      )
    }),
  )
  // The browser is offline and uses the actual one-file Aurora bundle.
  // Prove the embedded WASM is initialized and steers an existing pedestrian
  // around a real city barrier; the production simulation advances each tick.
  await page.waitForFunction(() => aurora.s.navigationStats().status==='ready'&&aurora.s.people.length===20)
  await page.evaluate(()=>{
    const actor=aurora.s.people[0],target={x:6.8,z:-52}
    Object.assign(actor,{x:6.8,z:-58,next:0,path:[target,{x:6.8,z:-25},{x:9,z:-25},{x:9,z:-58}],
      speed:2,plan:null,navigation:null,y:0,vy:0,support:0,grounded:true})
  })
  await page.waitForFunction(()=>{
    const actor=aurora.s.people[0]
    return actor.navigation?.target===actor.path[0]&&actor.navigation.points.length>2
  },undefined,{timeout:30000})
  await page.waitForFunction(()=>aurora.s.people[0].next!==0,undefined,{timeout:120000})
  assert.ok(await page.evaluate(()=>aurora.s.navigationStats().detours>0))
  console.log('Aurora offline: Recast/Detour detour completed with Rapier motion.')
  await page.keyboard.down('w')
  await page.waitForFunction(() => aurora.s.player.z < 32)
  await page.keyboard.up('w')
  await page.keyboard.press('v')
  await page.waitForFunction(
    () =>
      aurora.v.people.player.root.children.find((o) => o.isSkinnedMesh).geometry.drawRange.count <
      Infinity,
  )
  await page.keyboard.press('v')
  await page.waitForFunction(
    () =>
      aurora.v.people.player.root.children.find((o) => o.isSkinnedMesh).geometry.drawRange.count ===
      Infinity,
  )
  if (process.env.SNAP) await page.screenshot({ path: 'output/playwright/aurora.png' })
  for (const [i, n] of [20, 100, 500].entries()) {
    await page.reload()
    await page.waitForFunction(() => window.aurora?.v.cells === 25)
    await page.keyboard.press('e')
    await page.keyboard.press('v')
    await page.keyboard.down('w')
    await page.keyboard.down('Shift')
    await page.keyboard.press('Digit' + (i + 1))
    await page.waitForFunction((n) => aurora.s.people.length === n, n)
    await page.evaluate(() => {
      const { s, monitor } = aurora
      const initialScore=s.score,initialParcel=s.player.items.get('r')?.kind==='parcel'
      Object.assign(s.car, { z: 31, speed: 40 })
      monitor.reset('aurora')
      window.__auroraDeliverySnapshot=null
      // Arm before yielding to the browser. The game's already-scheduled
      // render callback runs before this observer each frame; freeze all
      // facts at the first observed crossing, not a later driver state.
      function observe(){
        if(s.car.z>-131){requestAnimationFrame(observe);return}
        const { meanFps, missed, worst, frames, last, totalsMs } = monitor.report()
        const gl = document.querySelector('canvas').getContext('webgl2')
        const debug = gl.getExtension('WEBGL_debug_renderer_info')
        window.__auroraDeliverySnapshot={
          shadowsMs:Object.entries(totalsMs).filter(([key])=>key.startsWith('sombras'))
            .reduce((n,[,ms])=>n+ms,0)/frames,
          renderer:debug&&gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
          frames,meanFps,missed,worst:worst.ms,
          load:last.events.carga,sectors:last.events.setores,
          z:s.car.z,driving:s.driving,heap:monitor.stats.heapBytes,
          initialScore,initialParcel,score:s.score,job:s.job,
          parcelItem:s.player.items.get('r')?.kind==='parcel',
          parcelMesh:!!aurora.v.people.player.root.getObjectByName('Encomenda'),
        }
      }
      requestAnimationFrame(observe)
    })
    // Software rendering can take over 20 seconds to drive this route in CI.
    const software = await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      return debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    })
    await page.waitForFunction(() => window.__auroraDeliverySnapshot!==null, undefined, {
      timeout: software ? 120000 : 20000,
    })
    const result = await page.evaluate(() => window.__auroraDeliverySnapshot)
    await page.keyboard.up('Shift')
    await page.keyboard.up('w')
    console.log(result)
    assert(result.driving && result.z < -100 && result.sectors.removidos > 0)
    assert.equal(result.initialScore,0)
    assert.equal(result.initialParcel,true)
    assert.equal(result.score,1)
    assert.equal(result.job,1)
    assert.equal(result.parcelItem,false)
    assert.equal(result.parcelMesh,false)
    assert.equal(result.load[0], n)
  }
  if (process.env.SNAP) await page.screenshot({ path: 'output/playwright/noite.png' })
  await page.keyboard.press('p')
  assert(await page.locator('article').isVisible())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
