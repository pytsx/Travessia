import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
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
const dir = mkdtempSync(join(tmpdir(), 'travessia-'))
const errors = []
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1100, height: 800 } })
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/test-studio.html').href + '?view=scenes')
  async function save(button, name) {
    const file = join(dir, name)
    const [download] = await Promise.all([page.waitForEvent('download'), page.click(button)])
    await download.saveAs(file)
    return file
  }
  for (const game of ['divina-comedia', 'titanic']) {
    const sea = game === 'titanic'
    await page.selectOption('#game', game)
    await page.fill('#title', 'Cena </script><script>window.unsafe=true</script>')
    await page.fill('#seed', '78314')
    await page.press('#seed', 'Tab')
    await page.selectOption('#weather', 'rain')
    await page.selectOption('#first', sea ? 's1' : 'f2')
    await page.selectOption('#selection', sea ? 's1' : 'f2')
    await page.fill('#x', sea ? '-25' : '12')
    await page.press('#x', 'Tab')
    await page.click('#undo')
    await page.click('#redo')
    const path = await save('#save', game + '.json')
    const original = readFileSync(path, 'utf8')
    const doc = JSON.parse(original)
    assert.equal(doc.terrain.seed, 78314)
    assert.equal(doc.entities.find((e) => e.id === doc.mission.first).x, sea ? -25 : 12)
    await page.click('#undo')
    await page.setInputFiles('#file', path)
    await page.waitForFunction(
      (x) => Number(document.querySelector('#x').value) === x,
      sea ? -25 : 12,
    )
    assert.equal(readFileSync(await save('#save', 'again.json'), 'utf8'), original)
    await page.click('#preview')
    await page
      .frameLocator('iframe')
      .locator(sea ? '#primary' : '#menu button')
      .first()
      .waitFor({ state: 'attached' })
    if (!sea) {
      const frame = page.frameLocator('#game-frame')
      await frame.getByRole('button', { name: 'Jogar capítulo' }).evaluate((b) => b.click())
      await frame.locator('#hud').waitFor({ state: 'visible' })
      if (process.env.STUDIO_GAME_SCREENSHOT) await page.screenshot({ path: process.env.STUDIO_GAME_SCREENSHOT })
      await page.selectOption('#weather', 'fog')
      await page.click('#apply-preview')
      const wait = frame.getByRole('button', { name: 'Jogar capítulo' })
      await wait.waitFor()
      await page.selectOption('#chapter', '3')
      await page.selectOption('#weather', 'storm')
      await page.click('#scene-map')
      const projectFile = await save('#project-save', 'campaign.json')
      const campaign = JSON.parse(readFileSync(projectFile, 'utf8'))
      assert.equal(campaign.chapters.length, 8)
      assert.equal(campaign.chapters[3].terrain.weather, 'storm')
      await page.setInputFiles('#file', projectFile)
      await page.waitForFunction(() => document.querySelector('#chapter').value === '0')
    } else await page.click('#scene-map')
    const file = await save('#export', game + '.html')
    const play = await browser.newPage({ offline: true, viewport: { width: 480, height: 270 } })
    play.setDefaultTimeout(90000)
    play.on('pageerror', (err) => errors.push(err.message))
    await play.addInitScript(() => {
      Element.prototype.requestPointerLock = undefined
    })
    await play.goto(pathToFileURL(file).href)
    assert.equal(await play.evaluate(() => !!window.unsafe), false)
    await play.waitForFunction(
      (sea) => !document.querySelector(sea ? '#primary' : '#menu button')?.disabled,
      sea,
      { polling: 100 },
    )
    await play
      .locator(sea ? '#primary' : '#menu button')
      .first()
      .evaluate((b) => b.click())
    if (!sea) {
      await play
        .getByRole('button', { name: 'Iniciar campanha', exact: true })
        .evaluate((b) => b.click())
      assert.equal(await play.locator('#travessia-studio-start').count(), 0)
    }
    await play.waitForFunction(
      (sea) => window.lab?.game && (sea || document.querySelector('#loading').hidden),
      sea,
      { polling: 100 },
    )
    const result = await play.evaluate((sea) => {
      const g = lab.game
      return [g.climate.state.mode, sea ? g.target.homeX : g.items[0].x, sea ? g.target.id : g.seed]
    }, sea)
    assert.deepEqual(result, [sea ? 'rain' : 'fog', sea ? -25 : 12, sea ? 1 : 78314])
    if (!sea) {
      const chapter = await play.evaluate(() => {
        lab.game.load(3)
        const g = lab.game
        return [g.i, g.climate.state.mode, g.region.boss]
      })
      assert.deepEqual(chapter, [3, 'storm', 'Carcereiro'])
    }
    await play.close()
    console.log(game, 'Studio, preview e exportação offline OK')
  }
  await page.selectOption('#game', 'aurora')
  await page.fill('#seed', '78314')
  await page.press('#seed', 'Tab')
  await page.selectOption('#weather', 'fog')
  await page.selectOption('#mission', '1')
  await page.selectOption('#first', 'rescue')
  await page.selectOption('#selection', 'rescue')
  await page.fill('#x', '-100')
  await page.press('#x', 'Tab')
  const city = await save('#export', 'aurora.html')
  const preview = await browser.newPage({ offline: true, viewport: { width: 480, height: 270 } })
  preview.on('pageerror', err => errors.push(err.message))
  await preview.goto(pathToFileURL(city).href)
  await preview.waitForFunction(() => !!window.aurora, null, { timeout: 90000 })
  assert.deepEqual(await preview.evaluate(() => {
    const { s } = window.aurora
    return [s.seed, s.climate.state.mode, s.job, s.goal.x, s.traffic]
  }), [78314, 'fog', 2, -100, 1])
  await preview.close()
  console.log('Aurora, Studio e exportação offline OK')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
