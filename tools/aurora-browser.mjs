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
      Object.assign(aurora.s.car, { z: 31, speed: 40 })
      aurora.monitor.reset('aurora')
    })
    // Software rendering can take over 20 seconds to drive this route in CI.
    const software = await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      return debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    })
    await page.waitForFunction(() => aurora.s.car.z <= -131, undefined, {
      timeout: software ? 120000 : 20000,
    })
    const result = await page.evaluate(() => {
      const { s, monitor } = aurora
      const { meanFps, missed, worst, frames, last, totalsMs } = monitor.report()
      const gl = document.querySelector('canvas').getContext('webgl2')
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        shadowsMs:
          Object.entries(totalsMs)
            .filter(([key]) => key.startsWith('sombras'))
            .reduce((n, [, ms]) => n + ms, 0) / frames,
        renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        frames,
        meanFps,
        missed,
        worst: worst.ms,
        load: last.events.carga,
        sectors: last.events.setores,
        z: s.car.z,
        driving: s.driving,
        heap: monitor.stats.heapBytes,
      }
    })
    console.log(result)
    assert(result.driving && result.z < -100 && result.sectors.removidos > 0)
    assert(
      await page.evaluate(
        () => aurora.s.score === 1 && !aurora.v.people.player.root.getObjectByName('Encomenda'),
      ),
    )
    await page.keyboard.up('Shift')
    await page.keyboard.up('w')
    assert.equal(result.load[0], n)
  }
  if (process.env.SNAP) await page.screenshot({ path: 'output/playwright/noite.png' })
  await page.keyboard.press('p')
  assert(await page.locator('article').isVisible())
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
