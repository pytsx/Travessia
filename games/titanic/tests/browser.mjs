import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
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
  const page = await browser.newPage({ viewport: { width: 860, height: 520 }, offline: true })
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 500))
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url().slice(0, 100))
  })
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/test-titanic.html').href)
  const click = (selector) => page.locator(selector).evaluate((el) => el.click())
  const key = (code) => page.keyboard.press(code)
  await page.evaluate(() => {
    document.getElementById('sea').requestPointerLock = undefined
  })
  await click('#instructions')
  assert.ok(await page.locator('#help').isVisible())
  await click('#back')
  await click('#primary')
  await page.waitForFunction(
    () =>
      lab.game.time > 0 && lab.sea.scene.getObjectByName('Water')?.material.uniforms.clock.value > 0,
  )
  await page.keyboard.down('w')
  await page.waitForFunction(() => lab.game.boat.z < 71.8)
  await page.keyboard.up('w')
  await key('Tab')
  await key('v')
  assert.deepEqual(await page.evaluate(() => [lab.game.target.name, lab.third]), ['Bote 11', true])
  await key('p')
  assert.equal(await page.evaluate(() => lab.status), 'pause')
  await click('#secondary')
  await click('#secondary')
  assert.deepEqual(await page.evaluate(() => [lab.status, lab.game.training, lab.game.people]), [
    'play',
    true,
    0,
  ])
  assert.deepEqual(issues, [])
  console.log('Titanic offline · água, movimento, troca de alvo, câmeras, pausa e treino OK')
} finally {
  await browser.close()
}
