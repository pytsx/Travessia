// INDEPENDENT actual two-guard route. Prior head strict wait failure and
// raw trace remain unchanged. This test uses continuous observed native
// receipts, the real authored base scene, native browser input only.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'

const file=resolve(process.env.DIZIMO_HTML??'dist/dizimo-preview.html')
const out=resolve(process.env.DIZIMO_OUT??'dist/dizimo-shared-route-proof')
await mkdir(out,{recursive:true})
const errors=[],network=[],turns=[],moves=[],shots=[]
let page,stage='open',first=null,second=null
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const expect=(fn,arg,timeout=60000)=>page.waitForFunction(fn,arg,{polling:25,timeout})
const receipt=()=>page.locator('#dizimoPreviewHud').evaluate(n=>({...n.dataset,tick:+n.dataset.tick,mana:+n.dataset.mana,playerX:+n.dataset.playerX,playerZ:+n.dataset.playerZ,rows:JSON.parse(n.dataset.rows),stats:JSON.parse(n.dataset.stats)}))
const frames=()=>page.evaluate(()=>window.dizimoRouteProof.frames)
const photo=label=>page.screenshot({path:join(out,label+'.jpg'),type:'jpeg',quality:84,timeout:30000})
const button=name=>page.getByRole('button',{name,exact:true})
const row=(s,id)=>s.rows.find(r=>r.id===id)
const distance=(s,id)=>Math.hypot(row(s,id).x-s.playerX,row(s,id).z-s.playerZ)
const desired=(s,id)=>Math.atan2(row(s,id).x-s.playerX,s.playerZ-row(s,id).z)
const normalize=a=>Math.atan2(Math.sin(a),Math.cos(a))
const waitTicks=(n,timeout=30000)=>expect(n=>Number(document.getElementById('dizimoPreviewHud').dataset.tick)>=n,n,timeout)
async function proveReturn(id){
 stage='guard '+id+' actual dry physical recovery and KCC locomotion'
 await expect(id=>window.dizimoRouteProof.frames.some(f=>{
  const a=f.rows.find(a=>a.id===id);return a?.hp===54&&a.body?.owner==='rapier'&&a.body.joints===14&&a.body.impacts===1
 }),id,60000)
 await expect(id=>window.dizimoRouteProof.frames.some(f=>{
  const a=f.rows.find(a=>a.id===id);return a?.hp===54&&a.body?.returns===1&&a.body.owner==='kcc'&&a.body.joints===0&&a.moving>.1
 }),id,240000)
 const all=await frames(),physical=all.filter(f=>row(f,id).body?.owner==='rapier'),land=all.find(f=>row(f,id).body?.returns===1&&row(f,id).body.joints===0),moved=all.find(f=>row(f,id).body?.returns===1&&row(f,id).body.owner==='kcc'&&row(f,id).moving>.1)
 assert.ok(physical.length&&physical.every(f=>row(f,id).depth<=.08),'this is a dry physical proof only')
 assert.ok(land&&moved&&moved.tick>=land.tick)
 assert.equal(row(moved,id).hp,54)
 console.log('Native route recovery',id,JSON.stringify({fall:physical[0].tick,return:land.tick,move:moved.tick,speed:row(moved,id).moving,headRise:row(moved,id).body.headRiseTicks,depth:Math.max(...physical.map(f=>row(f,id).depth))}))
 return {impact:physical[0],land,moved}
}
async function turnBy(angle){
 const sign=Math.sign(angle),count=Math.max(1,Math.round(Math.abs(angle)*60/2.15))
 if(!sign||Math.abs(angle)<.025)return 0
 const code=sign>0?'ArrowRight':'ArrowLeft',a=await receipt()
 await page.keyboard.down(code)
 try{await waitTicks(a.tick+count,30000)}
 finally{await page.keyboard.up(code)}
 const b=await receipt()
 // Actual trusted DOM key records include the last completed render tick.
 const timing=await page.evaluate(code=>window.dizimoRouteProof.inputs.filter(e=>e.key===code).slice(-2),code)
 assert.equal(timing.length,2)
 const actual=sign*2.15*(timing[1].tick-timing[0].tick)/60
 turns.push({code,requested:angle,estimated:actual,from:a.tick,to:b.tick,timing})
 return actual
}
async function travelSegment(id,maxDistance=7){
 const a=await receipt()
 await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW')
 try{
  await expect(({id,x,z,d})=>{
   const r=document.getElementById('dizimoPreviewHud').dataset,rows=JSON.parse(r.rows),target=rows.find(a=>a.id===id)
   const dx=Number(r.playerX)-x,dz=Number(r.playerZ)-z
   return Math.hypot(dx,dz)>=d||Math.hypot(target.x-Number(r.playerX),target.z-Number(r.playerZ))<=7.6
  },{id,x:a.playerX,z:a.playerZ,d:maxDistance},45000)
 }finally{await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft')}
 // No rapid double-tap of direction keys; let real momentum settle.
 await page.waitForTimeout(320)
 await waitTicks((await receipt()).tick+6)
 const b=await receipt(),dx=b.playerX-a.playerX,dz=b.playerZ-a.playerZ
 moves.push({from:[a.playerX,a.playerZ],to:[b.playerX,b.playerZ],heading:Math.atan2(dx,-dz),distance:Math.hypot(dx,dz),targetDistance:distance(b,id),fromTick:a.tick,toTick:b.tick})
 assert(Math.hypot(dx,dz)>.5||distance(b,id)<=7.6,'actual native route made progress')
 return Math.atan2(dx,-dz)
}
try{
 page=await newNativeAudioPage(browser,{offline:true,viewport:{width:1000,height:620},deviceScaleFactor:1})
 page.setDefaultTimeout(90000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
 assert.deepEqual(await page.locator('#menu button').allTextContents(),['Prévia · Dízimos (terreno irregular)','Prévia · Dízimos (solo seco)','Opções','Créditos'])
 assert(await page.evaluate(()=>!location.search&&typeof window.lab==='undefined'))
 await page.exposeBinding('nativeRouteShot',async(_source,id,observed)=>{
  if(shots.some(s=>s.id===id))return
  shots.push({id,observed})
  // Real CDP mouse down/up; page only observed DOM and requests timing.
  await page.mouse.down();await page.mouse.up()
 })
 await page.evaluate(()=>{
  const n=document.querySelector('#dizimoPreviewHud'),frames=[],inputs=[]
  let armed=0,fired=new Set(),overflow=false
  function sample(){
   if(n.hidden||!n.dataset.rows||!document.getElementById('loading').hidden||document.getElementById('hud').hidden)return
   const d=n.dataset,r={at:performance.now(),tick:+d.tick,mana:+d.mana,playerX:+d.playerX,playerZ:+d.playerZ,rows:JSON.parse(d.rows),stats:JSON.parse(d.stats)}
   if(r.tick!==frames.at(-1)?.tick){if(frames.length>=4096)overflow=true;else frames.push(r)}
   const a=r.rows.find(x=>x.id===armed),other=r.rows.find(x=>x.id!==armed)
   if(!fired.has(armed)&&a&&a.hp===90&&a.body?.owner==='kcc'&&a.depth<=.08&&
    r.stats.worlds===1&&r.stats.resident===r.stats.eligible&&r.tick>=16&&
    !document.getElementById('enemy').hidden&&document.querySelector('#enemy span')?.textContent.includes('guarda')){
    const targetDistance=Math.hypot(a.x-r.playerX,a.z-r.playerZ)
    const otherDistance=Math.hypot(other.x-r.playerX,other.z-r.playerZ)
    if(armed===0||targetDistance>=2.5&&targetDistance<=9&&otherDistance>targetDistance+2){
      fired.add(armed);window.nativeRouteShot(armed,r)
    }
   }
  }
  const listener=e=>{if(e.isTrusted&&inputs.length<1024)inputs.push({type:e.type,key:e.code??null,button:e.button??null,canvas:e.target?.id==='world',at:e.timeStamp,tick:Number(n.dataset.tick)})}
  for(const type of ['keydown','keyup','mousedown','mouseup','pointerdown'])document.addEventListener(type,listener,true)
  const observer=new MutationObserver(sample);observer.observe(n,{attributes:true,attributeFilter:['data-tick','data-rows','data-stats']})
  window.dizimoRouteProof={frames,inputs,arm(id){armed=id;sample()},get overflow(){return overflow},dispose(){observer.disconnect();for(const type of ['keydown','keyup','mousedown','mouseup','pointerdown'])document.removeEventListener(type,listener,true)}}
 })
 stage='first actual authored base encounter'
 await button('Prévia · Dízimos (solo seco)').click({noWaitAfter:true})
 await expect(()=>window.dizimoRouteProof.frames.some(f=>f.rows[0]?.hp===54&&f.rows[0]?.body?.impacts===1),null,90000)
 assert(shots[0]&&shots[0].id===0&&shots[0].observed.tick<=36)
 const initial=shots[0].observed
 assert.deepEqual(initial.rows.map(a=>a.id),[0,2]);assert.equal(initial.stats.eligible,2);assert.equal(initial.stats.resident,2)
 assert(initial.rows.every(a=>a.body&&a.hp===90));assert.equal(initial.stats.worlds,1)
 first=await proveReturn(0)
 // No photo or current-frame locomotion gate in the causal window.
 stage='trusted actual route to second original guard'
 let heading=Math.atan2(-3.5,-4) // exact initial authored base yaw; no camera mutation
 const routeDeadline=Date.now()+180000
 for(let i=0;i<8;i++){
  const a=await receipt();if(distance(a,2)<=7.6)break
  assert(Date.now()<routeDeadline,'bounded actual route deadline')
  heading=normalize(heading+await turnBy(normalize(desired(a,2)-heading)))
  heading=await travelSegment(2,7)
 }
 let at=await receipt()
 assert(distance(at,2)<=9,'actual second original guard reached');assert(distance(at,0)>distance(at,2)+2,'second guard is the unique nearer target')
 // Final aim is real keyboard look, corrected by actual target visibility.
 heading=normalize(heading+await turnBy(normalize(desired(at,2)-heading)))
 stage='second trusted paid shot eligibility'
 await page.evaluate(()=>window.dizimoRouteProof.arm(2))
 for(const correction of [0,.10,-.20,.30,-.40]){
   if((await receipt()).rows[1].hp<90||shots.some(s=>s.id===2))break
   if(correction)heading=normalize(heading+await turnBy(correction))
   await waitTicks((await receipt()).tick+4,15000)
 }
 await expect(()=>window.dizimoRouteProof.frames.some(f=>f.rows[1]?.hp===54&&f.rows[1]?.body?.impacts===1),null,60000)
 assert(shots[1]?.id===2,'second shot real trusted event from visible eligible second guard')
 second=await proveReturn(2)
 const trace=await frames()
 assert(trace.every((f,i)=>f.stats.worlds===1&&(!i||f.stats.worldSteps-trace[i-1].stats.worldSteps<=f.tick-trace[i-1].tick)))
 assert(trace.some(f=>f.stats.resident===2&&f.stats.eligible===2))
 assert(trace.filter(f=>f.rows[1]?.hp===54).every(f=>f.rows[0]?.hp===54),'no duplicate damage to first guard')
 for(const shot of shots)assert(trace.some(f=>f.tick>=shot.observed.tick&&f.tick<shot.observed.tick+90&&f.mana<shot.observed.mana-6),'actual paid mana edge')
 const beforeRestart=await receipt()
 stage='actual restart and cleanup'
 await page.keyboard.press('Escape');await button('Reiniciar encontro seco').click({noWaitAfter:true})
 await expect(()=>{const n=document.getElementById('dizimoPreviewHud');if(n.hidden||!document.getElementById('loading').hidden||!n.dataset.rows)return false
  const rows=JSON.parse(n.dataset.rows),s=JSON.parse(n.dataset.stats);return rows.length===2&&rows.every(a=>a.hp===90&&a.body?.impacts===0&&a.body?.returns===0)&&s.worlds===1&&s.joints===0&&s.segments===0&&s.resident===2
 },null,90000)
 const restarted=await receipt()
 const observed=await page.evaluate(()=>({inputs:window.dizimoRouteProof.inputs,overflow:window.dizimoRouteProof.overflow,production:typeof window.lab==='undefined',noQuery:!location.search,campaignKeys:Object.keys(localStorage).filter(k=>k.startsWith('comedia.1.')||k==='comedia.names')}))
 assert(!observed.overflow&&observed.production&&observed.noQuery)
 assert.deepEqual(observed.campaignKeys,[]);assert(observed.inputs.filter(i=>i.type==='mousedown'&&i.canvas&&i.button===0).length>=2)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await photo('actual-restarted')
 await writeFile(join(out,'receipt.json'),JSON.stringify({initial,first,turns,moves,shots,second,beforeRestart,restarted,trace,observed,errors,network},null,2))
 console.log('PASS actual same-session two-guard native dry route and restart',JSON.stringify({first:first.moved.tick,second:second.moved.tick,worlds:restarted.stats.worlds,errors,network}))
}catch(error){
 const actual=await receipt().catch(()=>null),trace=await frames().catch(()=>[])
 console.error('Two-guard native route failure',stage,actual,errors,network,String(error))
 await writeFile(join(out,'failure.json'),JSON.stringify({stage,actual,first,second,shots,turns,moves,trace,errors,network,error:String(error)},null,2))
 await photo('failure').catch(()=>{})
 throw error
}finally{await browser.close()}
