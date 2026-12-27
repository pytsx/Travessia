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
  await page.goto(pathToFileURL('dist/test-studio.html').href+'?view=body')
  const canvas=page.locator('#screen')
  await page.waitForFunction(()=>document.querySelector('#screen')?.proof)
  await page.selectOption('#preset','impulse')
  const recipe=JSON.parse(await page.inputValue('#json'))
  assert.equal(recipe.articulation.version,1)
  assert.equal(recipe.articulation.segments.length,14)
  const frames=[]
  for(const delta of [.5,.28,.42,2.9]){
    const state=await canvas.evaluate((el,t)=>{el.advanceBody(t);return el.proof},delta)
    frames.push([state.elapsed,state.articulation])
    console.log(frames.at(-1))
    await canvas.screenshot({path:dir+'/impact-'+frames.length+'.jpg',quality:92,type:'jpeg'})
  }
  await writeFile(dir+'/studio.json',JSON.stringify(frames,null,2))
  assert.deepEqual(errors,[])
  assert.equal(frames[0][1].state,'supported')
  assert.ok(frames.some(([,f])=>f.state==='falling'))
  assert.ok(frames.at(-1)[1].height<.4)
  await page.click('#native')
  assert.equal(await canvas.evaluate(el=>!!el.proof.articulation),false)
  await page.click('#layer')
  assert.deepEqual(await canvas.evaluate(el=>el.proof.articulation),frames.at(-1)[1])
  recipe.articulation.segments[1].mass=-1
  await page.fill('#json',JSON.stringify(recipe))
  await page.click('#apply')
  assert.match(await page.textContent('#message'),/volume/)
  assert.deepEqual(await canvas.evaluate(el=>el.proof.articulation),frames.at(-1)[1])
} finally {await browser.close()}
