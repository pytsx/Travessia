import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args:
    process.env.GI_HARDWARE === '1'
      ? []
      : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 }, offline: true })
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/i.test(m.text())) errors.push(m.text())
  })
  const baseline = process.env.GI_BASELINE === '1'
  const result = await build({
    entryPoints: ['tests/indirect.fixture.js'],
    bundle: true,
    write: false,
    globalName: 'fixture',
    define: { __PROBES__: String(!baseline) },
    inject: baseline ? [] : ['tests/indirect.inject.js'],
  })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const { before, after, ...report } = await page.evaluate(
    (ms) => fixture.probe(ms),
    Number(process.env.GI_MS || 0),
  )
  console.log(report)
  assert.deepEqual(errors, [])
  if (process.env.GI_IMAGES) {
    for (const [name, data] of [
      [baseline ? 'A' : 'B', before],
      ['C', after],
    ])
      if (data)
        writeFileSync(
          process.env.GI_IMAGES + '/' + name + '.png',
          Buffer.from(data.split(',')[1], 'base64'),
        )
  }
  if (!baseline) {
    assert.equal(report.stats.active, 1)
    assert.equal(report.stats.slices, 18)
    assert(report.left[0] > report.left[2] + 2)
    assert(report.right[2] > report.right[0] + 2)
    assert.equal(report.rebuilds, 4)
    assert.equal(new Set(report.textures).size, 1)
    assert(report.restored)
  }
} finally {
  await browser.close()
}
