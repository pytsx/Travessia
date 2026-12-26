import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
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
  const page = await browser.newPage({ viewport: { width: 320, height: 180 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/i.test(m.text()))
      errors.push(m.text().slice(0, 300))
  })
  const result = await build({
    entryPoints: ['tests/daylight.fixture.js'],
    bundle: true,
    format: 'iife',
    globalName: 'fixture',
    write: false,
  })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const report = await page.evaluate(() => fixture.probe())
  console.log(JSON.stringify(report))
  for (const row of report) {
    assert(row.lit)
    for (const [i, channels] of row.channels.entries()) {
      if (i >= 10) assert.deepEqual(channels, [0, 0, 0])
      else if (i % 2) assert.deepEqual(channels, [0, 1, 0])
      else assert.deepEqual(channels, [1, 0, i === 0 ? 5 : 0])
    }
    for (const { image, fog } of row.snapshots) {
      assert(image.max <= 1, JSON.stringify(image))
      assert(fog.max <= 1, JSON.stringify(fog))
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    'Composição estática/dinâmica sem consultas UNPACK, cobertura alfa e PCF equivalentes nas três qualidades',
  )
} finally {
  await browser.close()
}
