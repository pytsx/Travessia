import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { facialRecipe } from '@travessia/engine/facial'
import { facialScore } from '../studio/animation-score.js'
import {openStudioWorkspace,studioSceneDocument} from './studio-workspace-test.mjs'

// Real channel document in the sole workspace. Legacy raw-layer recipe
// import remains valid; the current editor exports a versioned score.
const browser = await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl']})
try {
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:840}})
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  page.setDefaultTimeout(60000)
  await openStudioWorkspace(page)
  await page.locator('#ws-project-files button',{hasText:'Expressões'}).click()
  const field=id=>page.locator('#face-editor-'+id),canvas=page.locator('#face-screen canvas')
  const proof=()=>canvas.evaluate(c=>c.__studioChannelProof)
  await page.waitForFunction(()=>document.querySelector('#face-editor-support').textContent.includes('rígidas')&&document.querySelector('#face-screen canvas')?.__studioChannelProof)
  const shot=()=>canvas.screenshot()
  const rest=await shot()
  const add=id=>page.locator('#ws-animation-catalog [data-editor-type=face] [data-source="'+id+'"]').click()
  // Replace starter with real authored anger + additive glance at the same
  // origin. Both remain literal native facialRecipe layers, not poses mocked
  // in the test. The old standalone panel is not needed.
  await add('anger');await page.locator('#face-timeline [data-clip="0"]').click();await field('remove').click()
  await page.fill('#face-field-duration','8');await page.press('#face-field-duration','Tab')
  await add('glanceLeft');await page.selectOption('#face-field-blend','add')
  await field('play').click();await page.waitForTimeout(320)
  assert.notDeepEqual(await shot(),rest)
  await field('play').click()
  const save=async()=>{const [d]=await Promise.all([page.waitForEvent('download'),field('save').click()]);return JSON.parse(await readFile(await d.path(),'utf8'))}
  const recipe=await save(),score=facialScore(recipe),layers=recipe.cues.map(c=>c.layer)
  assert.deepEqual(score.cues,recipe.cues)
  assert.deepEqual(facialRecipe({version:1,layers}).layers,layers)
  assert.deepEqual(layers.map(l=>l.emotion),['anger','glanceLeft'])
  const load=value=>field('file').setInputFiles({name:'recipe.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))})
  await field('remove').click();await load(recipe)
  await page.waitForFunction(value=>JSON.stringify(JSON.parse(document.querySelector('#face-editor-json').value))===JSON.stringify(value),recipe)
  assert.deepEqual(await save(),recipe)
  await load({version:2,layers:[]});await page.waitForSelector('#face-editor-status[data-error]');assert.deepEqual(await save(),recipe)
  // Preserve legacy import compatibility in the new score editor.
  await load({version:1,layers});await page.waitForFunction(value=>JSON.stringify(JSON.parse(document.querySelector('#face-editor-json').value).cues.map(c=>c.layer))===JSON.stringify(value),layers)
  assert.deepEqual((await save()).cues.map(c=>c.layer),layers)
  await load(recipe)
  await field('model').selectOption('woman')
  const speech=page.locator('#ws-animation-view [data-editor-type=face] .hs-tools select').last()
  await speech.selectOption({label:(await speech.locator('option').allTextContents()).find(s=>s.includes('Cuidado'))})
  await page.getByRole('button',{name:'Ouvir fala'}).click()
  const speaking=await page.waitForFunction(()=>{
    const frame=document.querySelector('#face-screen canvas')?.__studioChannelProof
    return frame?.speech?.articulation?.jaw>.1 && frame.pose?.jaw===frame.speech.articulation.jaw && frame
  })
  const voice=await speaking.jsonValue()
  assert.equal(voice.capabilities.jaw,true)
  assert.ok(voice.speech.viseme)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>document.querySelector('#face-screen canvas')?.__studioChannelProof?.reducedMotion===true)
  const reduced=await proof();assert.equal(reduced.reducedMotion,true)
  if(reduced.pose)assert.equal(reduced.pose.jaw,0)
  const tab=await page.locator('#ws-documents [data-document]:not([data-document=scene]) [role=tab][aria-selected=true]').evaluate(b=>b.parentElement.dataset.document)
  await studioSceneDocument(page);assert.equal(await canvas.isVisible(),false)
  await page.locator(`#ws-documents [data-document="${tab}"] [role=tab]`).click();await canvas.waitFor()
  await page.waitForFunction(()=>document.querySelector('#face-screen canvas')?.__studioChannelProof?.speech==null)
  assert.deepEqual(await save(),recipe)
  // Returning to the same document must reopen the released audio resources.
  await page.emulateMedia({reducedMotion:'no-preference'})
  await speech.selectOption({label:'Mapa, bolo, pipa.'})
  await page.getByRole('button',{name:'Ouvir fala'}).click()
  await page.waitForFunction(()=>document.querySelector('#face-screen canvas')?.__studioChannelProof?.speech?.viseme==='MBP')
  await field('cancel').click()
  assert.equal((await proof()).speech,null)
  await field('return').click();await page.waitForSelector('#ws:not([data-document])')
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  console.log('Unified Studio facial score · real blend layers/JSON, legacy import, native voice/viseme, reduced motion and document close/reopen OK')
}finally{await browser.close()}
