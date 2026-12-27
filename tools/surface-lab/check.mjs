import './build.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { surfaceBytes, surfaceRecipe, surfacePresets } from '@travessia/engine/pbr-surfaces'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--disable-dev-shm-usage',
  ],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1360, height: 1024 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/Travessia-Materiais.html').href)
  const stats = () => page.locator('#stats').evaluate((el) => JSON.parse(el.dataset.metrics))
  const capture = () =>
    page.locator('#view').evaluate((canvas) => {
      const ctx = canvas.getContext('2d')
      const w = canvas.width,
        h = canvas.height
      const data = ctx.getImageData(0, 0, w, h).data
      let delta = 0
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w / 2; x++) {
          const k = 4 * (y * w + x)
          delta += Math.abs(data[k] - data[k + w * 2])
        }
      return { url: canvas.toDataURL('image/jpeg', 0.94), delta: delta / ((w * h) / 2) }
    })
  await page.screenshot({ path: 'dist/Travessia-Painel-PBR.png', fullPage: true })
  await page.click('#reset')
  assert.ok((await capture()).delta < 0.1, 'Identical materials should match pixel for pixel')
  assert.equal((await stats()).bytes, surfaceBytes(1))
  await page.selectOption('#blend', 'metal')
  await page.fill('#seed', '369')
  await page.press('#seed', 'Tab')
  const save = async () => {
    const pending = page.waitForEvent('download')
    await page.click('#export')
    return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  }
  const recipe = await save()
  assert.equal(recipe.blend, 'metal')
  assert.equal(recipe.seed, 369)
  assert.deepEqual(recipe, surfaceRecipe(recipe))
  const load = (json) =>
    page.setInputFiles('#file', {
      name: 'material.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(json)),
    })
  await page.click('[data-preset=soil]')
  await load(recipe)
  await page.waitForSelector('#status:text("Receita B carregada.")')
  assert.deepEqual(await save(), recipe)
  await load({ ...recipe, version: 2 })
  await page.waitForSelector('#status[data-error]')
  assert.deepEqual(await save(), recipe)
  const rows = [],
    metrics = []
  for (const id of Object.keys(surfacePresets)) {
    await page.click('[data-preset=' + id + ']')
    const samples = []
    for (let i = 0; i < 3; i++) {
      await page.locator('#lights button').nth(i).click()
      const m = await stats()
      assert.equal(m.index, i)
      assert.equal(m.bytes, 2 * surfaceBytes(1))
      const { url, delta } = await capture()
      assert.ok(delta > 0.1, id + ' A/B')
      samples.push(url)
      metrics.push({ id, ...m })
    }
    assert.equal(new Set(samples).size, 3)
    console.log(id, metrics.at(-1))
    rows.push({ name: await page.textContent('#title'), samples })
  }
  assert.equal(new Set(rows.flatMap((r) => r.samples)).size, 30)
  const sheet = await browser.newPage({ offline: true, viewport: { width: 1800, height: 1000 } })
  await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
 body{margin:40px;background:#111415;color:#f6f6ef;font:18px system-ui}h1{font-size:40px;letter-spacing:-1px;margin:10px 0}p{color:#c7cecf;margin:8px 0 28px}small{color:#d6ee91;letter-spacing:.15em}main{display:grid;grid-template-columns:142px repeat(3,1fr);gap:13px;align-items:center}img{width:100%;border-radius:8px;display:block}strong{font-size:18px}b{text-align:center;display:block;color:#d6ee91;font-size:20px}section{position:relative}span{position:absolute;top:9px;left:12px;font-size:14px;color:#fff}span+span{left:52%}</style>
 <small>TRAVESSIA　 /　 PBR 01</small><h1>Superfícies sob três iluminações</h1>
 <p>A　Original　　 B　Desgaste 51% · sujeira 46% · rugosidade +0,16 (máx. 1)　　 |　　 Seed 42 · 256 × 256 por mapa · câmera fixa</p>
 <main><div></div><b>Dia</b><b>Entardecer</b><b>Luz fria</b>${rows.map(({ name, samples }) => '<strong>' + name + '</strong>' + samples.map((src) => '<section><img src="' + src + '"><span>A</span><span>B</span></section>').join('')).join('')}</main>`)
  await sheet.evaluate(() => Promise.all([...document.images].map((img) => img.decode())))
  await sheet.screenshot({ path: 'dist/Travessia-Superficies.png', fullPage: true })
  await sheet.close()
  const memory = {}
  for (const q of [0, 2, 1, 0, 2, 1, 0, 2, 1]) {
    await page.selectOption('#quality', String(q))
    const m = await stats()
    assert.equal(m.quality, q)
    assert.equal(m.bytes, 2 * surfaceBytes(q))
    assert.ok((await capture()).delta > 0.1)
    assert.ok(m.calls > 0 && m.calls <= 36)
    const current = [m.textures, m.geometries, m.programs]
    if (memory[q]) assert.deepEqual(current, memory[q])
    memory[q] = current
    console.log('cycle', m)
    metrics.push({ id: 'cycle', ...m })
  }
  for (const q of [0, 2]) {
    await page.selectOption('#quality', String(q))
    for (const id of Object.keys(surfacePresets)) {
      await page.click('[data-preset=' + id + ']')
      const m = await stats()
      assert.equal(m.quality, q)
      assert.equal(m.bytes, 2 * surfaceBytes(q))
      assert.deepEqual([m.textures, m.geometries, m.programs], memory[q])
      assert.ok(m.calls > 0 && m.calls <= 36)
      assert.ok((await capture()).delta > 0.1, id + ' A/B profile ' + q)
      metrics.push({ id, ...m })
      console.log(id, 'profile', q, 'ok')
    }
  }
  assert.deepEqual(errors, [])
  await writeFile('dist/pbr-metrics.json', JSON.stringify(metrics, null, 2))
  console.log('Offline · 30 light/material pairs · JSON · 9 quality switches OK')
} finally {
  await browser.close()
}
