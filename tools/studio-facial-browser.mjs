import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { facialRecipe } from '@travessia/engine/facial'

const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']})
try {
  const page = await browser.newPage({offline:true,viewport:{width:1280,height:840}})
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(60000)
  await page.goto(pathToFileURL('dist/test-studio.html').href+'?view=scenes')
  await page.click('#studio-facial')
  await page.waitForFunction(()=>document.querySelector('#face-support').textContent.includes('rígidas'))
  const shot = async () => page.locator('#face-canvas').screenshot()
  const rest = await shot()
  await page.selectOption('#face-emotion','anger')
  await page.fill('#face-duration','8')
  await page.click('#face-add')
  await page.selectOption('#face-emotion','glanceLeft')
  await page.selectOption('#face-blend','add')
  await page.click('#face-play')
  await page.waitForTimeout(320)
  assert.notDeepEqual(await shot(),rest)
  const save = async()=>{
    const download = page.waitForEvent('download')
    await page.click('#face-save')
    return JSON.parse(await readFile(await (await download).path(),'utf8'))
  }
  const recipe = await save()
  assert.deepEqual(facialRecipe(recipe),recipe)
  assert.deepEqual(recipe.layers.map(l=>l.emotion),['anger','glanceLeft'])
  await page.click('#face-remove')
  const load = value => page.setInputFiles('#face-file',{name:'recipe.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(value))})
  await load(recipe)
  await page.locator('#face-status').getByText('Receita aberta.').waitFor()
  assert.deepEqual(await save(),recipe)
  await load({version:2,layers:[]})
  await page.waitForSelector('#face-status[data-error]')
  assert.deepEqual(await save(),recipe)
  await page.selectOption('#face-model','woman')
  await page.click('#face-speak')
  await page.waitForFunction(()=>document.querySelector('#face-meter').value>0)
  assert.match(await page.textContent('#face-phoneme'),/Visema/)
  assert.match(await page.textContent('#face-caption'),/Cuidado/)
  await page.click('#face-stop')
  await page.waitForFunction(()=>document.querySelector('#face-meter').value===0)
  await page.selectOption('#face-profile','whole')
  assert.match(await page.textContent('#face-support'),/sem mandíbula/)
  await page.selectOption('#face-clip','1')
  await page.click('#face-speak')
  await page.waitForFunction(()=>document.querySelector('#face-phoneme').textContent.includes('Visema'))
  assert.equal(await page.locator('#face-meter').evaluate(m=>m.value),0)
  await page.check('#face-mute')
  assert.ok(await page.isDisabled('#face-speak'))
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>document.querySelector('#face-reduce').disabled)
  assert.ok(await page.isChecked('#face-reduce'))
  await page.keyboard.press('Escape')
  await page.waitForSelector('#face-panel',{state:'hidden'})
  await page.click('#studio-facial')
  await page.waitForFunction(()=>document.querySelector('#face-status').textContent.includes('Pronto'))
  await page.click('#face-close')
  assert.deepEqual(errors,[])
  console.log('Studio facial · 2 perfis, mistura, JSON, gravações, mute, acessibilidade e reabertura OK')
} finally { await browser.close() }
