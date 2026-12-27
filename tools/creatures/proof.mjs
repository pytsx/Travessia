import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import drills from './drills.json' with { type: 'json' }
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: process.env.TRAVESSIA_SOFTWARE_GL
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']
    : [],
})
try {
  const page = await browser.newPage({ viewport: { width: 1330, height: 1040 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text())
      console.error(msg.text())
    }
  })
  await page.goto(pathToFileURL('dist/creature-proof.html').href)
  await page.waitForFunction(() => window.capture)
  const dir = 'dist/fox-frames'
  mkdirSync(dir, { recursive: true })
  const film = process.argv.includes('--film')
  const duration = drills.sequence.reduce((sum, cue) => sum + cue.ticks, 0)
  const ticks = film
    ? Array.from({ length: Math.ceil(duration / 2) }, (_, i) => i * 2)
    : [0, 98, 278, 445, 550, 651, 710, 939]
  if (process.argv.includes('--slope')) await page.selectOption('#grade', '0.18')
  if (process.argv.includes('--feet')) await page.check('#feet')
  let last = 0
  for (const [i, tick] of ticks.entries()) {
    const shot = await page.evaluate((n) => window.capture(n), tick - last)
    assert.equal(shot.tick, tick)
    assert.equal(shot.error, 0)
    assert.ok(shot.calls > 1)
    const path = dir + '/' + (film ? String(i).padStart(4, '0') : 'tick-' + tick) + '.jpg'
    writeFileSync(path, Buffer.from(shot.image.split(',')[1], 'base64'))
    if (!film || i % 60 === 0) console.log(path, shot.calls, await page.textContent('#mode'))
    last = tick
  }
  await page.selectOption('#trial', 'trot')
  await page.click('#step')
  assert.equal(await page.textContent('#mode'), 'Trote')
  await page.click('#cancel')
  const stopped = await page.evaluate(() => window.capture(90))
  assert.equal(stopped.tick, 91)
  assert.match(await page.textContent('#meters'), /4 de 4/)
  await page.click('#balance')
  await page.evaluate(() => window.capture(10))
  assert.match(await page.textContent('#mode'), /equilíbrio/)
  await page.screenshot({ path: 'dist/creature-controls.png' })
  assert.deepEqual(errors, [])
  console.log(browser.version(), await page.textContent('#stats'))
} finally {
  await browser.close()
}
