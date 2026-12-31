// Deterministic native scene A/B, same app loop/physics/input. The test
// controls requestAnimationFrame only after level preparation; every capture
// is a real WebGL frame and all combat comes from normal mouse input.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
const output=resolve(process.env.BRASA_VFX_OUT??'dist/brasa-continuity-proof')
await mkdir(output,{recursive:true})
const quick=process.argv.includes('--quick')
const fps=20,frames=quick?18:70,width=900,height=520
const capture=!process.argv.includes('--no-capture')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function run(mode){
 const dir=join(output,mode);await mkdir(dir,{recursive:true})
 const page=await browser.newPage({viewport:{width,height},offline:true,deviceScaleFactor:1})
 page.setDefaultTimeout(120000)
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await installNativeSilentSink(page)
 await page.addInitScript(({fps})=>{
  const native=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window)
  let randomState=234890;window.__brasaSeed=seed=>{randomState=seed>>>0};Math.random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296}
  let seq=0,clock=performance.now(),lastReal=-1,locked=false
  const pending=new Map(),nativeIds=new Map()
  window.requestAnimationFrame=cb=>{
   const id=++seq
   if(locked){pending.set(id,cb);return id}
   nativeIds.set(id,native(real=>{
    nativeIds.delete(id)
    if(locked){pending.set(id,cb);return}
    if(lastReal!==real){lastReal=real;clock+=1000/60}
    cb(clock)
    if(window.__brasaArm&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){locked=true;window.__brasaLocked=true}
   }))
   return id
  }
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.__brasaStep=()=>{
   if(!locked||!pending.size)throw Error('Fixed capture not ready')
   const q=[...pending.values()];pending.clear();clock+=1000/fps
   for(const cb of q)cb(clock)
   return q.length
  }
  window.__brasaPending=()=>pending.size
 },{fps})
 const body=process.argv.includes('--articulated')
 const url=pathToFileURL(resolve(body||mode==='catalog'?'dist/test-index.html':'dist/stock-charge.html')).href+
   (body&&mode==='catalog'?'?articulated=1':'')
 await page.goto(url);await page.waitForFunction(()=>window.lab)
 await page.evaluate(()=>{lab.settings.quality=1;lab.settings.postprocessing=true;lab.settings.third=false;lab.settings.music=0;lab.settings.vol=0;lab.settings.motion=true})
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.mouse.move(width/2,height/2)
 await page.evaluate(data=>{window.__brasaArm=true;void lab.begin(data)},{...fresh('Brasa VFX',true),chapter:0,seeds:{0:234890}})
 await page.waitForFunction(()=>window.__brasaLocked&&window.__brasaPending()>0,null,{polling:100})
 // A real existing encounter, no spawned fake target or modified HP/stat.
 // Position fixture is fixed by native field/actor, then ordinary game ticks.
 const fixture=await page.evaluate(()=>{
  window.__brasaSeed(234890);const g=lab.game,p=g.p,m=g.mobs.find(m=>!m.boss&&m.hp>0)
  if(!m)throw Error('No native Selva encounter')
  const candidate=[16,14,12,10,8].flatMap(distance=>[{x:m.x+distance,z:m.z},{x:m.x-distance,z:m.z},{x:m.x,z:m.z+distance}]).find(q=>{
   const h=g.field.height(q.x,q.z)
   return Math.abs(q.x)<49&&Math.abs(q.z)<49&&g.field.depth(q.x,q.z)<.08&&Number.isFinite(h)&&g.canSee({...p,...q},m)
  })
  if(!candidate)throw Error('No native dry sightline fixture')
  Object.assign(p,candidate,{y:0,yaw:Math.atan2(m.x-candidate.x,-(m.z-candidate.z)),pitch:-.04,vx:0,vz:0})
  g.climate.set('clear');lab.view.display.adapt=()=>1;lab.view.display.scale=1;lab.view.display.resize(1)
  return {seed:g.seed,chapter:g.i,position:candidate,target:{id:m.id,kind:m.kind,x:m.x,z:m.z,hp:m.hp},rank:g.book.rank('fire')}
 })
 await page.keyboard.press('2')
 // Settle same existing camera/pose with 16 presentation frames.
 for(let i=0;i<16;i++)await page.evaluate(()=>window.__brasaStep())
 const snapshot=()=>page.evaluate(()=>{
  const g=lab.game,p=g.p,v=lab.view,formation=v.magic.inspectBrasaCharge?.()??null,heldOrb=v.magic.inspectBrasaReady?.()??null
  if(formation){
   const screen=a=>v.cam.position.clone().fromArray(a).project(v.cam).toArray(),[a,b,c]=[formation.palms.l,formation.palms.r,formation.launch].map(screen)
   const dx=b[0]-a[0],dy=b[1]-a[1],u=Math.max(0,Math.min(1,((c[0]-a[0])*dx+(c[1]-a[1])*dy)/Math.max(1e-12,dx*dx+dy*dy)))
   formation.palmScreenError=Math.hypot(c[0]-a[0]-u*dx,c[1]-a[1]-u*dy)
   // New normal design intentionally floats above the dominant palm instead of the line segment.
   if(heldOrb)formation.sharedOrbError=Math.hypot(...formation.launch.map((x,i)=>x-heldOrb.center[i]))
  }
  return {time:g.time,position:[p.x,p.y,p.z,p.yaw,p.pitch],camera:[v.cam.position.x,v.cam.position.y,v.cam.position.z,v.cam.quaternion.x,v.cam.quaternion.y,v.cam.quaternion.z,v.cam.quaternion.w],hp:p.hp,mana:p.mana,spells:g.data.spells,rank:g.book.rank('fire'),equipped:p.equipped,charge:p.charge,heavy:p.heavy,cast:p.cast,wait:p.wait,shots:g.shots.filter(b=>b.from===p&&b.kind==='fire').map(b=>[b.x,b.y,b.z,b.life,b.damage,b.heavy,b.vx,b.vy,b.vz]),mobs:g.mobs.map(m=>[m.id,m.hp,m.x,m.z]),gl:v.gl.getContext().getError(),third:lab.settings.third,first:!!v.cast.hero.run.viewmodel?.active,pilot:v.magic.brasaFlightStats??null,formation,heldOrb,orbHandles:g.shots.filter(b=>b.from===p&&b.kind==='fire').map(b=>v.magic.inspectBrasaOrb?.(b)??null),legacyOverlay:v.magic.legacyOverlaySegments??null,handles:g.shots.filter(b=>b.from===p&&b.kind==='fire').map(b=>v.magic.inspectBrasaFlight?.(b)??null)}
 })
 const initial=await snapshot();assert.equal(initial.equipped,'fire');assert.equal(fixture.seed,234890)
 const samples=[];let switchedOnFlight=false
 for(let i=0;i<frames;i++){
  if(i===6)await page.mouse.click(width/2,height/2)
  if(i===34)await page.keyboard.press('v')
  if(!switchedOnFlight&&samples.at(-1)?.shots.some(b=>b[5])){await page.keyboard.press('v');switchedOnFlight=true}
  if(i===25)await page.mouse.down({button:'right'})
  if(i===44)await page.mouse.up({button:'right'})
  await page.evaluate(()=>window.__brasaStep())
  const sample=await snapshot()
  samples.push(sample)
  if(capture&&((i>=25&&i<=50)))await page.screenshot({path:join(dir,String(i).padStart(3,'0')+'.jpg'),type:'jpeg',quality:90})
 }
 await writeFile(join(output,mode+'-samples.json'),JSON.stringify({fixture,samples},null,2))
 assert.ok(samples.every(x=>x.gl===0),'native GL error')
 assert.ok(samples.some(x=>x.shots.some(b=>!b[5])),'actual normal cast absent')
 if(!quick){
  assert.ok(samples.some(x=>x.charge>.45),'actual accepted charge absent')
  assert.ok(samples.some(x=>x.shots.some(b=>b[5])),'actual charged cast absent')
 }
 assert.equal(samples.at(-1).spells-initial.spells,quick?1:2,'exact accepted casts')
 if(mode==='catalog'){
  assert.ok(samples.some(x=>x.pilot?.segments>0),'actual graph flight not displayed')
  assert.ok(samples.some(x=>x.pilot?.emitted>0),'actual graph trail/embers not emitted')
  assert.ok(samples.every(x=>x.pilot?.rejected===0&&x.pilot?.droppedEffects===0&&x.pilot?.lostAnchors===0))
  const live=samples.flatMap(x=>x.handles.filter(Boolean).map(h=>({id:h.id,first:x.first})))
  assert.ok(live.some(a=>live.some(b=>a.id===b.id&&a.first!==b.first)),'same accepted flight must survive real V camera switch')
  const formation=samples.flatMap(x=>x.formation?[{...x.formation,first:x.first}]:[])
  assert.ok(formation.length>=10,'actual hold samples');assert.ok(formation.some(f=>f.first)&&formation.some(f=>!f.first),'actual two camera hold')
  const id=formation[0].id;assert.ok(formation.every(f=>f.id===id&&f.flight===0),'one formation identity');const shared=formation.filter(f=>f.sharedOrbError!==undefined);if(shared.length){assert.equal(shared.length,formation.length);assert.ok(shared.every(f=>f.sharedOrbError<=1e-5),'native heavy graph shares exactly the floating orb');const hs=samples.filter(s=>s.formation&&s.heldOrb).map(s=>s.heldOrb.serial);assert.ok(hs.every(x=>x===hs[0]),'same sustained sphere while charging');assert.ok(samples.some(s=>s.orbHandles.some(h=>h?.serial===hs[0])),'the same visible sphere launches')}else assert.ok(formation.every(f=>f.palmScreenError<=1e-5),'legacy focus remains between projected posed palms');assert.ok(samples.filter(s=>s.formation).every(s=>s.legacyOverlay===0),'no duplicate old overlay')
  const released=samples.flatMap(x=>x.handles.filter(h=>h?.heavy).map(h=>({...h,first:x.first})))
  assert.ok(released.length>=3&&released.every(h=>h.id===id),'same heavy flight identity');assert.ok(released[0].time>=formation.at(-1).time,'monotonic graph age')
  assert.ok(released.some(h=>h.flight===1),'completed morph');assert.equal(samples.at(-1).pilot.handoffs,1)
  assert.equal(samples.at(-1).pilot.active,0)
  assert.equal(samples.at(-1).pilot.accepted,quick?1:2)
 }
 const saved=await page.evaluate(()=>{const g=lab.game;g.save();return JSON.stringify(g.data)})
 const proof={mode,fixture,initial,samples,saved,errors:[...errors],network:[...network]};await writeFile(join(output,mode+'.json'),JSON.stringify(proof,null,2))
 await page.close();console.log(mode,'native frames',frames,'spell casts',samples.at(-1).spells-initial.spells,JSON.stringify(fixture))
 return proof
}
try{
 const stock=await run('stock'),catalog=await run('catalog')
 assert.deepEqual(stock.fixture,catalog.fixture)
 const facts=proof=>proof.samples.map(({pilot,handles,camera,formation,heldOrb,orbHandles,legacyOverlay,...s})=>s)
 // Exact authoritative facts; camera quaternion arithmetic can differ by an IEEE754 last bit.
 assert.deepEqual(facts(stock),facts(catalog),'VFX must not alter any gameplay fact')
 let maxCameraError=0
 for(let i=0;i<frames;i++){
  const a=stock.samples[i].camera,b=catalog.samples[i].camera
  assert.deepEqual(a.slice(0,3),b.slice(0,3),'exact camera position')
  for(let j=3;j<a.length;j++)maxCameraError=Math.max(maxCameraError,Math.abs(a[j]-b[j]))
 }
 assert.ok(maxCameraError<=1e-12,'camera rotation mismatch')
 assert.equal(stock.saved,catalog.saved,'native saved data must match')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(join(output,'proof.json'),JSON.stringify({fps,frames,fixture:stock.fixture,exactGameplayFrames:frames,errors,network,initialMana:stock.initial.mana,finalMana:stock.samples.at(-1).mana,finalSpells:stock.samples.at(-1).spells,normalDamage:stock.samples.find(s=>s.shots.some(b=>!b[5])).shots.find(b=>!b[5])[4],chargedDamage:quick?null:stock.samples.find(s=>s.shots.some(b=>b[5])).shots.find(b=>b[5])[4],quick,catalogPeak:Math.max(...catalog.samples.map(s=>s.pilot.peakParticles)),catalogEffects:Math.max(...catalog.samples.map(s=>s.pilot.effects)),catalogSegments:Math.max(...catalog.samples.map(s=>s.pilot.segments)),maxDroppedSegments:Math.max(...catalog.samples.map(s=>s.pilot.droppedSegments)),savedMatches:true,stockFlightExcludedInFocusedTest:!process.argv.includes('--articulated'),articulation:process.argv.includes('--articulated'),cameraSwitch:true,chargeIdentity:catalog.samples.find(s=>s.formation)?.formation.id,chargeHandoffs:catalog.samples.at(-1).pilot.handoffs,chargeFrames:catalog.samples.filter(s=>s.formation).length,maxPalmScreenError:Math.max(...catalog.samples.filter(s=>s.formation).map(s=>s.formation.palmScreenError)),maxCameraError},null,2))
 console.log('Actual native exact A/B proof PASS:',output)
}finally{await browser.close()}
