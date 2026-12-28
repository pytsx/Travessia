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
const out=resolve(process.env.SNAP_DIR??'dist/dizimo-terminal-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const report={}
try{
 for(const pilot of [true]){
  const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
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
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Dízimo · prova Brasa',true),chapter:1,seeds:{1:234891}})
  await page.waitForFunction(()=>lab.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})
  const intro=await page.evaluate(()=>{
   const g=lab.game,v=lab.view,a=g.mobs.find(m=>m.kind==='guarda'&&m.id===0)
   if(!a)throw Error('Original guard absent')
   // Observer staging only; the authored guard stays exactly where spawned.
   const p=g.p;Object.assign(p,{x:a.x+3.5,z:a.z-4,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
   p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
   g.equip('fire');lab.settings.third=false;g.view.free=false;g.view.yaw=g.view.pitch=0;v.follow.reset()
   const actors=g.mobs.map(m=>[m.id,m.kind])
   const receipts=[]
   const prior=g.onCombatEffect
   g.onCombatEffect=e=>{prior?.(e);if(e.target===a)receipts.push({type:e.type,command:e.command,time:g.time,hp:a.hp,push:a.push&&{...a.push}})}
   const kcc=new Map(),adoption=new Map(),step=g.character.step.bind(g.character),probe=g.character.probeAdoption.bind(g.character)
   g.character.step=(body,dt,input)=>{if(body.kind==='guarda'&&body.id===a.id){const t=Math.round(g.time*60);kcc.set(t,(kcc.get(t)||0)+1)}return step(body,dt,input)}
   g.character.probeAdoption=(body,dt,input)=>{const selected=body.kind==='guarda'&&body.id===a.id,t=Math.round(g.time*60),before=selected?JSON.stringify(body):null,result=probe(body,dt,input);if(selected){const old=adoption.get(t)??{attempts:0,accepted:0,unchanged:true};adoption.set(t,{attempts:old.attempts+1,accepted:old.accepted+Number(!!result),unchanged:old.unchanged&&before===JSON.stringify(body)})}return result}
   window.dizimoProof={a,actors,receipts,kcc,adoption,samples:[],initialHp:a.hp,paid:[],deathAt:null,activeAtDeath:false}
   return {id:a.id,position:[a.x,a.z],hp:a.hp,pilot:!!g.dizimoPilot,physicalBrasa:g.physicalBrasa,actors,rank:g.book.rank('fire')}
  })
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
  const launch=await page.evaluate(()=>{
   const g=lab.game,s=window.dizimoProof,a=s.a,p=g.p
   for(let i=0;i<4;i++)g.tick(1/60,{})
   p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
   const before=p.mana,base=g.book.current('fire'),count=g.shots.length
   if(!g.canSee(p,a))throw Error('Fixture observer has no actual line of sight')
   g.action('primary')
   const result={cost:before-p.mana,expectedCost:base.cost,expectedDamage:base.damage,expectedCooldown:base.cooldown,
      cooldown:g.book.remaining('fire',g.time),projectiles:g.shots.length-count}
   s.launch=result;s.paid.push(result)
   return result
  })
  assert.equal(launch.projectiles,1);assert.equal(launch.cost,launch.expectedCost)
  assert.ok(Math.abs(launch.cooldown-launch.expectedCooldown)<1e-6)
  const label=pilot?'physical':'ordinary-kcc',dir=join(out,label);mkdirSync(dir,{recursive:true})
  for(let i=0;i<(pilot?50:15);i++){
   const sample=await page.evaluate(i=>{
    const g=lab.game,v=lab.view,s=window.dizimoProof,a=s.a
    for(let j=0;j<20;j++){
      // Continue only once the actual existing spell windows allow another cast.
      // No direct health changes and no force/pose script.
      const p=g.p
      if(a.hp>0&&s.paid.length<3&&g.dizimoPilot?.receipt?.owner==='rapier'&&p.wait<=0&&g.book.remaining('fire',g.time)===0&&g.canSee(p,a)){
        const old=p.mana,count=g.shots.length,base=g.book.current('fire')
        p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
        g.action('primary')
        if(g.shots.length>count)s.paid.push({cost:old-p.mana,expectedCost:base.cost,expectedDamage:base.damage,cooldown:g.book.remaining('fire',g.time)})
      }
      const oldHp=a.hp,pre=g.dizimoPilot?.receipt
      g.tick(1/60,{})
      const receipt=g.dizimoPilot?.receipt
      if(oldHp>0&&a.hp<=0){s.deathAt=g.time;s.activeAtDeath=pre?.owner==='rapier'}
      s.samples.push({tick:i*20+j,actor:[a.x,a.z],hp:a.hp,playerHp:g.p.hp,moving:a.moving,depth:g.field.depth(a.x,a.z),kcc:s.kcc.get(Math.round(g.time*60))||0,adoption:s.adoption.get(Math.round(g.time*60))??{attempts:0,accepted:0,unchanged:true},push:a.push&&{...a.push},receipt:receipt&&{...receipt},fall:a.fall,release:g.dizimoPilot?.releaseReceipt,time:g.time})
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
    final:lab.game.dizimoPilot?.receipt,release:lab.game.dizimoPilot?.releaseReceipt,paid:window.dizimoProof.paid,deathAt:window.dizimoProof.deathAt,activeAtDeath:window.dizimoProof.activeAtDeath,deadIds:lab.game.level.dead,stats:{kills:lab.game.data.kills,assists:lab.game.data.assists,i:lab.game.i}}))
  report[label]={intro,setup,launch,proof,errors,requests}
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  assert.equal(proof.paid.length,3,'three real paid projectiles')
  for(const p of proof.paid)assert.equal(p.cost,p.expectedCost)
  assert.equal(proof.samples.at(-1).hp,0)
  assert.ok(proof.activeAtDeath,'lethal contact must occur while the real lease is active')
  assert.ok(proof.samples.every(s=>!s.receipt?.poseClock||Math.abs(s.receipt.poseClock.after-s.receipt.poseClock.before-1/60)<1e-10&&Object.values(s.receipt.poseClock.loads).every(n=>Number.isFinite(n)&&n>=0&&n<=1)),'fixed sample clock advances exactly one tick with valid support')
  assert.ok(proof.samples.every(s=>s.kcc+s.adoption.attempts<=1&&s.adoption.unchanged))
  assert.ok(proof.samples.every(s=>s.receipt?.owner!=='rapier'||s.kcc===0))
  assert.ok(proof.samples.every(s=>s.hp>0||s.adoption.accepted===0),'dead physical actor cannot rise/adopt')
  assert.ok(proof.samples.some(s=>s.hp===0&&s.fall>.1&&s.receipt?.owner==='rapier'&&s.receipt.joints===14))
  assert.ok(proof.release?.id===0&&proof.release.jointsBefore===14&&proof.release.jointsAfter===0)
  assert.equal(proof.stats.kills,1);assert.equal(proof.stats.assists,0)
  assert.ok(proof.deadIds.includes(0))
  await page.close()
 }
 console.log('PASS real lethal combat preserves one physical corpse through legacy lifetime and releases every joint')
}finally{await browser.close()}
