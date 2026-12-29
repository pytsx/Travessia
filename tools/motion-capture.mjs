import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import {nativeBodyStageProbe} from './studio-native-stage-test.mjs'
import {examples,previewRecipe} from '../studio/body-preview.js'
import assert from 'node:assert/strict'
const [variant='a',list='social,impulse,recovery,force,balance,posture,load',rig='man']=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:120000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
try{
 const probe=await nativeBodyStageProbe(browser,{width:1000,height:860})
 try{
 for(const name of list.split(',')){
  const out='dist/motion/'+rig+'/'+name+'/'+variant
  await mkdir(out,{recursive:true})
  const key=name==='close'||name==='left'?'social':name
  assert.ok(Object.hasOwn(examples,key),'known native motion recipe')
  const physical=['impulse','recovery'].includes(key),doc=structuredClone(examples[key])
  if(name==='left')for(const step of doc.steps){step.side='l';step.intensity=.7}
  if(variant==='b')doc.style='observed'
  assert.equal(doc.style,variant==='b'?'observed':undefined)
  const duration=previewRecipe(doc).recipe.duration;assert.ok(duration>0)
  await probe.reset(doc,rig,false,physical?'floor':name==='close'?'close':'front')
  const fps=30,frames=Math.round(Math.min(duration,key==='recovery'?8.6:12)*fps),rows=[]
  let elapsed=0
  for(let i=0;i<frames;i++){
   const target=(i+1)/fps,r=await probe.advance(Math.max(0,target-elapsed));elapsed=r.row.elapsed
   assert.ok(Math.abs(elapsed-target)<.034)
   // Review artifact only: read the native framebuffer of the isolated stage.
   const image=await probe.page.locator('canvas').evaluate(c=>c.toDataURL('image/jpeg',.93).split(',')[1])
   await writeFile(out+'/'+String(i).padStart(4,'0')+'.jpg',Buffer.from(image,'base64'))
   rows.push({time:elapsed,state:r.row.articulation,action:r.row.rows[0]?.action})
  }
  await writeFile(out+'/samples.json',JSON.stringify(rows))
  console.log(rig,name,variant,frames,rows.at(-1).time)
 }
 }finally{await probe.close()}
}finally{await browser.close()}
