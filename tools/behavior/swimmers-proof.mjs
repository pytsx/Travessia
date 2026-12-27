import { chromium } from 'playwright-core'
import { actorMeshes } from '../optimize-actors.mjs'
import { build } from 'esbuild'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const dir = 'dist/boat-check/'
mkdirSync(dir, { recursive: true })
const js = await build({
  entryPoints: ['tools/behavior/swimmers-stage.js'],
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
  dir + 'boat.html',
  `<!doctype html><meta charset="utf-8"><style>body{background:#111d27;color:#edf7fa;font:18px system-ui;margin:24px 16px}header,section{display:flex;justify-content:space-between;align-items:center}header{margin:0 18px 20px}h1{font-size:32px;font-weight:500;letter-spacing:-1px;margin:4px 0}small,#tick{color:#9cdef1;font:15px monospace}section span{width:50%;text-align:center;margin-top:18px}p{color:#a7bdca;font-size:16px;text-align:center}b{color:#9cdef1;font-weight:500}canvas{display:block;border-radius:16px;width:616px;height:460px}</style><header><div><small>TRAVESSIA &nbsp; / &nbsp; TITANIC &nbsp; / &nbsp; ⅓ da velocidade</small><h1>O resgate de Alice</h1></div><div id="tick"></div></header><section><canvas></canvas><canvas></canvas></section><section><span>A &nbsp; Original</span><span><b>B &nbsp; <span id="action"></span></b></span></section><p id="result"></p><script>` +
    js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script>',
)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (e) => console.log(e.text().slice(0, 300)))
  await page.goto(pathToFileURL(dir + 'boat.html').href, { timeout: 90000 })
  await page.waitForFunction(() => window.error || !!window.next, null, { timeout: 90000 })
  const trace = []
  for (let i = 0; i < 44; i++) {
    const r = await page.evaluate(
      (n) => {
        if (window.error) throw Error(window.error)
        return window.next(n)
      },
      i === 0 ? 252 : 3,
    )
    trace.push(r)
    await page.screenshot({ path: dir + String(i).padStart(3, '0') + '.png', timeout: 60000 })
    console.log(i, r.tick, r.kind)
  }
  if (!trace.some((r) => r.kind === 'retreat') || !trace.some((r) => r.kind === 'follow'))
    throw Error('Expected both decisions')
  writeFileSync(dir + 'titanic.json', JSON.stringify(trace))
} finally {
  await browser.close()
}
