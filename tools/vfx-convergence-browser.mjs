// Actual native offline game A/B. The fixture supplies identical resident
// actor positions and legal input to Game.action/tick, never a fake cast or
// VFX-only scene. Browser draw/camera/HUD remain the real runtime.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const out=resolve(process.env.VFX_PROOF_OUT??'dist/vfx-convergence-proof');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function run(mode){
 const dir=join(out,mode);await mkdir(dir,{recursive:true})
 const page=await browser.newPage({viewport:{width:920,height:600},offline:true,deviceScaleFactor:1});page.setDefaultTimeout(180000)
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await installNativeSilentSink(page)
 // Arm at begin, then freeze the native RAF queue at the exact loading→play
 // boundary. The previous candidate hit 3 extra simulation ticks while the
 // browser waiter returned; never normalize or overwrite actual game time.
 await page.addInitScript(()=>{
  const native=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window)
  let sequence=0,clock=performance.now(),lastReal=-1,locked=false
  const scheduled=new Map(),pending=new Map()
  const lock=()=>{if(window.__vfxArm&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){locked=true;window.__vfxLocked=true}}
  window.requestAnimationFrame=cb=>{
   const id=++sequence
   if(locked){pending.set(id,cb);return id}
   scheduled.set(id,native(real=>{
    scheduled.delete(id);lock()
    if(locked){pending.set(id,cb);return}
    if(lastReal!==real){lastReal=real;clock+=1000/60}
    cb(clock)
    lock()
   }));return id
  }
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=scheduled.get(id);if(n!==undefined){cancel(n);scheduled.delete(id)}}
  window.__vfxPending=()=>pending.size
 })

 await page.goto(pathToFileURL(resolve(mode==='before'?(process.env.VFX_BASELINE_HTML??'dist/before-vfx.html'):'dist/test-index.html')).href)
 await page.waitForFunction(()=>window.lab)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=1;lab.settings.postprocessing=true;lab.settings.third=false;lab.settings.music=0;lab.settings.vol=0;document.querySelector('#world').requestPointerLock=undefined;window.__vfxArm=true;void lab.begin(data)},{...fresh('Prova VFX',true),seeds:{0:234890}})
 await page.waitForFunction(()=>window.__vfxLocked&&window.__vfxPending()>0,null,{polling:100})
 console.log(mode,'actual Selva ready')
 // Synchronous native Game steps temporarily own the test fixture clock;
 // normal browser RAF cannot interleave during this evaluate callback.
 const result=await page.evaluate(()=>{
  let seed=234890;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const g=lab.game,v=lab.view,p=g.p,dt=1/60,targets=g.alive.filter(m=>!m.boss).slice(0,3)
  if(g.time!==0)throw Error('fixture did not lock initial play boundary: '+g.time)
  if(targets.length<3)throw Error('native Selva requires 3 resident mobs')
  const source={x:p.x,z:p.z},radii=[3.5,4.4,5.1],shifts=[0,.9,-.9]
  let fixture
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
   const positions=radii.map((dist,i)=>({x:source.x+Math.sin(yaw)*dist+Math.cos(yaw)*shifts[i],z:source.z-Math.cos(yaw)*dist+Math.sin(yaw)*shifts[i],y:0}))
   if(positions.every((q,i)=>g.field.depth(q.x,q.z)<.08&&g.canSee({...p,...source}, {...targets[i],...q}))){fixture={...source,yaw,positions};break}
  }
  if(!fixture)throw Error('no actual dry native visible actor fixture')
  const cases=[],frames=[];g.trial=null
  v.display.adapt=()=>1;v.display.scale=1;v.display.resize(1)
  function facts(){return {time:g.time,spells:g.data.spells,hp:p.hp,mana:p.mana,energy:p.energy,position:[p.x,p.y,p.z],rank:p.castRank,sublevel:p.castSublevel,charge:p.charge,cast:p.cast,targets:targets.map(m=>[m.id,m.hp,m.x,m.z,m.frozenUntil,m.boundUntil,m.stun]),shots:g.shots.map(s=>[s.x,s.y,s.z,s.life,s.damage,s.kind]),links:g.links.map(l=>[l.kind,l.targetId,l.until,l.x,l.y,l.z]),ward:p.wardUntil,save:JSON.stringify(g.data)}}
  function capture(label,kind,heavy,third=false){
   lab.settings.third=third;const time=performance.now();v.draw(dt,null);const renderMs=performance.now()-time,gl=v.display.gl
   const stats=v.magic.vfxAdoptionStats??null
   const png=gl.domElement.toDataURL('image/jpeg',.91)
   frames.push({label,kind,heavy,third,stats,legacyWorld:v.magic.stats.count,legacyOverlay:v.magic.legacyOverlaySegments??null,segments:v.magic.presentationSegments,dropped:v.magic.presentationDropped,gl:gl.getContext().getError(),renderMs,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,heap:performance.memory?.usedJSHeapSize??null,png})
  }
  function fixtureCase(kind,heavy){
   Object.assign(p,{x:fixture.x,z:fixture.z,y:0,vy:0,vx:0,vz:0,yaw:fixture.yaw,pitch:-.08,mana:100,hp:kind==='heal'?45:p.max,wait:0,cast:0,charge:0,wardUntil:0,shield:false})
   for(let i=0;i<targets.length;i++){const m=targets[i];Object.assign(m,{...fixture.positions[i],vy:0,stun:100,hp:500,max:500,wait:100,pulling:0,push:null,boundUntil:0,frozenUntil:0,wind:0,awake:false})}
   for(const m of g.friends)m.wait=100
   g.loadout.reset();g.book.cooldowns.delete(kind);const rank=heavy?3:1,sublevel=heavy?3:1
   g.book.profile.ranks[kind]=rank;g.book.profile.mastery[kind]={rank,sublevel,defeats:0,legacyCredit:0};g.equip(kind)
   v.magic.reset();g.links.length=0;g.shots.length=0;lab.settings.third=false;v.draw(dt,null)
  }
  for(const kind of ['fire','ice','pull','bolt','ward','heal','gust','drain'])for(const heavy of [false,true]){
   fixtureCase(kind,heavy);const before=facts(),tag=kind+'-'+(heavy?'hold':'tap')
   if(heavy){
    for(let i=0;i<45;i++)g.tick(dt,{secondary:true})
    if(!(p.charge>.8&&p.charge<1)||g.data.spells!==before.spells)throw Error('preparation not native '+kind)
    capture(tag+'-charge',kind,heavy)
    for(let i=0;i<10&&g.data.spells===before.spells;i++)g.tick(dt,{secondary:true})
   }else g.action('primary')
   if(g.data.spells!==before.spells+1)throw Error('actual accepted cast absent '+kind+'/'+heavy)
   capture(tag+'-release',kind,heavy)
   for(let i=0;i<8;i++)g.tick(dt,{secondary:false})
   if(heavy)capture(tag+'-3p',kind,heavy,true)
   const after=facts();cases.push({kind,heavy,before,after})
   // Retire actual effects, collisions and links before next isolated case.
   for(let i=0;i<230;i++)g.tick(dt,{})
   lab.settings.third=false;v.draw(dt,null)
  }
  return {fixture,cases,frames,nextRandom:Math.random(),glError:v.display.gl.getContext().getError()}
 })
 for(const frame of result.frames){await writeFile(join(dir,frame.label+'.jpg'),Buffer.from(frame.png.split(',')[1],'base64'));delete frame.png}
 await writeFile(join(out,mode+'.json'),JSON.stringify(result,null,2));await page.close();console.log(mode,'cases',result.cases.length,'native frames',result.frames.length,'GL',result.glError)
 return result
}
try{
 const before=await run('before')
 const after=await run('after')
 assert.deepEqual(before.fixture,after.fixture);assert.deepEqual(before.cases,after.cases,'actual Game accepted receipts/authority must match');assert.equal(before.nextRandom,after.nextRandom,'exact global RNG')
 assert.equal(before.glError,0);assert.equal(after.glError,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 assert.equal(after.cases.length,16);assert.ok(after.frames.every(f=>f.stats&&f.legacyWorld===0&&f.legacyOverlay===0&&f.gl===0),'exclusive native factory, no legacy normal draws')
 for(const c of after.cases){const rows=after.frames.filter(f=>f.kind===c.kind&&f.heavy===c.heavy);assert.ok(rows.some(f=>f.segments>0),c.kind+' empty native VFX');assert.ok(rows.every(f=>f.dropped===0),c.kind+' dropped visual budget');assert.equal(c.after.spells,c.before.spells+1)}
 const summary={initialTime:0,cases:16,frames:after.frames.length,exactAuthority:true,exactRandom:true,zeroLegacy:true,errors,network,fixture:after.fixture,
  beforePeak:Math.max(...before.frames.map(f=>f.segments)),afterPeak:Math.max(...after.frames.map(f=>f.segments)),beforeGeometries:Math.max(...before.frames.map(f=>f.geometries)),afterGeometries:Math.max(...after.frames.map(f=>f.geometries)),beforeTextures:Math.max(...before.frames.map(f=>f.textures)),afterTextures:Math.max(...after.frames.map(f=>f.textures)),beforeHeap:Math.max(...before.frames.map(f=>f.heap??0)),afterHeap:Math.max(...after.frames.map(f=>f.heap??0))}
 await writeFile(join(out,'proof.json'),JSON.stringify(summary,null,2));console.log('Actual VFX convergence native proof PASS',JSON.stringify(summary))
}finally{await browser.close()}
