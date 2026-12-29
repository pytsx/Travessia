import {openStudioWorkspace,studioControl} from './studio-workspace-test.mjs'
import {nativeBodyStageProbe} from './studio-native-stage-test.mjs'
import {previewRecipe} from '../studio/body-preview.js'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const dir='dist/articulated'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage({offline:true,viewport:{width:1400,height:850}})
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  await openStudioWorkspace(page)
  await page.locator('#ws-project-files button',{hasText:'Corpo inteiro'}).click()
  const canvas=page.locator('#body-screen canvas')
  await page.waitForFunction(()=>document.querySelector('#body-screen canvas')?.__studioChannelProof)
  const field=id=>page.locator('#body-editor-'+id),read=()=>canvas.evaluate(c=>c.__studioChannelProof)
  await field('preset').selectOption('impulse')
  const json=await studioControl(page,'#body-editor-json')
  const documentRecipe=async()=>JSON.parse(await json.inputValue())
  const seek=async t=>{const d=previewRecipe(await documentRecipe()).recipe.duration;await field('phase').fill(String(Math.round(t/d*10000)/10000));await page.waitForFunction(t=>Math.abs(document.querySelector('#body-screen canvas').__studioChannelProof.elapsed-t)<.034,t);return read()}
  const recipe=await documentRecipe()
  assert.equal(recipe.articulation.version,1)
  assert.equal(recipe.articulation.segments.length,14)
  const frames=[]
  let elapsed=0
  for(const delta of [.5,.28,.42,2.9]){
    elapsed+=delta;const state=await seek(elapsed)
    frames.push([state.elapsed,state.articulation])
    console.log(frames.at(-1))
    await canvas.screenshot({path:dir+'/impact-'+frames.length+'.jpg',quality:92,type:'jpeg'})
  }
  await writeFile(dir+'/studio.json',JSON.stringify(frames,null,2))
  assert.deepEqual(errors,[])
  assert.equal(frames[0][1].state,'supported')
  assert.ok(frames.some(([,f])=>f.state==='falling'))
  assert.ok(frames.at(-1)[1].height<.4)
  const box=await canvas.boundingBox();const probe=await nativeBodyStageProbe(browser,{width:box.width,height:box.height})
  try{await probe.reset(recipe,'man',true);assert.equal(!!(await probe.advance(elapsed)).row.articulation,false)}finally{await probe.close()}
  await seek(0);await seek(elapsed)
  assert.deepEqual((await read()).articulation,frames.at(-1)[1])
  recipe.articulation.segments[1].mass=-1
  await json.fill(JSON.stringify(recipe))
  await field('apply').click()
  assert.match(await field('status').textContent(),/volume/)
  assert.deepEqual((await read()).articulation,frames.at(-1)[1])
  await field('preset').selectOption('recovery')
  const recovery=[]
  for(let i=0;i<110;i++){
    const f=(await seek((i+1)/10)).articulation
    if(f.state===recovery.at(-1)?.state){
      if(f.state==='rising'&&Math.abs(recovery.at(-1).t+.8-(i+1)/10)<.001)
        await canvas.screenshot({path:dir+'/standing.jpg',quality:92,type:'jpeg'})
      continue
    }
    recovery.push({t:(i+1)/10,...f})
    console.log(recovery.at(-1))
    await canvas.screenshot({path:dir+'/rise-'+recovery.length+'.jpg',quality:90,type:'jpeg'})
    if(f.state==='supported'&&i>10)break
  }
  await writeFile(dir+'/rise.json',JSON.stringify(recovery,null,2))
  assert.ok(recovery.some(f=>f.state==='resting'))
  assert.ok(recovery.some(f=>f.state==='rising'))
  assert.equal(recovery.at(-1).state,'supported')
  await (await studioControl(page,'#body-segment')).selectOption('neck_01')
  await page.fill('#body-mass','6')
  await page.click('#body-apply')
  const edited=await documentRecipe()
  assert.equal(edited.articulation.segments[1].mass,6)
  assert.ok(Math.abs((await read()).articulation.mass-recovery[0].mass-1)<1e-5)
  await page.fill('#body-min','2')
  await page.click('#body-apply')
  assert.match(await field('status').textContent(),/joint/)
  assert.deepEqual(await documentRecipe(),edited)
  assert.deepEqual(errors,[])
} finally {await browser.close()}
