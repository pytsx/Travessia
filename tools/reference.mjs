import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { actorMeshes } from './optimize-actors.mjs'
import { boundaries } from './boundaries.mjs'
import assert from 'node:assert/strict'

const baseline = 'tests/reference-images.json'
const update = process.argv.includes('--update')
let reference = update ? null : JSON.parse(readFileSync(baseline, 'utf8'))
const budget = { fps: 30, p95Ms: 1000 / 30 + 0.2, heapMiB: 192, loadMs: 8000, imageMAE: 3 }
const reports = []
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--enable-precise-memory-info', '--enable-unsafe-swiftshader'],
})
try {
  for (const id of readdirSync('games').sort()) {
    const bundle = await build({
      stdin: { contents: `import { gameSpec } from './games/${id}/game.js'
        import { reference } from './tools/reference-scene.js'
        window.result = reference(gameSpec)`, resolveDir: process.cwd() },
      bundle: true, write: false, minify: true, target: 'es2022',
      loader: { '.gz': 'binary', '.webp': 'dataurl' },
      plugins: [actorMeshes, boundaries(id)],
    })
    const page = await browser.newPage({ offline: true, viewport: { width: 640, height: 360 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.setContent('<style>body{margin:0}</style><canvas></canvas><script>window.referenceStart=performance.now()</script>')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const { images, heapBytes, ...report } = await page.evaluate(() => window.result)
    await page.close()
    assert.deepEqual(errors, [])
    assert.equal(report.id, id)
    assert.equal(report.frames, 90)
    assert.notEqual(images[0], images[1])
    reference ??= images
    const errorsPerCamera = images.map((image, index) => {
      const actual = Buffer.from(image, 'base64'), expected = Buffer.from(reference[index], 'base64')
      assert.equal(actual.length, expected.length)
      return actual.reduce((sum, v, i) => sum + Math.abs(v - expected[i]), 0) / actual.length
    })
    report.imageMAE = Math.max(...errorsPerCamera)
    report.heapMiB = heapBytes == null ? null : heapBytes / 1048576
    reports.push(report)
  }
  console.table(reports)
  mkdirSync('dist', { recursive: true })
  writeFileSync('dist/reference.json', JSON.stringify({ budget, reports }, null, 2))
  for (const row of reports) {
    assert.ok(row.imageMAE <= budget.imageMAE, 'Visual regression in ' + row.id)
    if (row.meanFps < budget.fps || row.p95FrameMs > budget.p95Ms ||
        row.heapMiB == null || row.heapMiB > budget.heapMiB || row.loadMs > budget.loadMs) {
      console.warn('Fora do orçamento de referência: ' + row.id)
      if (process.argv.includes('--strict')) process.exitCode = 1
    }
  }
  if (update) writeFileSync(baseline, JSON.stringify(reference, null, 2) + '\n')
} finally {
  await browser.close()
}
