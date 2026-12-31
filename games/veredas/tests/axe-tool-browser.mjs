// Actual default offline game: no authored save or gameplay override.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import {pressControl,pressPin,approachTree,walkPosition,pressResourceSequence} from './input.mjs'
import {prepareVegetationPoseFrame,vegetationPoseSnapshot} from '../../../engine/src/vegetation-pose.js'
import {Matrix4,Triangle,Vector3} from 'three'
const dir=process.env.VEREDAS_PROOF
if(dir)mkdirSync(dir,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const page=await b.newPage({viewport:{width:1280,height:800},offline:true}),cdp=await page.context().newCDPSession(page)
const errors=[],network=[],frames=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
page.setDefaultTimeout(60000)
const click=id=>pressControl(page,'#'+id,60000),read=()=>page.evaluate(()=>veredas.state())
const id='0:0:3',pin=()=>pressControl(page,'[data-id="'+id+'"]',60000)
// A snapshot preflight can be true on a marginal wind/stance phase, yet
// refuse the actual click several native ticks later. Observe consecutive
// rendered frames across a physical-time window; never retry a paid stroke.
async function robustWindow(){
 const rows=await page.evaluate(id=>new Promise(resolve=>{
  const rows=[],started=performance.now()
  function sample(){
   const s=veredas.state()
   if(rows.at(-1)?.tick!==s.tick){
    const plan=veredas.workTreePreview(id)
    const row={tick:s.tick,player:s.player,plan};rows.push(row)
    if(!plan?.ok||Math.hypot(s.player.x-rows[0].player.x,s.player.y-rows[0].player.y,s.player.z-rows[0].player.z)>.015)return resolve(rows)
    if(rows.length>=8&&s.tick-rows[0].tick>=120)return resolve(rows)
   }
   if(performance.now()-started>45000)return resolve(rows)
   requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
 }),id)
 const ok=rows.length>=8&&rows.at(-1).tick-rows[0].tick>=120&&rows.every(r=>r.plan?.ok)
 console.log('Continuous native axe stance',JSON.stringify({ok,rows}))
 return ok
}
async function robustStance(){
 if(await robustWindow())return
 const tree=await page.evaluate(id=>veredas.workTreePreview(id),id)
 const start=(await read()).player,angle=Math.atan2(start.z-tree.z,start.x-tree.x)
 // First try a more lateral stance; choose only after actual KCC movement
 // and the same native planner across consecutive rendered frames.
 for(const [a,r] of [[angle-Math.PI/7,.65],[angle+Math.PI/7,.62],[angle-Math.PI/4,.65],[angle+Math.PI/4,.65]]){
  const x=tree.x+r*Math.cos(a),z=tree.z+r*Math.sin(a)
  try{await walkPosition(page,x,z,.13,p=>Math.hypot(p.x-x,p.z-z)<.15&&Math.hypot(p.x-start.x,p.z-start.z)>.10)}
  catch(error){console.log('Bounded alternate stance route denied',error.message);continue}
  if(await robustWindow())return
 }
 assert.fail('no physical axe stance with continuously sampled native preflight')
}
try{
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 await pressResourceSequence(page,[0,1,2].map(i=>'0:0:'+i),60000)
 await click('inventory');await click('craft-axe');await page.keyboard.press('Escape');await click('axe')
 const before=await read()
 assert.equal(await page.evaluate(()=>veredas.workFeedback().drawCalls),0)
 await pin()
 await page.waitForFunction(()=>document.getElementById('message').textContent.includes('Aproxime-se'))
 const denied=await read();assert.deepEqual(denied.bag,before.bag);assert.deepEqual(denied.removed,before.removed)
 assert.equal(await page.evaluate(()=>veredas.workRecord()),null)
 assert.equal(await page.evaluate(()=>veredas.workFeedback().accepted),0)
 // Third-person camera before reaching the stance, then three native-clock
 // samples ensure the predicted physical contact survives normal wind/time.
 await page.keyboard.press('KeyV');await page.waitForTimeout(500)
 await approachTree(page,id)
 const near=await read();let presentation=await page.evaluate(id=>veredas.woodPresentation(id),id),falseAir=await page.evaluate(id=>veredas.woodFalseAir(id),id);assert(presentation.lod===1&&presentation.positions.length>0);assert(falseAir.falseHits>0);console.log('Actual visible mesh',presentation.indices.length/3,falseAir);if(dir)await page.screenshot({path:dir+'/tronco-antes.jpg',quality:91})
 await pin()
 await page.waitForFunction(()=>veredas.work()?.phase>=.10&&veredas.work()?.phase<.4)
 await page.keyboard.press('Escape')
 await page.waitForFunction(()=>!veredas.work())
 const cancelled=await page.evaluate(()=>veredas.workRecord())
 assert.equal(cancelled.finishReason,'cancelled');assert.equal(cancelled.committed,false)
 assert.deepEqual((await read()).bag,near.bag);assert.deepEqual((await read()).removed,near.removed)
 assert.equal(await page.evaluate(()=>veredas.workImpact()),null);assert.equal(await page.evaluate(()=>veredas.workFeedback().accepted),0)
 await click('axe')
 if(dir){
  mkdirSync(dir+'/frames',{recursive:true})
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
   const name='frames/'+String(frames.length).padStart(5,'0')+'.jpg'
   writeFileSync(dir+'/'+name,Buffer.from(data,'base64'));frames.push([name,metadata.timestamp])
   cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,everyNthFrame:1})
 }
 await page.evaluate(()=>{
  window.axeObservations=[]
  function sample(){const w=veredas.work(),s=veredas.state();if(w)window.axeObservations.push({wall:(performance.timeOrigin+performance.now())/1000,phase:w.phase,rendered:w.rendered,tick:s.tick,wood:s.bag.wood??0,removed:s.removed.includes('0:0:3'),feedback:veredas.workFeedback()});requestAnimationFrame(sample)}
  requestAnimationFrame(sample)
 })
 await robustStance()
 const strikeOrigin=(await read()).player
 presentation=await page.evaluate(id=>veredas.woodPresentation(id),id)
 assert(presentation.lod===1&&presentation.positions.length>0)
 await page.evaluate(id=>{
  const rows=[]
  function observe(e){const s=veredas.state();rows.push({tick:s.tick,type:e.type,trusted:e.isTrusted,target:e.target.closest?.('[data-id]')?.dataset.id,work:veredas.workRecord(),message:document.getElementById('message').textContent})}
  for(const type of ['pointerdown','pointerup','click'])document.addEventListener(type,observe,{capture:true,passive:true})
  const mo=new MutationObserver(()=>rows.push({tick:veredas.state().tick,type:'message',message:document.getElementById('message').textContent}))
  mo.observe(document.getElementById('message'),{subtree:true,childList:true,characterData:true})
  window.__axeClickEvidence=rows
  return true
 },id)
 const prior=await page.evaluate(()=>veredas.workRecord()?.startTick??-1),clickStart=performance.now()
 await pin()
 try{await page.waitForFunction(prior=>veredas.workRecord()?.startTick>prior,prior,{timeout:60000})}
 catch(error){console.error('Axe native click rejected',JSON.stringify(await page.evaluate(()=>window.__axeClickEvidence)));throw error}
 const observedClickMs=performance.now()-clickStart
 await page.waitForFunction(prior=>veredas.workRecord()?.startTick>prior&&veredas.workRecord()?.finishTick!=null,prior,{timeout:60000})
 const record=await page.evaluate(()=>veredas.workRecord()),observations=await page.evaluate(()=>window.axeObservations),native=await page.evaluate(()=>veredas.woodContactWitness()),after=await read()
 assert(record.committed&&record.finishReason==='complete'&&record.id===id);assert.deepEqual(record.contact.target,record.contact.event.contactPoint);const reach=Math.hypot(record.contact.target.x-strikeOrigin.x,record.contact.target.z-strikeOrigin.z);assert(reach>=.28&&reach<=.62);assert.equal(after.bag.wood-(near.bag.wood??0),4);assert.deepEqual(after.matter,near.matter)
 assert.equal(native.id,id);assert.equal(native.tick,record.contact.tick);assert(Math.hypot(native.point.x-record.contact.event.contactPoint.x,native.point.y-record.contact.event.contactPoint.y,native.point.z-record.contact.event.contactPoint.z)<.001)
 const snap=vegetationPoseSnapshot({tick:native.tick,time:native.time,strength:native.strength}),evaluate=prepareVegetationPoseFrame(snap,{amplitude:.09,flutter:false,space:'world',instanceMatrix:Array.from(new Matrix4().elements,Math.fround),modelMatrix:presentation.matrix}),pos=Float32Array.from(presentation.positions),bend=Float32Array.from(presentation.bend),posed=new Float64Array(pos.length)
 for(let i=0;i<bend.length;i++)evaluate(pos,i*3,bend[i],null,0,null,0,posed,i*3)
 const point=new Vector3(...[native.point.x,native.point.y,native.point.z]),a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3(),tri=new Triangle(a,b,c);let visibleResidual=Infinity
 for(let k=0;k<presentation.indices.length;k+=3){a.fromArray(posed,presentation.indices[k]*3);b.fromArray(posed,presentation.indices[k+1]*3);c.fromArray(posed,presentation.indices[k+2]*3);visibleResidual=Math.min(visibleResidual,tri.closestPointToPoint(point,hit).distanceTo(point))}
 assert(visibleResidual<.0002,'accepted native witness differs from actual visible LOD1 buffer '+visibleResidual);console.log('Visible exact posed mesh witness',visibleResidual,'observed click wall',observedClickMs)
 assert(observations.some(q=>q.phase<.4))
 assert(observations.some(q=>q.phase>.75))
 const active=observations.filter(q=>q.phase>=.4&&q.phase<=.75)
 assert(active.length&&active.every(q=>q.rendered?.error<.002),'mounted blade differs from physical tool')
 assert(observations.filter(q=>q.tick<record.contact.tick).every(q=>q.wood===0&&!q.removed))
 assert(observations.filter(q=>q.tick>=record.contact.tick).every(q=>q.wood===4&&q.removed))
 assert(observations.filter(q=>q.tick<record.contact.tick).every(q=>q.feedback.accepted===0))
 const impact=observations.find(q=>q.feedback.particles>0)
 assert(impact&&impact.tick>=record.contact.tick&&impact.feedback.accepted===1)
 assert.equal(impact.feedback.receipt.material,'forest-bark')
 assert.deepEqual(impact.feedback.receipt.point,record.contact.event.contactPoint)
 assert.equal(impact.feedback.droppedParticles+impact.feedback.droppedEffects+impact.feedback.droppedInstances,0)
 if(dir){
  await cdp.send('Page.stopScreencast')
  for(const [name,phase]of [['preparo',.18],['impacto',record.contact.phase],['recuperacao',.87]]){
   const row=observations.reduce((a,b)=>Math.abs(b.phase-phase)<Math.abs(a.phase-phase)?b:a)
   const frame=frames.reduce((a,b)=>Math.abs(b[1]-row.wall)<Math.abs(a[1]-row.wall)?b:a)
   copyFileSync(dir+'/'+frame[0],dir+'/'+name+'.jpg')
  }
  await page.screenshot({path:dir+'/feito.jpg',quality:91})
 }
 await page.waitForFunction(()=>veredas.workFeedback().effects===0&&veredas.workFeedback().particles===0&&veredas.workFeedback().drawCalls===0)
 await click('save');await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const restored=await read()
 assert.equal(await page.evaluate(()=>veredas.workFeedback().accepted),0);assert.equal(await page.evaluate(()=>veredas.workFeedback().drawCalls),0)
 assert.equal(restored.bag.wood,4);assert(restored.removed.includes(id));assert.deepEqual(restored.matter,before.matter)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const proof={before,denied,cancelled,record,observations,impact,restored,errors,network,falseAir,native,visibleResidual,observedClickMs,strikeOrigin,actualWoodTriangles:presentation.indices.length/3}
 if(dir){writeFileSync(dir+'/axe.json',JSON.stringify(proof,null,2));writeFileSync(dir+'/frames.json',JSON.stringify(frames))}
 console.log('ACTUAL AXE',record.id,record.contact.tick-record.startTick,observations.length,Math.max(...active.map(q=>q.rendered.error)))
}finally{await b.close()}

