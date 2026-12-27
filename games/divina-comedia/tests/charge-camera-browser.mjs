import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Native gameplay A/B, unchanged default game gestures/effects in both variants.
// Frames sampled at 30fps from fixed 60Hz Game.tick, no interpolation.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'dist/charge-camera-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const all={}
try{
 for(const variant of ['baseline','pilot']){
  const page=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')});page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.chargeFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+(variant==='baseline'?'?cameraCharge=0':''),{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{void lab.begin(data)},{...fresh('Carga da Brasa',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  await page.evaluate(()=>{
    window.chargeFrozen=true
    const g=lab.game,v=lab.view,p=g.p,dt=1/60,original={x:p.x,z:p.z,y:p.y,yaw:p.yaw}
    g.friends=[];g.mobs=[];g.shots=[];g.warnings=[]
    const fixture=window.chargeProof={step}
    function authority(){return [p.x,p.y,p.z,p.yaw,p.pitch,p.hp,p.mana,p.energy,p.cast,p.charge,g.time]}
    function step(input={}){
      g.tick(dt,input);const before=authority();v.age+=dt;v.camera(dt,null)
      v.cast.draw(v.age,v.cam,v.outside);v.effects(dt)
      if(authority().some((value,i)=>value!==before[i]))throw Error('camera/presentation mutated game')
    }
    fixture.setup=(id='fire',motion=true)=>{
      g.mobs=[];g.shots=[];g.warnings=[];g.links=[];g.book.cooldowns.clear();g.playerImpacts.length=0
      Object.assign(p,{...original,pitch:-.08,vx:0,vz:0,vy:0,grounded:true,mana:100,energy:100,wait:0,hurt:0,cast:0,guard:0,hp:p.max})
      g.equip(id);g.loadout.reset();p.charge=0
      const m=g.enemy(g.region.threats[0],p.x+.4,p.z-4,99);m.hp=m.max=500;m.stun=10;m.wait=10;m.nextPower=g.time+20;g.mobs.push(m)
      v.settings.third=false;v.settings.motion=motion;g.view.free=false;g.view.yaw=0;g.view.pitch=0
      v.follow.reset();v.playerImpact.reset();v.chargeTension.reset();v.cameraGait.reset()
      for(let i=0;i<35;i++)step()
      Object.assign(fixture,{id,count:g.data.spells,target:m,start:g.time,mana:p.mana,hp:p.hp,
        yaw:p.yaw,pitch:p.pitch,body:[p.x,p.y,p.z]})
    }
    fixture.advance=(n,input={})=>{for(let i=0;i<n;i++)step(input)}
    fixture.normal=()=>{g.action('primary');step()}
    fixture.record=(render=false)=>{
      if(render)v.draw(0,null)
      const gl=v.gl.getContext(),tension=v.chargeTension.sample(),impact=v.playerImpact.sample()
      if(p.yaw!==fixture.yaw||p.pitch!==fixture.pitch||fixture.body.some((x,i)=>x!==[p.x,p.y,p.z][i]))throw Error('Input/body changed')
      return {charge:p.charge,cast:p.cast,spells:g.data.spells-fixture.count,mana:p.mana,hp:p.hp,targetHp:fixture.target.hp,
        shots:g.shots.length,links:g.links.length,elapsed:g.time-fixture.start,camera:v.cam.position.toArray(),rotation:v.cam.quaternion.toArray(),
        tension,impact,gl:gl.getError(),lost:gl.isContextLost()}
    }
  })
  const variantResults={}
  for(const id of ['fire','ice']){
  await page.evaluate(id=>chargeProof.setup(id),id)
  const samples=[]
  // 16 initial idle frames then 51 fixed charge ticks and follow-through.
  // Render every two simulation ticks (30 fps), using the actual canvas.
  for(let i=0;i<=72;i+=2){
   if(i)await page.evaluate(n=>{
    for(let j=n-1;j<=n;j++)chargeProof.step(j<=51?{secondary:true}:{})
   },i)
   const {record,jpg}=await page.evaluate(()=>({record:chargeProof.record(true),jpg:document.querySelector('#world').toDataURL('image/jpeg',.91)}))
   assert.equal(record.gl,0);assert.equal(record.lost,false)
   if(record.charge>0){assert.equal(record.spells,0);assert.equal(Math.hypot(record.impact.x,record.impact.y,record.impact.z),0)}
   if(record.spells>0)assert.equal(record.tension.strength,0)
   samples.push(record);writeFileSync(join(out,variant+'-'+id+'-'+String(i/2).padStart(3,'0')+'.jpg'),Buffer.from(jpg.split(',')[1],'base64'))
  }
  const end=await page.evaluate(()=>{chargeProof.advance(30);return chargeProof.record()})
  assert.equal(end.spells,1);assert.equal(end.targetHp,id==='fire'?440.6:443.9)
  variantResults[id]={samples,end}
  }
  // Native early release/cancel, reduced motion, normal tap and equipped
  // non-Brasa ensure an envelope never leaks into another action.
  const extra=await page.evaluate(()=>{
   chargeProof.setup('fire');chargeProof.advance(24,{secondary:true});const partial=chargeProof.record()
   chargeProof.advance(1,{});const canceled=chargeProof.record()
   chargeProof.advance(20,{});const settled=chargeProof.record()
   chargeProof.setup('fire',false);chargeProof.advance(30,{secondary:true});const reduced=chargeProof.record()
   chargeProof.setup('fire');chargeProof.normal();const normal=chargeProof.record()
   chargeProof.setup('ice');chargeProof.advance(30,{secondary:true});const other=chargeProof.record()
   return {partial,canceled,settled,reduced,normal,other}
  })
  assert.equal(extra.canceled.spells,0);assert.equal(extra.settled.tension.strength,0)
  assert.equal(extra.reduced.tension.strength,0);assert.ok(variant==='pilot'?extra.other.tension.strength>.1:extra.other.tension.strength===0)
  assert.equal(extra.normal.spells,1);assert.equal(extra.normal.tension.strength,0)
  if(variant==='pilot'){assert(extra.partial.tension.strength>.1);assert(extra.canceled.tension.strength<extra.partial.tension.strength)}
  assert.deepEqual(errors,[]);all[variant]={...variantResults,extra};await page.close()
 }
 const stats={}
 for(const id of ['fire','ice']){
  const old=all.baseline[id].samples,now=all.pilot[id].samples
  const delta=now.map((r,i)=>Math.hypot(...r.camera.map((x,j)=>x-old[i].camera[j])))
  for(let i=0;i<now.length;i++){
   for(const k of ['charge','cast','spells','mana','hp','targetHp','shots','links'])assert.equal(now[i][k],old[i][k],id+' '+k+' '+i)
   if(now[i].spells>0)assert.equal(delta[i]<1e-6,true,'release must preserve original recoil')
  }
  const chargeFrames=now.map((r,i)=>({p:r.charge,strength:r.tension.strength,delta:delta[i]})).filter(r=>r.p>0)
  const early=Math.max(...chargeFrames.filter(r=>r.p<.33).map(r=>r.delta)),late=Math.max(...chargeFrames.filter(r=>r.p>.75).map(r=>r.delta))
  assert.ok(late>early*2&&late<=.0371,id)
  assert.equal(all.baseline[id].end.targetHp,all.pilot[id].end.targetHp)
  stats[id]={frames:now.length,earlyCm:early*100,lateCm:late*100,damage:500-all.pilot[id].end.targetHp,delta}
 }
 writeFileSync(join(out,'results.json'),JSON.stringify({all,stats},null,2))
 console.log('Native generic charge A/B',JSON.stringify(Object.fromEntries(Object.entries(stats).map(([id,{delta,...r}])=>[id,r]))))
}finally{await browser.close()}
