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
  await page.selectOption('#preset','recovery')
  const recovery=[]
  for(let i=0;i<110;i++){
    const f=await canvas.evaluate(el=>{el.advanceBody(.1);return el.proof.articulation})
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
  await page.selectOption('#body-segment','neck_01')
  await page.fill('#body-mass','6')
  await page.click('#body-apply')
  const edited=JSON.parse(await page.inputValue('#json'))
  assert.equal(edited.articulation.segments[1].mass,6)
  assert.ok(Math.abs(await canvas.evaluate(el=>el.proof.articulation.mass)-recovery[0].mass-1)<1e-5)
  await page.fill('#body-min','2')
  await page.click('#body-apply')
  assert.match(await page.textContent('#message'),/joint/)
  assert.deepEqual(JSON.parse(await page.inputValue('#json')),edited)
  assert.deepEqual(errors,[])
} finally {await browser.close()}
