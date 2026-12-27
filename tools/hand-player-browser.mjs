import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import example from '../engine/examples/hand-sequence.json' with {type:'json'}

execFileSync(process.execPath,['tools/build-hand-player.mjs'],{stdio:'inherit'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const page=await browser.newPage({offline:true,viewport:{width:1200,height:860}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(pathToFileURL('dist/hand-player.html').href)
  const canvas=page.locator('#screen canvas')
  const original=await canvas.screenshot()
  await page.selectOption('#busy','r')
  assert.notDeepEqual(await canvas.screenshot(),original)
  await page.selectOption('#busy','')
  assert.deepEqual(await canvas.screenshot(),original)
  const replace=doc=>page.setInputFiles('#file',{name:'player.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await replace({...example,extra:1})
  await page.getByText('Arquivo incompatível').waitFor()
  assert.deepEqual(await canvas.screenshot(),original)
  await replace({...example,id:'playback',markers:[{id:'first',at:.05}]})
  await page.getByText('playback · v1').waitFor()
  await page.click('#preview-reset')
  await page.click('#preview-play')
  await page.getByText('Marco · first').waitFor()
  await page.click('#preview-play')
  const value=await page.inputValue('#preview-phase')
  await page.waitForTimeout(200)
  assert.equal(await page.inputValue('#preview-phase'),value)
  await page.click('#preview-cancel')
  await page.getByText('Cancelado').waitFor()
  assert.deepEqual(errors,[])
  console.log('Independent player · masks, file import, pause, markers and cancellation OK')
} finally {await browser.close()}
