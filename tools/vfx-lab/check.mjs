import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
try {
  const page = await browser.newPage({
    offline: true,
    acceptDownloads: true,
    viewport: { width: 1440, height: 920 },
  })
  page.setDefaultTimeout(180000)
  const errors = [],
    network = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 250))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url().slice(0, 80))
  })
  const url = pathToFileURL('dist/Travessia-VFX.html').href
  await page.goto(url + '?capture')
  await page.evaluate(() => window.ready)
  await page.evaluate(() => {
    lab.select('dust')
    document.querySelector('#next').click()
  })
  await page.screenshot({ path: 'dist/vfx-ui.png' })
  const before = await page.evaluate(() => lab.dump())
  await page.evaluate(() => {
    const n = document.querySelector('#opacity')
    n.value = '.43'
    n.dispatchEvent(new Event('input'))
  })
  const changed = await page.evaluate(() => lab.dump())
  assert.notEqual(changed, before)
  const download = page.waitForEvent('download')
  await page.locator('#save').click()
  const saved = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  assert.deepEqual(saved, JSON.parse(changed))
  await page.locator('#restore').click()
  assert.equal(await page.evaluate(() => lab.dump()), before)
  await page
    .locator('#file')
    .setInputFiles({ name: 'dust.json', mimeType: 'application/json', buffer: Buffer.from(changed) })
  await page.waitForFunction((expected) => lab.dump() === expected, changed)
  await page.evaluate(() => {
    document.querySelector('#json').value = '{}'
    document.querySelector('#apply').click()
  })
  assert.equal(await page.evaluate(() => lab.dump()), changed)
  console.log('JSON offline: edit, download, restore, reopen and rejected input OK')
  const results = []
  for (const [kind, third, mode, tick] of [
    ['fire', true, 'forest', 43],
    ['fire', false, 'light', 51],
    ['fire', false, 'dark', 62],
    ['ice', false, 'mist', 43],
    ['ice', true, 'forest', 58],
    ['bolt', false, 'forest', 55],
    ['ward', true, 'light', 69],
  ]) {
    const [r, uri] = await page.evaluate(
      ({ kind, third, mode, tick }) => {
        lab.select(kind, third, mode)
        lab.seek(tick)
        return [lab.draw(2), lab.canvas.toDataURL()]
      },
      { kind, third, mode, tick },
    )
    assert.equal(r.stock, false)
    assert.equal(r.first, !third)
    assert.equal(r.lost, 0)
    assert.equal(r.dropped, 0)
    assert.ok(r.batches > 0)
    writeFileSync('dist/' + kind + '-' + mode + '-' + tick + '.png', Buffer.from(uri.split(',')[1], 'base64'))
    results.push({ kind, third, mode, ...r })
    console.log(kind, tick, mode, r.calls, r.batches)
  }
  await page.goto(url + '?capture&variant=C')
  await page.evaluate(() => window.ready)
  const solo = await page.evaluate(() => {
    lab.seek(43)
    return lab.draw(2)
  })
  assert.equal(solo.stockConstructed, false)
  assert.equal(solo.first, true)
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  writeFileSync(
    'dist/vfx-review.json',
    JSON.stringify({ results, solo, errors, network, roundtrip: true }, null, 2),
  )
  console.log('Native preview offline OK')
} finally {
  await browser.close()
}
