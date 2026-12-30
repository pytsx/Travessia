import {openStudioWorkspace,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import { launchNativeAudioBrowser, newNativeAudioPage } from './native-browser-audio.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const browser = await launchNativeAudioBrowser(chromium,{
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
const errors = [], requests=[]
const watch=page=>page.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
try {
  const page = await newNativeAudioPage(browser,{ offline: true, viewport: { width: 1100, height: 800 } })
  page.on('pageerror', (err) => errors.push(err.message));watch(page)
  page.setDefaultTimeout(90000)
  await openStudioWorkspace(page)
  const nativePreview=async()=>{
    assert.equal(await page.locator('#game-frame').getAttribute('sandbox'),'allow-scripts allow-pointer-lock allow-downloads')
    const receipt=await page.frameLocator('#game-frame').locator('body').evaluate(()=>{
      let parentAccess=false
      try{parentAccess=!!parent.document}catch{}
      return {url:location.href,secure:isSecureContext,sink:typeof AudioContext.prototype.setSinkId,parentAccess}
    })
    assert.deepEqual(receipt,{url:'about:srcdoc',secure:true,sink:'function',parentAccess:false})
    console.log('native preview isolation',receipt)
  }
  async function save(button, name) {
    const file = join(dir, name)
    const [download] = await Promise.all([page.waitForEvent('download'), page.click(button)])
    await download.saveAs(file)
    return file
  }
  for (const game of ['divina-comedia', 'titanic']) {
    const sea = game === 'titanic'
    await studioGameDocument(page,sea?'Titanic':'Selva Escura')
    if(sea){
      await page.waitForFunction(()=>document.querySelector('#game-frame').srcdoc==='<!doctype html>')
      await page.frameLocator('#game-frame').locator('body:empty').waitFor({state:'attached'})
      await nativePreview()
      assert.equal(await page.frameLocator('#game-frame').locator('#menu').count(),0)
    }
    assert.equal(await page.inputValue('#game'),game)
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
      .frameLocator('#game-frame')
      .locator(sea ? '#primary' : '#menu button')
      .first()
      .waitFor({ state: 'attached' })
    await nativePreview()
    if (!sea) {
      const frame = page.frameLocator('#game-frame')
      await frame.getByRole('button', { name: 'Jogar capítulo' }).click()
      await frame.locator('#hud').waitFor({ state: 'visible' })
      if (process.env.STUDIO_GAME_SCREENSHOT) await page.screenshot({ path: process.env.STUDIO_GAME_SCREENSHOT })
      // Real native preview captures the pointer. Return control to Studio
      // with the user's Escape gesture before interacting with author tools.
      const pointer=await frame.locator('body').evaluate(()=>document.pointerLockElement?.id??null)
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>!document.pointerLockElement)
      assert.equal(await frame.locator('body').evaluate(()=>document.pointerLockElement),null)
      console.log('native preview pointer released',pointer)
      await page.selectOption('#weather', 'fog')
      await page.click('#apply-preview')
      const wait = frame.getByRole('button', { name: 'Jogar capítulo' })
      await wait.waitFor();await nativePreview()
      const embedded=await frame.locator('body').evaluate(()=>JSON.parse(document.getElementById('travessia-campaign').textContent))
      assert.equal(embedded.chapters[0].terrain.weather,'fog')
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
    const play = await newNativeAudioPage(browser,{ offline: true, viewport: { width: 480, height: 270 } })
    play.setDefaultTimeout(90000)
    play.on('pageerror', (err) => errors.push(err.message));watch(play)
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
  assert.deepEqual(await page.locator('#game option').evaluateAll(options => options.map(o => o.value)), ['divina-comedia', 'titanic', 'veredas'])
  // The farm starts directly in the world. Its separate export journey
  // also reopens a standalone document with an authored growth interval.
  await studioGameDocument(page, 'Veredas')
  assert.equal(await page.inputValue('#game'), 'veredas')
  await page.fill('#seed', '188')
  await page.press('#seed', 'Tab')
  await page.click('#preview')
  const valley = page.frameLocator('#game-frame')
  await valley.getByText('Vale 188', { exact: true }).waitFor()
  await nativePreview()
  await valley.locator('#inventory').click()
  assert.equal(await valley.locator('#craft-axe').isDisabled(), true)
  console.log('Veredas Studio, isolated preview and empty inventory OK')
  assert.deepEqual(errors, [])
  assert.deepEqual(requests,[])
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
