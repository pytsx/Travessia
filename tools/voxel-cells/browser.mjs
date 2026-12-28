import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

export const url = pathToFileURL(resolve('dist/Travessia-Celulas.html')).href + '?proof'
export const launch = () =>
  chromium.launch({
    executablePath: process.env.CHROME_BIN || undefined,
    args: ['--enable-unsafe-swiftshader', '--no-sandbox'],
  })
const dir = 'dist/celulas'
async function run(browser, touch) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 })
  const errors = [],
    network = [],
    states = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 512))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url())
  })
  await page.addInitScript(() => {
    window.trusted = 0
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (e.isTrusted) ++window.trusted
      },
      true,
    )
  })
  const label = touch ? 'Toque' : 'Desktop'
  async function settled() {
    await page.waitForFunction(() => window.cedro && !cedro.state().moving)
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  }
  async function button(id) {
    const el = page.locator('#' + id)
    assert.ok(await el.isEnabled(), id + ' is disabled')
    if (touch) await el.tap()
    else await el.click()
    if (id !== 'walk') await settled()
  }
  async function state(name, shot = false) {
    await settled()
    const s = await page.evaluate(() => cedro.state())
    const { stats, mode, snapshot, cargo, drawCalls, colliders, camera, glError, selection } = s
    assert.equal(glError, 0)
    assert.equal(colliders, stats.render)
    states.push({
      name,
      mode,
      selection,
      revision: snapshot.revision,
      triangles: stats.triangles,
      drawCalls,
      colliders,
      carried: cargo?.massKg ?? 0,
      deltas: snapshot.deltas.length,
      camera,
    })
    if (shot) await page.screenshot({ path: dir + '/' + label + '-' + name + '.png' })
    return s
  }
  await page.goto(url)
  const initial = await state('Inicio', true)
  assert.equal(initial.mode, 'B')
  const [x, y] = [viewport.width * 0.46, viewport.height * 0.47]
  if (touch) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  assert.notDeepEqual((await state('Escolha')).selection, initial.selection)
  await button('seam')
  const seam = await state('Fronteira', !touch)
  assert.deepEqual(seam.selection, [16, 8, 8])
  await button('primary')
  const cut = await state('Retirada', true)
  assert.equal(cut.cargo.massKg, 193.75)
  assert.equal(cut.snapshot.deltas.length, 1)
  await button('save')
  const trusted = await page.evaluate(() => window.trusted)
  await page.reload()
  await settled()
  await button('open')
  const opened = await state('Reaberto', !touch)
  assert.deepEqual(opened.snapshot, cut.snapshot)
  assert.deepEqual(opened.cargo, cut.cargo)
  await button('seam')
  await button('return')
  const back = await state('Restituicao', !touch)
  assert.deepEqual(back.snapshot, { ...initial.snapshot, revision: 2 })
  assert.deepEqual(back.stats.triangles, initial.stats.triangles)
  await button('primary')
  await button('target')
  assert.deepEqual((await state('Destino')).selection, [13, 8, 8])
  await button('primary')
  const moved = await state('Transporte', true)
  assert.equal(moved.snapshot.carried.length, 0)
  assert.equal(moved.snapshot.deltas.length, 2)
  await button('save')
  await button('roof')
  await button('primary')
  const hole = await state('Abertura', true)
  assert.equal(hole.snapshot.revision, 5)
  await button('open')
  assert.deepEqual((await state('Retomada')).snapshot, moved.snapshot)
  await button('whole')
  await button('a')
  const a = await state('Campo', !touch)
  assert.deepEqual(a.camera, initial.camera)
  assert.equal(a.stats.triangles, initial.stats.triangles)
  assert.equal(a.drawCalls, initial.drawCalls)
  await button('primary')
  assert.equal((await state('Esfera', !touch)).snapshot.revision, 1)
  await button('b')
  assert.deepEqual((await state('Independencia')).snapshot, moved.snapshot)
  await button('walk')
  await page.waitForFunction(() => cedro.state().player?.x < 2.5)
  const walking = await state('Caverna', true)
  assert.ok(walking.player.grounded)
  await button('whole')
  const events = trusted + (await page.evaluate(() => window.trusted))
  await page.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  return { viewport, events, errors, network, states }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mkdir(dir, { recursive: true })
  const browser = await launch()
  try {
    const report = { chromium: browser.version() }
    for (const [label, t] of [
      ['desktop', false],
      ['touch', true],
    ]) {
      report[label] = await run(browser, t)
      console.log(label, report[label].events, 'trusted events')
    }
    await writeFile(dir + '/browser.json', JSON.stringify(report, null, 2) + '\n')
  } finally {
    await browser.close()
  }
}
