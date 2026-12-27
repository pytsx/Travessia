import { chromium } from 'playwright-core'
import { writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  timeout: 120000,
  args: process.env.TRAVESSIA_SOFTWARE_GL
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage']
    : [],
})
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 1366, height: 924 } })
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  await page.goto(pathToFileURL('dist/animal-proof.html').href)
  await page.waitForFunction(() => window.animalFrame)
  const film = process.argv.includes('--film')
  const dir = film ? 'dist/animal-film' : 'dist/animal-frames'
  mkdirSync(dir, { recursive: true })
  const report = []
  async function capture(n) {
    const { jpg, ...data } = await page.evaluate((n) => window.animalFrame(n), n)
    assert.equal(data.gl, 0)
    assert.equal(data.rows[0].speed, data.rows[1].speed)
    assert.ok(data.rows[1].error < 1e-5)
    assert.ok(data.calls >= 6)
    const id = String(report.length).padStart(4, '0')
    writeFileSync(dir + '/' + id + '.jpg', Buffer.from(jpg.split(',')[1], 'base64'))
    if (!film || report.length % 45 === 0) console.log(id, data.tick, data.label, data.calls)
    return data
  }
  for (const [animal, ground, sections] of [
    [
      'fox',
      'uneven',
      [
        [0, 32],
        [140, 218],
        [272, 329],
        [446, 526],
        [547, 631],
        [710, 782],
        [819, 879],
        [1134, 1200],
        [1280, 1331],
      ],
    ],
    [
      'dog',
      'slope',
      [
        [153, 222],
        [451, 524],
        [710, 786],
        [1131, 1218],
        [1260, 1317],
      ],
    ],
  ]) {
    await page.selectOption('#rig', animal)
    await page.selectOption('#ground', ground)
    let last = 0
    for (const [from, to] of sections) {
      for (let t = film ? from : Math.floor((from + to) / 2); t < to; t += film ? 3 : 2000) {
        const data = await capture(t - last)
        assert.equal(data.tick, t)
        report.push({ animal, ground, ...data })
        last = t
      }
    }
  }
  writeFileSync(dir + '/samples.json', JSON.stringify(report))
  await page.screenshot({ path: dir + '/panel.png' })
  await page.selectOption('#ground', 'flat')
  await page.selectOption('#motion', 'forward')
  await page.click('#step')
  await page.click('#cancel')
  const stopped = await page.evaluate(() => window.animalFrame(70, false))
  assert.equal(stopped.tick, 71)
  assert.equal(stopped.rows[1].speed, 0)
  await page.click('#cancel')
  await page.click('#jump')
  const jump = await page.evaluate(() => window.animalFrame(8, false))
  assert.equal(jump.rows[1].gait, 'jump')
  assert.equal(
    jump.rows[1].feet.reduce((a, b) => a + b),
    0,
  )
  assert.deepEqual(errors, [])
  console.log(browser.version(), report.length, 'frames')
} finally {
  await browser.close()
}
