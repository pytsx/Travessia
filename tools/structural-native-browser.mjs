// Native ordinary campaign, seed fixture; fixed browser rAF delivery only.
// No game/physics/weather/position assignment, no direct action or tick calls.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/structural-native-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),mode=process.env.STRUCTURAL_EXPECT??'candidate',repeats=+(process.env.REPEATS??2),W=+(process.env.WIDTH??640),H=+(process.env.HEIGHT??400)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const target={id:'t:130:l:1',x:-1.6373986916481478,y:7.679418760001138,z:40.80863416873194}
const norm=v=>Math.hypot(...v),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),results=[]
async function run(heavy,chargeTicks,repeat){
 const label=repeat+'-'+(heavy?'meteoro':'brasa'),p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1})
 p.setDefaultTimeout(120000)
 const errors=[],network=[],data={...fresh('Pareado estrutural',false),chapter:0,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57}
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false,sensitivity:1}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const kind of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(kind,e=>{if(e.isTrusted)window.trusted++},true)
  const native=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),pending=new Map(),nativeIds=new Map();let seq=0,clock=performance.now(),lastReal=-1,locked=false
  window.requestAnimationFrame=cb=>{
   const id=++seq
   if(locked){pending.set(id,cb);return id}
   nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}
    if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock)
    if(window.lab?.game?.mode==='play'&&!lab.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden){locked=true;window.structureLocked=true}
   }));return id
  }
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.structureReady=()=>locked&&pending.size>0
  window.structureDebug=()=>({locked,pending:pending.size,nativeIds:nativeIds.size,seq,clock,lastReal})
  window.structureStep=()=>{if(!locked||!pending.size)throw Error('Fixed native frame unavailable');const q=[...pending.values()];pending.clear();clock+=1000/60;for(const cb of q)cb(clock)}
 },{data,k:key(data.name,data.free)})
 await p.goto(pathToFileURL(input).href)
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · '+regions[0].name,exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game&&lab.game.vegetationResponse,null,{polling:100})
 console.log('NATIVE INITIALIZED',label,await p.evaluate(()=>({mode:lab.game.mode,film:!!lab.film,tick:lab.game.vegetationResponse.state.tick})))
 if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').click({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
 try{await p.waitForFunction(()=>window.structureReady(),null,{polling:100})}catch(e){const diagnostic=await p.evaluate(()=>({raf:window.structureDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,loading:document.querySelector('#loading')?.hidden,hud:document.querySelector('#hud')?.hidden,movie:document.querySelector('#movie')?.hidden,menu:document.querySelector('#menu')?.hidden,tick:window.lab?.game?.vegetationResponse?.state.tick,visibility:document.visibilityState}));writeFileSync(join(out,label+'-lock-failure.json'),JSON.stringify({diagnostic,errors,network},null,2));console.error('NATIVE LOCK FAILED',label,JSON.stringify({diagnostic,errors,network}));throw e}
 console.log('NATIVE LOCKED',label,await p.evaluate(()=>window.structureDebug()))
 await p.waitForTimeout(1000) // normal intro input gesture gate (performance.now)
 const sample=()=>p.evaluate(()=>{
  const g=lab.game,r=g.vegetationResponse,o=g.p,b=g.shots.find(s=>s.from===o&&s.kind==='fire'),x=[0,0,0];r.state.sample('t:130:l:1',x)
  const root=[0,0,0];r.state.sample('t:130',root)
  const owner=r.branchPose.owner('t:130'),native=g.posedWoodContact,gl=lab.view.gl.getContext()
  return {tick:r.state.tick,pose:[o.x,o.z,o.yaw,o.pitch],vel:[o.vx,o.vz],eye:g.eye(o)-.1,mana:o.mana,hp:o.hp,spells:g.data.spells,kills:g.data.kills,equipped:o.equipped,charge:o.charge,mode:g.mode,grounded:o.grounded,wait:o.wait,switchTime:o.switchTime,cooldown:g.book.remaining('fire',g.time),shot:b?{v:[b.vx,b.vy,b.vz],heavy:b.heavy,energyJ:b.physicalStimulus?.energyJ}:null,branch:x,root,committedGroup:owner?.values?Array.from(owner.values):null,active:r.branchPose.active,receipt:r.stats.lastImpact,rootResponseMax:r.rootResponseMax,limbResponseMax:r.branchPose.responseMax,gl:gl.getError(),trusted:window.trusted}
 })
 const step=async(n=1,capture=null)=>{const png=await p.evaluate(({n,capture})=>{for(let i=0;i<n;i++)window.structureStep();if(!capture)return null;const r=lab.game.vegetationResponse,s=r.stats.lastImpact,v=[0,0,0];r.state.sample('t:130:l:1',v);if(capture==='contact'&&!(s?.id==='t:130:l:1'&&s.status==='committed'&&Math.hypot(...v)>0))return null;return document.querySelector('#world').toDataURL('image/png')},{n,capture});const s=await sample();if(png){assert.ok(png.startsWith('data:image/png;base64,'));const b=Buffer.from(png.split(',')[1],'base64');assert.ok(b.length>2048,'empty capture');writeFileSync(join(out,label+'-'+(capture==='aim'?'aim':String(s.tick).padStart(4,'0'))+'.png'),b)}return s}
 const until=async(test,max=200)=>{let s=await sample();for(let i=0;i<max&&!test(s);i++)s=await step();assert.ok(test(s),JSON.stringify({reason:'wait exceeded',s}));return s}
 const screen={x:W/2,y:H/2};let mouse={...screen};await p.mouse.move(mouse.x,mouse.y)
 async function axis(field,desired){
  const kpos=field===2?'ArrowRight':'ArrowUp',kneg=field===2?'ArrowLeft':'ArrowDown',increment=field===2?2.15/60:1.5/60
  const diff=s=>field===2?wrap(desired-s.pose[field]):desired-s.pose[field]
  let s=await sample(),delta=diff(s),n=Math.floor(Math.abs(delta)/increment)
  if(n>0){const k=delta>0?kpos:kneg;await p.keyboard.down(k);try{await step(n)}finally{await p.keyboard.up(k)}}
  for(let i=0;i<5;i++){s=await sample();delta=diff(s);if(Math.abs(delta)<=.00125)return;const px=Math.round(delta/.0023);if(field===2)mouse.x+=px;else mouse.y-=px;assert.ok(mouse.x>W*.2&&mouse.x<W*.8&&mouse.y>H*.2&&mouse.y<H*.8);await p.mouse.move(mouse.x,mouse.y)}
  assert.ok(Math.abs(diff(await sample()))<=.003)
 }
 const initial=await sample(),tree=await p.evaluate(()=>{const t=lab.game.scenery[130];return {x:t.x,z:t.z,r:t.r,playerR:lab.game.p.r}})
 assert.ok(initial.mode==='play'&&initial.rootResponseMax===(mode==='candidate'?.35:.16)&&initial.limbResponseMax===(mode==='candidate'?.65:.20),JSON.stringify(initial))
 await axis(2,Math.atan2(tree.x-initial.pose[0],-(tree.z-initial.pose[1])));await axis(3,-.20)
 await p.keyboard.down('KeyW')
 try{await until(s=>Math.hypot(s.pose[0]-tree.x,s.pose[1]-tree.z)<tree.r+tree.playerR+.12,200)}finally{await p.keyboard.up('KeyW')}
 await p.keyboard.down('KeyS');try{await step(30)}finally{await p.keyboard.up('KeyS')}
 await step(40);await p.keyboard.press('Digit2');await until(s=>s.equipped==='fire'&&s.switchTime===0&&s.cooldown===0&&s.mana>=20&&s.wait<=0)
 const at=await sample();await axis(2,Math.atan2(target.x-at.pose[0],-(target.z-at.pose[1])));await axis(3,Math.atan2(target.y-at.eye,Math.hypot(target.x-at.pose[0],target.z-at.pose[1])))
 const aimed=await step(1,'aim');assert.ok(aimed.grounded&&norm(aimed.vel)<.03,JSON.stringify(aimed));console.log('NATIVE AIMED',label,JSON.stringify({pose:aimed.pose,tick:aimed.tick,eye:aimed.eye,target}))
 let s=aimed,n=0
 if(heavy){
  await p.mouse.down({button:'right'});try{while(s.spells===aimed.spells&&n<120){s=await step();n++}}finally{await p.mouse.up({button:'right'})}
 }else{
  await step(Math.max(0,chargeTicks-1));await p.mouse.down();await p.mouse.up();s=await step();n=chargeTicks
 }
 if(!s.shot)s=await until(q=>q.shot!==null,60)
 assert.equal(s.spells,aimed.spells+1);assert.equal(s.shot.heavy,heavy);assert.equal(s.shot.energyJ,heavy?6000:500)
 const launch=s,frames=[],durations=[]
 for(let i=0;i<720;i++){
  const t0=performance.now();s=await step(1,i<60&&i%12===0?'contact':null);const ms=performance.now()-t0;durations.push(ms);frames.push({tick:s.tick,branch:s.branch,root:s.root,active:s.active,shot:s.shot,receipt:s.receipt,committedGroup:s.committedGroup,gl:s.gl})
  if(s.receipt&&s.receipt.id!==target.id&&s.receipt.status==='committed')break
  if(s.receipt?.id===target.id&&!s.active&&!s.shot&&frames.some(q=>norm(q.branch)>.001))break
 }
 const peak=frames.reduce((a,b)=>norm(a.branch)>=norm(b.branch)?a:b),end=s
 const receipt=frames.find(q=>q.receipt?.status==='committed')?.receipt
 const record={label,heavy,repeat,chargeTicks:n,initial,aimed,launch,receipt,peakM:norm(peak.branch),peakTick:peak.tick,peak,end,errors,network,frames,durations}
 writeFileSync(join(out,label+'.json'),JSON.stringify(record,null,2));results.push(record)
 console.log('NORMAL NATIVE',JSON.stringify({label,aimed:aimed.pose,aimTick:aimed.tick,launchTick:launch.tick,shot:launch.shot,receipt,peakM:record.peakM,peakTick:peak.tick,endActive:end.active}))
 assert.equal(receipt?.id,target.id,'Do not substitute another branch or silently claim paired success')
 assert.ok(receipt.appliedJ>0&&receipt.appliedJ<=receipt.allocatedJ);assert.equal(end.spells,aimed.spells+1);assert.equal(end.kills,aimed.kills);assert.equal(end.active,0);assert.ok(end.trusted>10)
 assert.ok(peak.committedGroup?.slice(4,7).some(x=>x));assert.ok(peak.committedGroup?.every((x,i)=>Math.floor(i/4)===1||x===0));assert.ok(frames.every(f=>f.gl===0&&norm(f.root)<.002));assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 if(mode==='candidate')assert.ok(Math.abs(record.peakM-end.receipt.peakDeflectionM)<.002)
 await p.close();return record
}
try{
 for(let repeat=0;repeat<repeats;repeat++){
  const b=await run(true,0,repeat),a=await run(false,b.chargeTicks,repeat)
  assert.ok(Math.hypot(a.aimed.pose[0]-b.aimed.pose[0],a.aimed.pose[1]-b.aimed.pose[1])<.015,'paired positions differ')
  assert.ok(Math.abs(wrap(a.aimed.pose[2]-b.aimed.pose[2]))<.003&&Math.abs(a.aimed.pose[3]-b.aimed.pose[3])<.003)
  assert.ok(Math.hypot(...a.launch.shot.v.map((x,i)=>x-b.launch.shot.v[i]))<.10,'actual launch direction differs')
  if(mode==='candidate'){assert.ok(Math.abs(a.receipt.lever-b.receipt.lever)<.035,'paired lever differs');assert.ok(b.peakM>a.peakM*1.35,'actual stronger stimulus did not yield greater deflection')}
  console.log('PAIRED',JSON.stringify({repeat,peaks:[a.peakM,b.peakM],ratio:b.peakM/a.peakM,lever:[a.receipt.lever,b.receipt.lever],peakTicks:[a.peakTick,b.peakTick],chargeTicks:b.chargeTicks}))
 }
 writeFileSync(join(out,'summary.json'),JSON.stringify(results.map(({frames,durations,...r})=>r),null,2))
}finally{await browser.close()}
