import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 960 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(pathToFileURL('dist/attributes.html').href)
  const txt = (id) => page.textContent('#' + id),
    click = (id) => page.click('#' + id)
  await page.waitForFunction(
    () =>
      document.querySelector('#phase').textContent === 'Pronto' ||
      document.querySelector('#warning').textContent,
  )
  assert.equal(await txt('warning'), '')
  await click('reserve')
  await click('settle')
  assert.equal(await txt('energy'), '50')
  await click('slow')
  await click('charge')
  assert.equal(await txt('speed'), '3,75')
  await page.screenshot({ path: 'dist/attributes.png', fullPage: true })
  await click('play')
  await page.waitForFunction(
    () => Number(document.querySelector('#tick').textContent.split(' ')[1]) >= 35,
  )
  await click('play')
  const tick = await txt('tick')
  assert.equal(await txt('phase'), 'Em pausa')
  assert.ok(Number(await txt('energy')) >= 55)
  assert.notEqual(await txt('distance'), '0')
  await page.locator('#scrub').press('End')
  assert.match(await txt('preview'), /0 ativo/)
  await page.locator('#scrub').press('Home')
  assert.match(await txt('preview'), /1 ativo/)
  assert.equal(await txt('tick'), tick)
  await click('step')
  assert.equal(Number((await txt('tick')).split(' ')[1]), Number(tick.split(' ')[1]) + 1)
  await page.locator('#edit summary').click()
  const recipe = JSON.parse(await page.inputValue('#editor'))
  recipe.attributes[0].current = 42
  await page.fill('#editor', JSON.stringify(recipe))
  await click('apply')
  assert.equal(await txt('energy'), '42')
  const [download] = await Promise.all([page.waitForEvent('download'), click('save')])
  const path = await download.path()
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), recipe)
  await click('original')
  assert.equal(await txt('energy'), '70')
  await page.setInputFiles('#file', path)
  await page.waitForFunction(() => document.querySelector('#energy').textContent === '42')
  await page.fill('#editor', '{"version":2}')
  await click('apply')
  assert.match(await txt('warning'), /Invalid attributes/)
  assert.equal(await txt('energy'), '42')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.deepEqual(errors, [])
  console.log({ offline: true, tick, reopened: await txt('energy'), errors })
} finally {
  await browser.close()
}
