import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const scenes = [
  ['fox', 'pivot', 180, 1, 'flat'],
  ['fox', 'walk', 90, -1, 'slope'],
  ['fox', 'run', 45, 1, 'flat'],
  ['fox', 'walk', 'curve', 1, 'uneven'],
  ['dog', 'pivot', 180, -1, 'slope'],
]
const folder = 'dist/turn-film'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  timeout: 150000,
  args: process.env.TRAVESSIA_SOFTWARE_GL
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']
    : [],
})
try {
  const page = await browser.newPage({ viewport: { width: 1680, height: 920 }, offline: true })
  page.setDefaultTimeout(180000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  await page.goto(pathToFileURL('dist/turn-proof.html').href)
  await page.waitForFunction(() => window.turnFrame)
  console.log(browser.version())
  for (const [scene, [animal, mode, angle, sign, terrain]] of scenes.entries()) {
    if (process.argv[2] && !process.argv.slice(2).includes(String(scene))) continue
    const config = { animal, mode, angle, sign, terrain }
    const samples = []
    let duration
    for (let tick = 0; tick === 0 || tick <= duration; tick++) {
      const { jpg, ...frame } = await page.evaluate((c) => window.turnFrame(c), tick === 0 ? config : null)
      duration = frame.duration
      assert.equal(frame.tick, tick)
      assert.equal(frame.gl, 0)
      assert.equal(frame.rows.length, 3)
      assert.ok(frame.calls >= 9)
      assert.ok(frame.rows[2].error < 1e-6)
      assert.ok(frame.rows.every((row) => row.speed === frame.rows[0].speed))
      const id = scene + '-' + String(tick).padStart(4, '0')
      writeFileSync(folder + '/' + id + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'))
      samples.push(frame)
      if (tick % 30 === 0) console.log(id, frame.calls)
    }
    assert.deepEqual(errors, [])
    writeFileSync(
      folder + '/' + scene + '.json',
      JSON.stringify({ browser: browser.version(), config, samples }),
    )
    console.log(scene, samples.length)
  }
} finally {
  await browser.close()
}
