import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250))
  })
  await page.goto(pathToFileURL('dist/Travessia-VFX.html').href + '?capture', { timeout: 180000 })
  await page.evaluate(() => window.ready)
  for (const id of process.argv.slice(2)) {
    const [kind, camera, mode] = id.split('-'),
      dir = 'dist/' + id
    mkdirSync(dir, { recursive: true })
    await page.evaluate(
      ([kind, camera, mode]) => lab.select(kind, camera === 'third', mode),
      [kind, camera, mode],
    )
    const metrics = []
    const frames = process.env.TICKS
      ? process.env.TICKS.split(',').map(Number)
      : Array.from({ length: 40 }, (_, i) => i * 3 + 2)
    for (const tick of frames) {
      const start = Date.now()
      const { uri, results } = await page.evaluate((tick) => {
        lab.seek(tick)
        const canvas = document.createElement('canvas')
        canvas.width = 1536
        canvas.height = 384
        const pen = canvas.getContext('2d'),
          results = []
        for (let i = 0; i < 3; i++) {
          const r = lab.draw(i)
          pen.drawImage(lab.canvas, i * 512, 0)
          results.push({ ...r, glError: lab.gl.getContext().getError() })
        }
        return { uri: canvas.toDataURL('image/png'), results }
      }, tick)
      assert.deepEqual(errors, [])
      assert.deepEqual(
        results.map((r) => r.stock),
        [true, false, false],
      )
      assert.ok(results.every((r) => !r.glError))
      metrics.push(results)
      writeFileSync(
        dir + '/' + String(tick).padStart(3, '0') + '.png',
        Buffer.from(uri.split(',')[1], 'base64'),
      )
      writeFileSync(dir + '/metrics.json', JSON.stringify(metrics))
      console.log(
        id,
        tick,
        results.map((r) => [r.segments, r.dropped, r.lost]),
        Date.now() - start,
      )
    }
  }
} finally {
  await browser.close()
}
