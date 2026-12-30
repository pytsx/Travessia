// Actual campaign menu and normal Game, no custom terrain/voxel/lab map.
// Test-build lab is used ONLY for diagnostics, deterministic fixed input
// stepping and camera captures. No direct pose, shot, mission or world edits.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.HEIGHTFIELD_NATIVE_OUT??'dist/heightfield-native');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const testURL=pathToFileURL(resolve('dist/test-index.html')).href,prodURL=pathToFileURL(resolve('dist/index.html')).href
const profile={name:'Solo Selva real',free:false,chapter:0,origin:'fire',difficulty:.57,kills:4,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:42,1:43},levels:{0:{taken:[1,2],dead:[0,1,2,3],heard:false}}}
const receipt={}
async function setup(page,profile){
 await page.addInitScript(profile=>{
   const slot='comedia.1.campanha.'+profile.name.toLowerCase()
   if(!localStorage.getItem(slot)){localStorage.setItem('comedia.names',JSON.stringify([profile.name]));localStorage.setItem(slot,JSON.stringify(profile))}
   localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false}))
   const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.heightfieldFrozen)fn(t)})
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
 },profile)
}
async function open(page,url,diagnostic){
 await page.goto(url)
 await page.getByRole('button',{name:'Campanha',exact:true}).click()
 await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden)
 if(await page.locator('#skip').isVisible())await page.locator('#skip').click()
 await page.waitForFunction(()=>!document.querySelector('#hud').hidden)
 if(!diagnostic)return
 await page.waitForFunction(()=>lab.game?.mode==='play'&&lab.view?.campaignBridge)
 await page.evaluate(()=>{
  window.heightfieldFrozen=true
  const g=lab.game,v=lab.view,dt=1/60,bridge=v.campaignBridge
  let terminal=null
  g.onProjectileEvent=e=>{if(e.type==='terminated')terminal=e}
  const step=(input={})=>{v.campaignBridge?.update(true);g.tick(dt,input);v.campaignBridge?.update(true)}
  function move(axis,direction,goal,limit=1600){
   let n=0
   const pred=()=>direction>0?g.p[axis]>=goal:g.p[axis]<=goal
   for(;n<limit&&!pred();n++){
    step(axis==='x'?{x:direction,run:true}:{z:-direction,run:true})
    if(g.p.hp<=0||g.mode!=='play')break
   }
   return {n,x:g.p.x,z:g.p.z,hp:g.p.hp,grounded:g.p.grounded,reached:pred(),bridge:bridge.heightfieldPreparation}
  }
  function aimYaw(yaw){for(let i=0;i<180&&Math.abs(g.p.yaw-yaw)>.03;i++)step({look:Math.sign(yaw-g.p.yaw)})}
  function aimPitch(pitch){for(let i=0;i<100&&Math.abs(g.p.pitch-pitch)>.02;i++)step({tilt:Math.sign(pitch-g.p.pitch)})}
  function inspect(){const h=g.heightfieldVisit,gl=v.gl.getContext(),p=g.p;return {chapter:g.i,revision:h?.receiver.revision??null,source:h?.sourceId,checkpoint:h?.receiver.snapshot(),last:h?.last,bridge:bridge.heightfieldPreparation,active:bridge.active,progress:bridge.progress,x:p.x,z:p.z,y:p.y,support:p.support,grounded:p.grounded,hp:p.hp,spells:g.data.spells,mana:p.mana,glError:gl.getError(),contextLost:gl.isContextLost(),terminal:terminal&&{reason:terminal.reason,point:terminal.contactPoint,target:terminal.target?.kind}}}
  function approachCast(){const r=[move('z',-1,24),move('x',-1,-15)];if(r.some(a=>!a.reached))throw Error('Could not walk real route '+JSON.stringify(r));for(let i=0;i<30;i++)step({});g.equip('fire');aimPitch(Math.atan2(g.field.height(g.p.x,18)-g.eye(g.p)+.1,g.p.z-18));return inspect()}
  function paid(){const count=g.data.spells;terminal=null;let timing=0;for(let i=0;i<62;i++){const t=performance.now();step({secondary:true});timing=Math.max(timing,performance.now()-t)}for(let i=0;i<90&&!terminal;i++){const t=performance.now();step({});timing=Math.max(timing,performance.now()-t)}if(g.data.spells!==count+1)throw Error('Charge did not consume exactly one paid action');return {...inspect(),maxFixedStepMs:timing}}
  function visual(){v.draw(dt,null);return document.querySelector('#world').toDataURL('image/png')}
  function queueWork(){const timings=[];for(let i=0;i<48&&!bridge.heightfieldPreparation?.ready;i++){const t=performance.now();bridge.work();timings.push(performance.now()-t)}return {timings,bridge:bridge.heightfieldPreparation}}
  async function driveBridge(goal=8){
   let n=0,maxStep=0
   for(;n<2200&&g.mode==='play'&&bridge.progress<goal;n++){
    const p=g.p,before={x:p.x,z:p.z+bridge.origin},globalZ=p.z+bridge.origin
    const target=globalZ>-72?{x:0,z:-72-bridge.origin}:bridge.route.stationAt(bridge.progress+2).point
    const wanted=Math.atan2(target.x-p.x,p.z-(globalZ>-72?target.z:target.z-bridge.origin)),delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
    step({look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65?1:0,run:true})
    maxStep=Math.max(maxStep,Math.hypot(p.x-before.x,p.z+bridge.origin-before.z))
    if(n%12===0)await Promise.resolve()
    if(n%120===0)v.draw(dt,null)
   }
   return {...inspect(),n,maxStep}
  }
  function useLastItem(){const target=g.target;const yaw=Math.atan2(target.x-g.p.x,-(target.z-g.p.z));aimYaw(yaw);aimPitch(-.04);g.action('primary');for(let i=0;i<60;i++)step({});aimYaw(0);return {finished:g.mission.finished,taken:g.level.taken}}
  window.heightfieldProof={step,move,inspect,approachCast,paid,visual,queueWork,driveBridge,useLastItem,save(){g.save()},field(x,z){const from={x,y:g.field.height(x,z)+2,z},to={x,y:g.field.height(x,z)-2,z},hit=g.character.sweepHeightfieldContact?.(from,to,.04);return {height:g.field.height(x,z),hit:hit?.contactPoint}},bridgeStep(){const t=performance.now();bridge.work();return {ms:performance.now()-t,state:bridge.heightfieldPreparation}}}
 })
}
async function image(page,name){const raw=await page.evaluate(()=>heightfieldProof.visual());writeFileSync(join(out,name+'.png'),Buffer.from(raw.split(',')[1],'base64'))}
const errors=[],network=[]
async function pageFor(p){const page=await newNativeAudioPage(browser,{viewport:{width:768,height:432},offline:true});page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,500))});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});page.setDefaultTimeout(180000);await setup(page,p);return page}
try{
 if(process.env.HEIGHTFIELD_CONTROL_ONLY==='1'){
  const plain={...profile,name:'Solo Selva controle',levels:{0:{taken:[0,1,2],dead:[0,1,2,3],heard:false}}}
  const c=await pageFor(plain);await open(c,testURL,true)
  receipt.control=await c.evaluate(async()=>({start:heightfieldProof.inspect(),walk:heightfieldProof.move('z',-1,-45,1300),end:await heightfieldProof.driveBridge(8)}))
  writeFileSync(join(out,'control-only.json'),JSON.stringify({receipt,errors,network},null,2))
  console.log('Untouched control',JSON.stringify({start:receipt.control.start.bridge,end:{x:receipt.control.end.x,z:receipt.control.end.z,progress:receipt.control.end.progress,grounded:receipt.control.end.grounded,active:receipt.control.end.active,n:receipt.control.end.n,maxStep:receipt.control.end.maxStep},errors,network}))
  await c.close()
 }else{
 const p=await pageFor(profile)
 await open(p,testURL+'?heightfield-impact=1',true)
 receipt.start=await p.evaluate(()=>heightfieldProof.approachCast());assert.equal(receipt.start.revision,0);assert.ok(receipt.start.bridge.ready)
 await image(p,'before')
 receipt.first=await p.evaluate(()=>heightfieldProof.paid());assert.equal(receipt.first.revision,1);assert.equal(receipt.first.last.status,'committed');assert.equal(receipt.first.terminal.reason,'ground');assert.equal(receipt.first.bridge.ready,false)
 const point=receipt.first.terminal.point
 await image(p,'after')
 receipt.work=await p.evaluate(()=>heightfieldProof.queueWork());assert.ok(receipt.work.bridge.ready);assert.equal(receipt.work.bridge.applied,1)
 receipt.firstReturn=await p.evaluate(point=>({leave:heightfieldProof.move('z',-1,15),back:heightfieldProof.move('z',1,18),sample:heightfieldProof.field(point.x,point.z),end:heightfieldProof.inspect()}),point)
 assert.ok(receipt.firstReturn.leave.reached&&receipt.firstReturn.back.reached&&receipt.firstReturn.end.grounded)
 await p.evaluate(()=>heightfieldProof.save())
 const saved=await p.evaluate(name=>JSON.parse(localStorage.getItem('comedia.1.campanha.'+name.toLowerCase())),profile.name)
 assert.equal(saved.levels[0].heightfieldImpact.receiver.revision,1)
 // Same normal entry, no opt-in query: save must restore the visit before
 // rendering and the inactive bridge is baked from that restored field.
 await open(p,testURL,true)
 receipt.reopened=await p.evaluate(point=>({state:heightfieldProof.inspect(),sample:heightfieldProof.field(point.x,point.z)}),point)
 assert.equal(receipt.reopened.state.revision,1);assert.ok(receipt.reopened.state.bridge.ready);assert.deepEqual(receipt.reopened.state.checkpoint,receipt.firstReturn.end.checkpoint)
 assert.equal(receipt.reopened.sample.height,receipt.firstReturn.sample.height);assert.deepEqual(receipt.reopened.sample.hit,receipt.firstReturn.sample.hit)
 await p.evaluate(()=>heightfieldProof.approachCast())
 receipt.second=await p.evaluate(()=>heightfieldProof.paid());assert.equal(receipt.second.revision,2);assert.equal(receipt.second.bridge.ready,false)
 // Deliberately withhold rendering work during input ticks: prove gate cannot
 // activate even after a long delay. No teleport or mission state mutation.
 receipt.route=await p.evaluate(()=>({leave:heightfieldProof.move('z',-1,15),back:heightfieldProof.move('z',1,18),south:heightfieldProof.move('z',1,28.7),east:heightfieldProof.move('x',1,-7.5),ritual:heightfieldProof.useLastItem(),path:heightfieldProof.move('x',1,0),gate:heightfieldProof.move('z',-1,-43,1100),state:heightfieldProof.inspect()}))
 assert.ok(receipt.route.ritual.finished);assert.equal(receipt.route.state.active,false);assert.equal(receipt.route.state.bridge.ready,false);assert.ok(receipt.route.state.z>-43.1);assert.ok(receipt.route.state.z<-39)
 receipt.reconcile=await p.evaluate(()=>heightfieldProof.queueWork());assert.ok(receipt.reconcile.bridge.ready);assert.equal(receipt.reconcile.bridge.applied,2)
 receipt.cross=await p.evaluate(()=>{heightfieldProof.move('z',-1,-45,400);return heightfieldProof.driveBridge(8)});assert.equal(receipt.cross.active,true);assert.ok(receipt.cross.progress>=8&&receipt.cross.grounded&&receipt.cross.maxStep<.42)
 await image(p,'bridge')
 assert.ok(!receipt.cross.contextLost&&receipt.cross.glError===0)
 await p.close()
 // A separate untouched save, no opt-in, should not obtain a revision gate.
 const plain={...profile,name:'Solo Selva controle',levels:{0:{taken:[0,1,2],dead:[0,1,2,3],heard:false}}}
 const c=await pageFor(plain);await open(c,testURL,true)
 receipt.control=await c.evaluate(async()=>({start:heightfieldProof.inspect(),walk:heightfieldProof.move('z',-1,-45,1300),end:await heightfieldProof.driveBridge(8)}))
 assert.equal(receipt.control.start.revision,null);assert.equal(receipt.control.start.bridge,null);assert.equal(receipt.control.end.active,true);assert.ok(receipt.control.end.progress>=8&&receipt.control.end.grounded);await c.close()
 // Production smoke of actual saved terrain without test-build lab or query.
 const prod=await pageFor(saved);await open(prod,prodURL+'?heightfield-impact=1&brasa-impact=1',false)
 receipt.production=await prod.evaluate(name=>({lab:typeof window.lab,saved:JSON.parse(localStorage.getItem('comedia.1.campanha.'+name.toLowerCase())).levels[0].heightfieldImpact.receiver.revision,loading:document.querySelector('#loading').hidden}),saved.name)
 assert.deepEqual(receipt.production,{lab:'undefined',saved:1,loading:true});await prod.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(join(out,'proof.json'),JSON.stringify({receipt,errors,network},null,2));console.log('Normal campaign heightfield actual input route PASS')
 }
}finally{writeFileSync(join(out,'partial.json'),JSON.stringify({receipt,errors,network},null,2));await browser.close()}
