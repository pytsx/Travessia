// Run after node tools/build.mjs --test divina-comedia
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const out = process.argv[2] || 'output/magia'
mkdirSync(out, { recursive: true })
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || (existsSync(chrome) ? chrome : undefined),
  args: ['--enable-precise-memory-info'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 500))
  })
  await page.addInitScript(() => {
    window.frame = requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) =>
      window.frame((t) => {
        if (!window.manual) fn(t)
      })
  })
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await page.getByRole('button', { name: 'Campanha', exact: true }).click()
  await page.locator('#name').fill('Teste')
  await page
    .getByRole('button', { name: 'Iniciar campanha', exact: true })
    .evaluate((b) => b.click())
  await page.waitForFunction(
    () => lab.audio.played.recorded > 0 && document.querySelector('#loading').hidden,
  )
  await page.keyboard.press('Space')
  await page.waitForFunction(() => lab.game.mode === 'play')
  const config = await page.evaluate(() => {
    window.manual = true
    const { game: g, view: v } = lab
    // Rebuild a fixed field without starting the asynchronous campaign transition.
    const dispatch = g.send
    g.send = () => {}
    g.data.seeds[0] = 234890
    g.load(0)
    g.send = dispatch
    g.mode = 'play'
    lab.settings.third = false
    v.build(g)
    v.display.adapt = () => 1
    v.resize()
    const gl = v.gl.getContext()
    v.gl.info.autoReset = false
    const gpu = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      seed: g.seed,
      quality: lab.settings.quality,
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      renderer: gpu && gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL),
    }
  })
  const stages = []
  for (const count of [0, 12, 48, 128, 512, 0]) {
    const { row, image } = await page.evaluate(async (count) => {
      const { view: v, game: g } = lab,
        p = g.p
      const intervals = [],
        cpu = [],
        calls = [],
        triangles = []
      g.shots.length = 0
      for (let i = 0; i < count; i++) {
        g.shoot(p, null, ['fire', 'ice', 'holy', 'enemy'][i % 4], 0)
      }
      let last,
        maxDrops = 0,
        maxUsed = 0
      const next = () => new Promise((resolve) => window.frame(() => resolve(performance.now())))
      for (let k = -30; k <= 90; k++) {
        const now = await next()
        if (k > 0) intervals.push(now - last)
        last = now
        p.pitch = -0.04
        p.yaw = g.view.yaw = g.view.pitch = 0
        p.castDuration = 0.33
        p.cast = count ? Math.max(0, 0.33 - ((k + 60) % 30) / 60) : 0
        p.castKind = 'fire'
        for (const [i, b] of g.shots.entries()) {
          const u = ((i * 41 + k + 60) % 90) / 90
          const d = 3 + u * 23
          b.x = p.x + Math.sin(i * 2.4) * d * 0.67
          b.z = p.z - d
          b.y = g.eye(p) + Math.cos(i * 1.4) * d * 0.16
          b.life = 3.5 - u
          if (u === 0) v.sparks({ at: b, kind: b.kind, n: 14 })
        }
        v.gl.info.reset()
        const start = performance.now()
        v.draw(1 / 60)
        maxDrops = Math.max(maxDrops, v.magic.presentationDropped)
        maxUsed = Math.max(maxUsed, v.magic.presentationSegments)
        if (k >= 0) {
          cpu.push(performance.now() - start)
          calls.push(v.gl.info.render.calls)
          triangles.push(v.gl.info.render.triangles)
        }
      }
      v.cast.hero.group.traverse((o) => {
        if (!o.matrixWorld.elements.every(Number.isFinite))
          throw Error('Transformação inválida: ' + o.name)
      })
      const q = (a, n) => +a.sort((a, b) => a - b)[Math.floor(a.length * n)].toFixed(2)
      const row = {
        count,
        fps: +((1000 * intervals.length) / intervals.reduce((a, b) => a + b)).toFixed(1),
        p50ms: q(intervals, 0.5),
        p95ms: q(intervals, 0.95),
        over50ms: intervals.filter((v) => v > 50).length,
        cpuP95ms: q(cpu, 0.95),
        calls: q(calls, 0.5),
        triangles: q(triangles, 0.5),
        heapMiB: Math.round(performance.memory?.usedJSHeapSize / 1048576) || null,
        geometries: v.gl.info.memory.geometries,
        programs: v.gl.info.programs.length,
        effects: { peak: maxUsed, dropped: maxDrops, capacity: v.magic.presentationCapacity },
        glError: v.gl.getContext().getError(),
      }
      return { row, image: v.gl.domElement.toDataURL() }
    }, count)
    console.log(row)
    assert.equal(row.glError, 0)
    assert.equal(row.effects.dropped, 0)
    assert.deepEqual(errors, [])
    writeFileSync(
      out + '/' + stages.length + '-' + count + '.png',
      Buffer.from(image.split(',')[1], 'base64'),
    )
    stages.push(row)
  }
  console.log(config)
  assert.deepEqual(errors, [])
  assert.equal(stages.at(-1).geometries, stages[0].geometries)
  writeFileSync(out + '/report.json', JSON.stringify({ config, stages }, null, 2) + '\n')
} finally {
  await browser.close()
}
