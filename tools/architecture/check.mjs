import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 980 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.log(m.text().slice(0, 200))
      errors.push(m.text())
    }
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(pathToFileURL('dist/Travessia-Arquitetura.html').href)
  await page.waitForSelector('#catalog button')
  const wait = () =>
    page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
    )
  await wait()
  await page.screenshot({ path: 'dist/Modelo.png' })
  await page.click('#gallery')
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.card img').length === 4 &&
      [...document.querySelectorAll('.card img')].every((img) => img.complete && img.naturalWidth),
  )
  const images = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.card img'), (i) => i.src),
  )
  assert.ok(images.every((i) => i.length > 30000))
  assert.equal(new Set(images).size, 4)
  await page.screenshot({ path: 'dist/Travessia-Arquitetura.png', fullPage: true })
  await page.screenshot({ path: 'dist/architecture.jpg', type: 'jpeg', quality: 88, fullPage: true })
  await page.locator('.card').last().click()
  assert.equal(await page.textContent('#title'), 'Passarela')
  const canvas = page.locator('#view')
  const snapshots = []
  for (const b of ['Modelo', 'Colisões', 'Encaixes']) {
    await page.getByRole('button', { name: b, exact: true }).click()
    await wait()
    const png = await canvas.screenshot()
    assert.ok(png.length > 10000)
    assert.ok(!snapshots.some((x) => x.equals(png)))
    snapshots.push(png)
  }
  const getFile = async (id) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)])
    return download.path()
  }
  const saved = await getFile('save'),
    raw = readFileSync(saved, 'utf8')
  assert.deepEqual(
    JSON.parse(raw),
    JSON.parse(readFileSync('tools/architecture/recipes/passarela.json', 'utf8')),
  )
  const doc = JSON.parse(raw)
  doc.seed++
  await page.fill('#json', JSON.stringify(doc))
  await page.click('#apply')
  assert.match(await page.textContent('#status'), /Seed 92/)
  await page.fill('#json', '{}')
  await page.click('#apply')
  await page.waitForSelector('#status.error')
  await page.setInputFiles('#file', saved)
  await page.waitForFunction((t) => document.querySelector('#json').value === t, raw)
  assert.equal(await canvas.evaluate((c) => c.getContext('webgl2').getError()), 0)
  const files = ['casa', 'escada', 'pavilhao', 'passarela']
  for (const [i, name] of files.entries()) {
    await page.locator('#catalog button').nth(i).click()
    const expected = Number((await page.textContent('#triangles')).replaceAll('.', ''))
    const glb = readFileSync(await getFile('glb'))
    assert.equal(glb.readUInt32LE(0), 0x46546c67)
    assert.equal(glb.readUInt32LE(4), 2)
    assert.equal(glb.readUInt32LE(8), glb.length)
    const info = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString())
    assert.ok(info.meshes.length >= 3 && info.buffers.every((b) => !b.uri))
    assert.ok(info.images.every((img) => img.bufferView != null && !img.uri))
    const triangles = info.meshes
      .flatMap((m) => m.primitives)
      .reduce((n, prim) => n + info.accessors[prim.indices].count / 3, 0)
    assert.equal(triangles, expected)
    writeFileSync('dist/' + name + '.glb', glb)
    console.log(name, triangles, glb.length)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await wait()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  console.log('WebGL, four captures, box and port overlays, isolated JSON/GLB exports and re-import OK')
} finally {
  await browser.close()
}
