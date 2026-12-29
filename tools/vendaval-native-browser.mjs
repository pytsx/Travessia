// Actual normal campaign browser fixture. No direct Game.tick/cast, actor,
// player, fixture target, camera or weather assignments. Only save profile,
// trusted controls, deterministic native animation delivery and read-only sampling.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/vendaval-native-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),W=+(process.env.WIDTH??640),H=+(process.env.HEIGHT??400)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),results=[]
async function run(kind){
 const label=kind,p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1});p.setDefaultTimeout(120000)
 // Normal saved profile with legitimately unlocked rank, no free/studio mode.
 const data={...fresh('Vendaval real',false),chapter:0,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57,gifts:{ranks:{gust:1}}},errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false,sensitivity:1}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const kind of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(kind,e=>{if(e.isTrusted)window.trusted++},true)
  const native=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),pending=new Map(),nativeIds=new Map();let seq=0,clock=performance.now(),lastReal=-1,locked=false
  window.requestAnimationFrame=cb=>{const id=++seq;if(locked){pending.set(id,cb);return id}nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock);if(window.lab?.game?.mode==='play'&&!lab.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden)locked=true}));return id}
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.areaReady=()=>locked&&pending.size>0
  window.areaDebug=()=>({locked,pending:pending.size,nativeIds:nativeIds.size,seq,clock,lastReal})
  window.areaStep=()=>{if(!locked||!pending.size)throw Error('Fixed native frame unavailable');const q=[...pending.values()];pending.clear();clock+=1000/60;for(const cb of q)cb(clock)}
 },{data,k:key(data.name,data.free)})
 try{
  await p.goto(pathToFileURL(input).href)
  await p.getByRole('button',{name:'Campanha',exact:true}).click()
  await p.getByRole('button',{name:'Continuar · '+regions[0].name,exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game&&lab.game.vegetationResponse,null,{polling:100})
  if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').click({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
  await p.waitForFunction(()=>window.areaReady(),null,{polling:100})
  await p.waitForTimeout(1000) // normal intro gesture gate; not simulated dt
  const sample=()=>p.evaluate(()=>{
   const g=lab.game,r=g.vegetationResponse,o=g.p,aim=g.effectiveAim?.()??o,receipt=r.stats.lastArea
   const enemies=g.alive.map(m=>({id:m.id,kind:m.kind,x:m.x,z:m.z,hp:m.hp,visible:g.canSee(o,m),distance:Math.hypot(m.x-o.x,m.z-o.z)})).sort((a,b)=>a.distance-b.distance)
   const v=new Float64Array(3),poseMax={},poseById={}
   for(const c of receipt?.selected??[]){r.state.sample(c.id,v);const mag=Math.hypot(...v);poseMax[c.profile]=Math.max(poseMax[c.profile]??0,mag);poseById[c.id]=Array.from(v)}
   return {tick:r.state.tick,pose:[o.x,o.z,o.yaw,o.pitch],aimYaw:aim.yaw,eye:g.eye(o),mana:o.mana,hp:o.hp,spells:g.data.spells,kills:g.data.kills,equipped:o.equipped,charge:o.charge,mode:g.mode,free:g.data.free,chapter:g.i,rank:g.book.rank('gust'),switchTime:o.switchTime,cooldown:g.book.remaining('gust',g.time),enemies,receipt,poseMax,poseById,active:r.state.activeCount,branchActive:r.branchPose?.active??0,applied:r.stats.appliedJ,gl:lab.view.gl.getContext().getError(),trusted:window.trusted}
  })
  const step=async(n=1,capture=null)=>{const png=await p.evaluate(({n,capture})=>{for(let i=0;i<n;i++)window.areaStep();return capture?document.querySelector('#world').toDataURL('image/png'):null},{n,capture});const s=await sample();if(png){assert.ok(png.startsWith('data:image/png;base64,'));const b=Buffer.from(png.split(',')[1],'base64');assert.ok(b.length>2048,'empty capture');writeFileSync(join(out,label+'-'+capture+'.png'),b)}return s}
  const initial=await sample();assert(initial.mode==='play'&&!initial.free&&initial.chapter===0&&initial.rank===1&&initial.spells===0)
  await p.mouse.move(W/2,H/2);await p.keyboard.press('Digit8')
  if(kind==='environment-only'){
   let s=await step(40);assert.equal(s.equipped,'gust');assert.equal(s.enemies.length,0);assert.equal(s.switchTime,0)
   await p.mouse.down();await p.mouse.up();s=await step()
   assert.equal(s.spells,1);assert.equal(s.enemies.length,0);assert(s.receipt?.status==='committed'&&s.receipt.appliedJ>0);assert.equal(s.receipt.energyJ,240);assert.equal(s.kills,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(s.gl,0)
   writeFileSync(join(out,label+'.json'),JSON.stringify({initial,end:s,errors,network},null,2));return
  }
  // Follow actual normal wave. Fixed W and yaw controls mirror CPU route;
  // adaptive read-only observation compensates for tiny keyboard quantization.
  let s=await sample(),target=null,held=new Set()
  async function keys(desired){for(const k of [...held])if(!desired.includes(k)){await p.keyboard.up(k);held.delete(k)}for(const k of desired)if(!held.has(k)){await p.keyboard.down(k);held.add(k)}}
  try{for(let i=0;i<1000;i++){
   const nearest=s.enemies[0],d=nearest?wrap(Math.atan2(nearest.x-s.pose[0],-(nearest.z-s.pose[1]))-s.pose[2]):0
   const desired=[];if(!nearest||Math.abs(d)<.2)desired.push('KeyW');if(nearest&&Math.abs(d)>.0358)desired.push(d>0?'ArrowRight':'ArrowLeft')
   await keys(desired);s=await step(nearest?1:Math.min(6,1000-i));if(!nearest)i+=5
   target=s.enemies.find(e=>e.distance<8&&e.visible);if(target)break
  }}finally{await keys([])}
  assert(target,'Natural normal-Selva wave never entered valid range');assert.equal(target.kind,'onça')
  for(let i=0;i<120;i++){s=await sample();const near=s.enemies.find(e=>e.id===target.id);assert(near);const d=wrap(Math.atan2(near.x-s.pose[0],-(near.z-s.pose[1]))-s.aimYaw);if(Math.abs(d)<.1)break;const k=d>0?'ArrowRight':'ArrowLeft';await p.keyboard.down(k);try{await step()}finally{await p.keyboard.up(k)}}
  const aimed=await step(1,'0000-aim');const enemy=aimed.enemies.find(e=>e.id===target.id)
  assert(enemy?.visible&&enemy.distance<10);assert.equal(aimed.equipped,'gust');assert.equal(aimed.switchTime,0);assert.equal(aimed.cooldown,0)
  let release=aimed,n=0
  if(kind==='hold'){await p.mouse.down({button:'right'});try{while(release.spells===aimed.spells&&n<120){release=await step(1,n%6===0?'charge-'+String(n).padStart(4,'0'):null);n++}}finally{await p.mouse.up({button:'right'})}}
  else {await p.mouse.down();await p.mouse.up();release=await step(1,'0001-release')}
  writeFileSync(join(out,label+'-cast.json'),JSON.stringify({aimed,release},null,2));const receipt=release.receipt
  assert.equal(release.spells,aimed.spells+1);assert(receipt?.status==='committed');assert.equal(receipt.eventId,'area:'+release.spells)
  assert.equal(receipt.energyJ,kind==='hold'?650:240);assert(receipt.appliedJ>0&&receipt.appliedJ<=receipt.energyJ);assert(Math.abs(receipt.appliedJ+receipt.unappliedJ-receipt.energyJ)<1e-7)
  assert(release.enemies.some(e=>e.id===enemy.id&&e.hp<enemy.hp),'accepted cast must affect real onça')
  const counts={};for(const c of receipt.selected){counts[c.profile]=(counts[c.profile]??0)+1;if(c.profile==='tree')assert(/^t:\d+$/.test(c.id))}
  assert(counts.grass>0&&counts.bush>0&&counts.tree>0,'Do not claim root evidence if route did not select a tree')
  const peaks={...release.poseMax},frames=[],durations=[]
  for(let i=0;i<120;i+=4){const t0=performance.now();s=await step(4,'motion-'+String(i/4).padStart(4,'0'));durations.push(performance.now()-t0)
   for(const [k,v] of Object.entries(s.poseMax))peaks[k]=Math.max(peaks[k]??0,v)
   frames.push({tick:s.tick,pose:s.pose,poseMax:s.poseMax,poseById:s.poseById,gl:s.gl,applied:s.applied,branchActive:s.branchActive})
  }
  assert(peaks.grass>.02&&peaks.bush>.02&&peaks.tree>.005);assert(frames.every(f=>f.gl===0&&f.applied===release.applied&&f.branchActive===0))
  // Native animation to rest, no extra casts. Root/bush remain exact zero
  // or within residual tolerance; ground pressure elsewhere is legitimate.
  for(let i=0;i<300&&s.mode==='play'&&((s.poseMax.tree??0)>.001||(s.poseMax.bush??0)>.001);i+=6)s=await step(6)
  assert((s.poseMax.tree??0)<.001&&(s.poseMax.bush??0)<.001);assert.equal(s.spells,release.spells);assert(s.trusted>10)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(s.gl,0)
  const record={label,initial,aimed,release,receipt,counts,peaks,end:s,chargeTicks:n,frames,durations,errors,network};results.push(record)
  writeFileSync(join(out,label+'.json'),JSON.stringify(record,null,2))
  console.log('VENDAVAL NATIVE',JSON.stringify({kind,counts,peaks,energy:receipt.energyJ,appliedJ:receipt.appliedJ,occluded:receipt.occluded,aimed:aimed.pose,enemy:enemy.hp,after:release.enemies.find(e=>e.id===enemy.id)?.hp,end:s.poseMax}))
 }catch(e){const debug=await p.evaluate(()=>({raf:window.areaDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,tick:window.lab?.game?.vegetationResponse?.state.tick})).catch(()=>null);writeFileSync(join(out,label+'-failure.json'),JSON.stringify({debug,message:e.message,errors,network},null,2));throw e}
 finally{await p.close()}
}
try{for(const kind of ['tap','hold','environment-only'])await run(kind);writeFileSync(join(out,'summary.json'),JSON.stringify(results.map(({frames,durations,...r})=>r),null,2))}
finally{await browser.close()}
