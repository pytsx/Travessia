import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
const out = process.argv.includes('--video') ? 'dist/behavior-film' : 'dist/behavior'
mkdirSync(out, { recursive: true })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('request', (r) => {
    if (/^http/.test(r.url())) errors.push(r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 400))
  })
  await page.goto(pathToFileURL('dist/behavior-proof.html').href)
  await page.waitForFunction(() => window.proof)
  for (const mode of ['A', 'B']) {
    await page.evaluate(async (mode) => {
      document.getElementById('mode').value = mode
      await proof.reset()
    }, mode)
    const record = []
    for (let n = 0; n < 132; n++) {
      const row = await page.evaluate(() => proof.run(5))
      assert.equal(row.gl, 0)
      record.push(row)
      if (process.argv.includes('--video') || [0, 24, 47, 88].includes(n))
        await page.screenshot({ path: out + '/' + mode + String(n).padStart(3, '0') + '.png' })
    }
    writeFileSync(out + '/' + mode + '.json', JSON.stringify(record))
    console.log(mode, record.at(-1))
    assert.equal(record[47].actors[1][0], mode === 'A' ? 'rest' : 'escape')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
