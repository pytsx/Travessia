// Future acceptance test for the generic recovery revision: the exact game
// compiled TEST entry, one authored Guarda Dízimo, actual paid Brasa path.
// No actor reposition, forced reaction, altered HP or artificial return.
import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { resolve,join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { launchNativeAudioBrowser,newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
import { fresh } from '../src/memoria.js'
const cases={wet:{seed:234891,dx:3.5,dz:4,dry:false,prep:4},drySame:{seed:234891,dx:3.5,dz:-4,dry:true,prep:4},drySeed:{seed:234898,dx:3.5,dz:4,dry:true,prep:4},lateDrySame:{seed:234891,dx:3.5,dz:-4,dry:true,prep:5},earlyWet:{seed:234891,dx:3.5,dz:-4,dry:false,prep:3}}
const scenario=cases[process.env.DIZIMO_CASE??'drySame']
if(!scenario)throw Error('Unknown scenario')
const out=resolve(process.env.SNAP_DIR??'dist/dizimo-body-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const report={}
try{
 for(const pilot of process.env.DIZIMO_PILOT_ONLY==='1'?[true]:[false,true]){
  const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  if(process.env.TRACE_LOADS)await (await import('../../../tools/body-campaign/watch.mjs')).watch(page)
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=cb=>raf(t=>{
    if(!window.dizimoFrozen){cb(t)
      if(window.lab?.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading')?.hidden)window.dizimoFrozen=true
    }
   })
  })
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+(pilot?'?dizimo-body=1':'?brasa-impact=1'))
  await page.waitForFunction(()=>window.lab,null,{polling:100})
  await page.evaluate(()=>{lab.settings.quality=1;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  if(process.env.DIZIMO_REACH)await page.evaluate(()=>{lab.settings.guardProtection=true})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Dízimo · prova Brasa',true),chapter:1,seeds:{1:scenario.seed}})
  await page.waitForFunction(()=>lab.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})
  const intro=await page.evaluate(({dx,dz})=>{
   const g=lab.game,v=lab.view,a=g.mobs.find(m=>m.kind==='guarda'&&m.id===0)
   if(!a)throw Error('Original guard absent')
   // Observer staging only; the authored guard stays exactly where spawned.
   const p=g.p;Object.assign(p,{x:a.x+dx,z:a.z+dz,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
   p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
   g.equip('fire');lab.settings.third=false;g.view.free=false;g.view.yaw=g.view.pitch=0;v.follow.reset()
   const actors=g.mobs.map(m=>[m.id,m.kind])
   const receipts=[]
   const prior=g.onCombatEffect
   g.onCombatEffect=e=>{prior?.(e);if(e.target===a)receipts.push({type:e.type,command:e.command,time:g.time,hp:a.hp,push:a.push&&{...a.push}})}
   const kcc=new Map(),adoption=new Map(),step=g.character.step.bind(g.character),probe=g.character.probeAdoption.bind(g.character)
   g.character.probeAdoption=(body,dt,input)=>{
     const selected=body.kind==='guarda'&&body.id===a.id,tick=Math.round(g.time*60)
     const before=selected?JSON.stringify(body):null,result=probe(body,dt,input)
     if(selected){
       const old=adoption.get(tick)??{attempts:0,accepted:0,unchanged:true}
       adoption.set(tick,{attempts:old.attempts+1,accepted:old.accepted+Number(!!result),unchanged:old.unchanged&&before===JSON.stringify(body)})
     }
     return result
   }
   g.character.step=(body,dt,input)=>{
     if(body.kind==='guarda'&&body.id===a.id){const tick=Math.round(g.time*60);kcc.set(tick,(kcc.get(tick)||0)+1)}
     return step(body,dt,input)
   }
   window.dizimoProof={a,actors,receipts,kcc,adoption,samples:[],initialHp:a.hp}
   return {id:a.id,position:[a.x,a.z],hp:a.hp,pilot:!!g.dizimoPilot,physicalBrasa:g.physicalBrasa,actors,rank:g.book.rank('fire')}
  },scenario)
  assert.equal(intro.id,0);assert.equal(intro.hp,90);assert.equal(intro.pilot,pilot);assert.equal(intro.physicalBrasa,!pilot)
  assert.ok(intro.actors.some(([id,kind])=>id===2&&kind==='guarda'))
  const setup=await page.evaluate(()=>{
   const g=lab.game,v=lab.view,s=window.dizimoProof,a=s.a
   for(let i=0;i<16;i++)g.tick(1/60,{})
   s.slot=v.cast.pool.get(a)
   s.other=g.mobs.find(m=>m.kind==='guarda'&&m.id===2)
   const otherReceipt=g.dizimoPilot?.receipt?.id
   // Keep the real guard but isolate guide/boss attacks for a causal shot.
   g.mobs=g.mobs.filter(m=>m===a);g.friends=[];g.shots=[];g.warnings=[]
   return {otherReceipt,slot:!!s.slot}
  })
  if(pilot)assert.equal(setup.otherReceipt,0)
  const launch=await page.evaluate(({prep})=>{
   const g=lab.game,s=window.dizimoProof,a=s.a,p=g.p
   for(let i=0;i<prep;i++)g.tick(1/60,{})
   p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
   const before=p.mana,base=g.book.current('fire'),count=g.shots.length
   if(!g.canSee(p,a))throw Error('Fixture observer has no actual line of sight')
   g.action('primary')
   const result={cost:before-p.mana,expectedCost:base.cost,expectedDamage:base.damage,expectedCooldown:base.cooldown,
      cooldown:g.book.remaining('fire',g.time),projectiles:g.shots.length-count}
   s.launch=result
   return result
  },scenario)
  assert.equal(launch.projectiles,1);assert.equal(launch.cost,launch.expectedCost)
  assert.ok(Math.abs(launch.cooldown-launch.expectedCooldown)<1e-6)
  const label=pilot?'physical':'ordinary-kcc',dir=join(out,label);mkdirSync(dir,{recursive:true})
  for(let i=0;i<(pilot?50:15);i++){
   const sample=await page.evaluate(i=>{
    const g=lab.game,v=lab.view,s=window.dizimoProof,a=s.a
    for(let j=0;j<20;j++){
      g.tick(1/60,{})
      const receipt=g.dizimoPilot?.receipt
      s.samples.push({tick:i*20+j,actor:[a.x,a.z],hp:a.hp,playerHp:g.p.hp,moving:a.moving,push:a.push&&{...a.push},receipt:receipt&&{...receipt},yaw:a.yaw,depth:g.field.depth(a.x,a.z),kcc:s.kcc.get(Math.round(g.time*60))||0,adoption:s.adoption.get(Math.round(g.time*60))??{attempts:0,accepted:0,unchanged:true}})
    }
    const capture=[0,1,2,4,6,9,12,18,25,35,49].includes(i)
    if(capture){
      g.p.yaw=Math.atan2(a.x-g.p.x,g.p.z-a.z);v.draw(1/60,null)
    }
    const gl=v.display.gl.getContext(),slot=v.cast.pool.get(a)
    return {i,hp:a.hp,receipt:g.dizimoPilot?.receipt,slot:!!slot,sameSlot:!s.slot||s.slot===slot,gl:gl.getError(),lost:gl.isContextLost(),png:capture?document.querySelector('#world').toDataURL('image/png'):null}
   },i)
   assert.equal(sample.gl,0);assert.equal(sample.lost,false);assert.equal(sample.sameSlot,true)
   if(sample.png){
     const bytes=Buffer.from(sample.png.split(',')[1],'base64');assert.ok(bytes.length>10000)
     writeFileSync(join(dir,String(i).padStart(3,'0')+'.png'),bytes)
   }
  }
  const proof=await page.evaluate(()=>({samples:window.dizimoProof.samples,combat:window.dizimoProof.receipts,
    final:lab.game.dizimoPilot?.receipt,stats:{kills:lab.game.data.kills,assists:lab.game.data.assists,i:lab.game.i}}))
  report[label]={scenario,intro,setup,launch,proof,errors,requests}
  if(out&&process.env.TRACE_LOADS)await (await import('../../../tools/body-campaign/watch.mjs')).saveLoads(page,out)
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  assert.equal(proof.samples.at(-1).hp,intro.hp-launch.expectedDamage)
  assert.ok(proof.samples.some(s=>s.push?.impact||s.receipt?.impacts===1))
  assert.ok(proof.samples.every(s=>s.kcc<=1),'no duplicate selected actor KCC sweep')
  assert.ok(proof.samples.every(s=>!s.receipt?.poseClock||Math.abs(s.receipt.poseClock.after-s.receipt.poseClock.before-1/60)<1e-10&&Object.values(s.receipt.poseClock.loads).every(n=>Number.isFinite(n)&&n>=0&&n<=1)),'fixed sample clock advances exactly one tick with valid support')
  assert.ok(proof.samples.every(s=>s.kcc+s.adoption.attempts<=1),'no duplicate ordinary/adoption native sweep')
  assert.ok(proof.samples.every(s=>s.adoption.unchanged),'read-only adoption preserves actual body')
  for(const [i,s] of proof.samples.entries())if(s.adoption.attempts){
    const previous=proof.samples[i-1]?.receipt
    if(s.adoption.accepted){assert.equal(s.receipt.owner,'kcc');assert.equal(s.receipt.joints,0);assert.equal(s.receipt.returns,(previous?.returns??0)+1)}
    else {assert.equal(s.receipt.owner,'rapier');assert.equal(s.receipt.returns,previous?.returns??0);assert.equal(s.kcc,0)}
  }
  if(pilot){
    assert.ok(proof.samples.some(s=>s.receipt?.owner==='rapier'&&s.receipt.joints===14&&s.kcc===0))
    assert.ok(proof.samples.every(s=>s.receipt?.owner!=='rapier'||s.kcc===0),'Rapier owner excludes the KCC sweep')
    if(scenario.dry)assert.ok(Math.max(...proof.samples.filter(s=>s.receipt?.owner==="rapier").map(s=>s.depth))<.08,'dry physical trajectory must stay dry')
    const returned=proof.samples.findIndex(s=>s.receipt?.returns===1&&s.receipt.owner==='kcc'&&s.receipt.joints===0)
    assert.ok(returned>=0,'return to native KCC')
    assert.ok(proof.samples.slice(returned+1).some(s=>s.receipt?.owner==='kcc'&&s.moving>.1),'native locomotion resumes after handoff')
    assert.ok(proof.samples.some(s=>s.push?.impact&&Math.abs(s.push.x)>.1&&Math.abs(s.push.z)>.1),'actual oblique impact vector')
    const ms=proof.samples.filter(s=>s.receipt?.stepMs!==undefined).map(s=>s.receipt.stepMs).sort((a,b)=>a-b)
    console.log('pilot receipt',JSON.stringify({returned,hosts:proof.final.hosts,p95:ms[Math.floor(ms.length*.95)],max:ms.at(-1),creationMs:proof.final.creationMs}))
    assert.equal(proof.final.impacts,1)
  }
  assert.deepEqual(proof.stats,{kills:0,assists:0,i:1})
  await page.close()
 }
 if(report['ordinary-kcc'])assert.equal(report.physical.proof.samples.at(-1).hp,report['ordinary-kcc'].proof.samples.at(-1).hp)
 console.log('PASS actual paid Brasa and exclusive Guarda Dízimo recover and handoff')
}finally{await browser.close()}
