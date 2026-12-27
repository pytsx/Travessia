import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
import {checkSurvivorMemory} from './sensory-browser.mjs'
import {checkSceneAtmosphere} from '../../../tools/check-scene-atmosphere.mjs'
import { checkDiagnostics } from '../../../tools/check-diagnostics.mjs'
import { checkControlSession } from '../../../tools/control-session-browser.mjs'
import { checkLookTurn } from '../../../tools/check-look.mjs'
import { checkPost, watchWebGL } from '../../../tools/check-post.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const browser = await launchNativeAudioBrowser(chromium,{
  executablePath: process.env.CHROME_BIN || undefined,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
try {
  const page = await newNativeAudioPage(browser,{ viewport: { width: 860, height: 520 }, offline: true })
  watchWebGL(page)
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 500))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url().slice(0, 100))
  })
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/test-titanic.html').href + '?fps=1')
  const credits = await page.locator('template').evaluate((t) => t.content.textContent)
  assert.match(credits, /Copyright The MediaPipe Authors/)
  assert.match(credits, /Quaternius/)
  const click = (selector) => page.locator(selector).evaluate((el) => el.click())
  const key = (code) => page.keyboard.press(code)
  await page.evaluate(() => {
    document.getElementById('sea').requestPointerLock = undefined
  })
  await click('#instructions')
  assert.ok(await page.locator('#help').isVisible())
  await click('#back')
  await page.waitForFunction(() => lab.sea.ready && !document.querySelector('#primary').disabled)
  await click('#primary')
  await page.waitForFunction(
    () =>
      lab.game.time > 0 &&
      lab.sea.scene.getObjectByName('Water')?.material.uniforms.clock.value > 0,
  )
  await page.waitForFunction(() =>
    document.querySelector('[data-travessia-fps]')?.textContent.includes('FPS méd.'),
  )
  await page.evaluate(() => {
    dispatchEvent(new KeyboardEvent('keydown', { code: 'F8' }))
    if (!document.querySelector('[data-travessia-fps]').hidden) throw Error('F8')
  })
  await checkSurvivorMemory(page)
  await checkSceneAtmosphere(page,'#sea','titanic-sea')
  await checkLookTurn(page, 'sea')
  await checkDiagnostics(page, 'titanic')
  await page.keyboard.down('w')
  await page.waitForFunction(() => lab.game.boat.z < 71.8)
  await page.keyboard.up('w')
  await key('Tab')
  await key('v')
  assert.deepEqual(await page.evaluate(() => [lab.game.target.name, lab.third]), ['Tomás', true])
  const captures = await page.evaluate(() => lab.sea.moon.captures)
  await page.waitForFunction((n) => lab.sea.moon.captures > n, captures)
  assert.ok(
    await page.evaluate(() => {
      const rig = lab.sea.moon
      const data = new Uint8Array(rig.fog.width * rig.fog.height * 4)
      lab.sea.display.gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, data)
      return (
        rig.map.depthTexture.isDepthTexture &&
        data.some((v, i) => i % 4 === 3 && v > 0) &&
        data.some((v, i) => i % 4 === 3 && v > data[i - 3])
      )
    }),
  )
  await checkControlSession(page,{canvas:'sea',forward:'power'})
  await key('p')
  assert.equal(await page.evaluate(() => lab.status), 'pause')
  await click('#secondary')
  await click('#secondary')
  assert.deepEqual(await page.evaluate(() => [lab.status, lab.game.training, lab.game.people]), [
    'play',
    true,
    0,
  ])
  await key('g')
  await key('g')
  await key('h')
  await page.evaluate(() => {
    const g = lab.game
    for (let i = 0; i < 165; i++) g.tick(1 / 60)
  })
  await page.waitForFunction(() => {
    const scene = lab.sea.scene,
      water = scene.getObjectByName('Water').material.uniforms
    return (
      lab.game.climate.state.mode === 'storm' &&
      scene.getObjectByName('Rain').visible &&
      water.rain.value === 1 &&
      water.swell.value > 1.3 &&
      water.density.value === scene.fog.density
    )
  })
  await page.waitForFunction(
    () =>
      lab.sound.space?.count > 0 &&
      lab.sound.target === lab.game.target &&
      lab.game.environment.wet > 0.5,
  )
  assert.ok(
    await page.evaluate(() => {
      const { sound, game, sea } = lab
      const state = game.climate.state
      const before = state.thunder
      state.thunder = 0
      sound.listen(game, sea.display.cam)
      const count = sound.space.count
      state.thunder = 0.8
      sound.listen(game, sea.display.cam)
      sound.listen(game, sea.display.cam)
      state.thunder = before
      return sound.rolling && sound.space.count === count + 1 && sound.space.count <= 12
    }),
  )
  await key('m')
  assert.equal(await page.evaluate(() => lab.sound.space.count), 0)
  await key('m')
  await page.waitForFunction(() => lab.sound.space.count > 0)
  console.log('Tempestade no navegador, gotas e ondas sincronizadas')
  await page.evaluate(() => {
    const g = lab.game,
      p = g.target
    Object.assign(g.boat, { x: p.x, z: p.z + 4.3, speed: 0 })
    for (let i = 0; i < 120; i++) g.tick(1 / 60, { assist: true })
    for (let i = 0; i < 42; i++) g.tick(1 / 60)
  })
  await page.waitForFunction(() => {
    const mesh = lab.sea.scene.getObjectByName('Water')
    return (
      lab.sea.scene.getObjectByName('Passenger 0').position.z > lab.game.boat.z &&
      mesh.userData.captures > 0 &&
      mesh.material.uniforms.count.value > 0
    )
  })
  assert.deepEqual(
    await page.evaluate(() => {
      const g = lab.game,
        scene = lab.sea.scene
      const seated = scene.getObjectByName('Passenger 0'),
        swimming = scene.getObjectByName('Passenger 1')
      const hasBody = (root) =>
        !!root.getObjectByProperty('isSkinnedMesh', true)?.skeleton?.bones.length
      return [
        g.people,
        g.pending.length,
        g.survivors[0].seat,
        hasBody(seated),
        hasBody(swimming),
        seated.position.z > g.boat.z,
        swimming.position.z < g.boat.z,
      ]
    }),
    [1, 8, 0, true, true, true, true],
  )
  const errors = await page.evaluate(() => {
    const passenger = lab.sea.scene.getObjectByName('Passenger 0')
    return ['l', 'r'].map((side) => {
      const hand = passenger.getObjectByName('hand_' + side)
      const sign = side === 'l' ? 1 : -1
      const center = hand.position.clone().set(sign * 0.038, 0.094, 0.005)
      hand.localToWorld(center)
      lab.sea.boat.worldToLocal(center)
      return center.distanceTo(center.clone().set(-0.55 + sign * 0.222, 0.973, 1.01))
    })
  })
  assert.ok(
    errors.every((d) => d < 0.006),
    JSON.stringify(errors),
  )
  await checkPost(page, 'sea')
  const {checkObjectiveRoute}=await import('./objective-route-browser.mjs')
  await checkObjectiveRoute(page)
  assert.deepEqual(issues, [])
  console.log(
    'Titanic offline · reflexo, nadadores, embarque, movimento, troca de alvo, câmeras, pausa e treino OK',
  )
} finally {
  await browser.close()
}
