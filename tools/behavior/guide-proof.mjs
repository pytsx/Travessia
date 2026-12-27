import { chromium } from 'playwright-core'
import { actorMeshes } from '../optimize-actors.mjs'
import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const dir = 'dist/guide-proof'
mkdirSync(dir, { recursive: true })
const js = await build({
  entryPoints: ['tools/behavior/guide-stage.js'],
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  target: 'es2022',
  plugins: [actorMeshes],
  loader: { '.gz': 'binary', '.webp': 'dataurl' },
  define: { __TEST__: 'false' },
})
writeFileSync(
  dir + '/stage.html',
  `<!doctype html><meta charset="utf-8"><style>body{background:#141c1d;color:#e9f1e8;font:17px system-ui;margin:24px 16px}header,section{display:flex;justify-content:space-between;align-items:center}header{margin:0 18px 20px}h1{font-size:32px;font-weight:500;letter-spacing:-1px;margin:4px 0}small,#tick{color:#c0ef90;font:15px monospace}section span{width:33%;text-align:center;margin-top:18px}p{color:#a7b5b6;font-size:15px;text-align:center}b{color:#c0ef90;font-weight:500}canvas{border-radius:16px}</style><header><div><small>TRAVESSIA &nbsp; / &nbsp; DIVINA COMÉDIA</small><h1>Virgílio durante a tempestade</h1></div><div id="tick"></div></header><canvas></canvas><section><span>A &nbsp; Original</span><span>B &nbsp; Receita equivalente</span><span><b>C &nbsp; <i id="action"></i></b></span></section><p>Seed 234890 · Mesmos comandos e câmera · Personagens isolados do cenário para comparar o olhar</p><script>` +
    js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script>',
)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  page.on('console', (m) => console.log(m.text().slice(0, 400)))
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto(pathToFileURL(dir + '/stage.html').href, { timeout: 120000 })
  await page.waitForFunction(() => !!window.run, null, { timeout: 90000 })
  const trace = []
  for (let frame = 0; frame < 48; frame++) {
    const row = await page.evaluate((n) => window.run(n), frame === 0 ? 414 : 4)
    assert.equal(row.gl, 0)
    const [a, b, c] = row.frames
    assert.deepEqual(a.pose, b.pose)
    for (const other of [b, c]) {
      assert.deepEqual(a.position, other.position)
      assert.deepEqual(a.camera, other.camera)
    }
    trace.push(row)
    await page.screenshot({ path: dir + '/' + String(frame).padStart(3, '0') + '.png' })
  }
  writeFileSync(dir + '/trace.json', JSON.stringify(trace))
  const peak = trace.find((r) => r.tick === 506)
  assert.notDeepEqual(peak.frames[0].pose, peak.frames[2].pose)
  assert.equal(trace.at(-1).frames[2].state, 'companion')
  console.log(
    'Native Cast A/B same head, A/B/C same trajectory and camera, peak pitch',
    peak.frames.map((f) => f.pitch),
  )
} finally {
  await browser.close()
}
