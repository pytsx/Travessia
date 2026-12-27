import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Real offline Game + View/Three camera proof, synthetic controlled combat
// targets, not a full campaign or hardware FPS benchmark. The test drives all
// simulation ticks including charge, release and recovery; camera never
// pauses the game or changes authoritative actor aim/position.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'dist/cast-camera-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')})
page.setDefaultTimeout(120000)
try{
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.cameraFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  // The real menu click grants browser audio user activation before booting
  // the controlled synthetic free-mode fixture, as in the native hit proof.
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{void lab.begin(data)},{...fresh('Câmera Dons',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const records=await page.evaluate(()=>{
    window.cameraFixtureFrozen=true
    const g=lab.game,v=lab.view,p=g.p,dt=1/60,proof=window.castProof={records:[]}
    // Controlled target fixture using canonical real map, real actor, and no
    // unrelated enemy/guide attacks. Casting still uses native aim/effect.
    g.friends=[];g.mobs=[];g.shots=[];g.warnings=[]
    const original={x:p.x,z:p.z,y:p.y,yaw:p.yaw,pitch:p.pitch}
    const actor=()=>[p.x,p.y,p.z,p.yaw,p.pitch,p.hp,p.mana,p.energy,p.cast,p.charge,g.time]
    function camera(dt){const before=actor();proof.nonCast.push(...g.playerImpacts.filter(e=>e.type!=='cast').map(e=>e.type));v.age+=dt;v.camera(dt,null);if(actor().some((x,i)=>x!==before[i]))throw Error('Camera mutated authoritative game')}
    function step(input={}){g.tick(dt,input);camera(dt)}
    proof.prepare=(id,motion=true)=>{
      // Reset only this explicitly synthetic practice fixture between trials.
      // Never modify release/paid-cast methods or presentation solver outputs.
      g.mobs=[];g.shots=[];g.warnings=[];g.links=[];g.book.cooldowns.clear();g.playerImpacts.length=0;proof.nonCast=[]
      p.mana=100;p.energy=100;p.wait=0;p.hurt=0;p.cast=0;p.guard=0;p.hp=p.max
      p.yaw=original.yaw;p.pitch=-.12;g.equip(id)
      // The actual bind effect replaces stun with its shorter duration. Keep
      // this controlled target's existing attack timers beyond the 3s trial
      // so a subsequent native hit cannot contaminate the isolated cast decay.
      const m=g.enemy(g.region.threats[0],p.x+.4,p.z-4,99);m.hp=m.max=500;m.stun=10;m.wait=10;m.nextPower=g.time+20;g.mobs.push(m)
      v.settings.motion=motion;v.settings.third=false;g.view.free=false;g.view.yaw=0;g.view.pitch=0
      v.follow.reset();v.playerImpact.reset();v.cameraGait.reset()
      for(let i=0;i<5;i++)step()
      proof.baseline=v.cam.position.toArray();proof.count=g.data.spells;proof.startTime=g.time;proof.startYaw=p.yaw;proof.startPitch=p.pitch
      proof.target=m;proof.id=id;proof.motion=motion;proof.event=null
    }
    proof.charge=()=>{
      for(let i=0;i<49;i++)step({secondary:true})
      if(g.data.spells!==proof.count||g.playerImpacts.length||Math.hypot(...['x','y','z'].map(k=>v.playerImpact.sample()[k]))!==0)throw Error('pre-release impulse')
      proof.baseline=v.cam.position.toArray()
    }
    proof.release=heavy=>{
      if(heavy){for(let i=0;i<2;i++)g.tick(dt,{secondary:true})}else g.action('primary')
      const q=g.playerImpacts.filter(e=>e.type==='cast')
      if(q.length!==1||g.data.spells!==proof.count+1)throw Error('not one actual accepted cast '+proof.id)
      proof.event=structuredClone(q[0]);proof.releaseTime=g.time
      for(let i=0;i<4;i++)step()
    }
    proof.recover=()=>{for(let i=0;i<120;i++)step()}
    proof.capture=(name)=>{
      const before=actor();v.draw(0,null)
      if(actor().some((x,i)=>x!==before[i]))throw Error('Render mutated authoritative game')
      const position=v.cam.position.toArray(),delta=position.map((x,i)=>x-proof.baseline[i]),impact=v.playerImpact.sample()
      const gl=v.gl.getContext()
      const record={name,id:proof.id,motion:proof.motion,position,delta,impact,event:proof.event??null,spells:g.data.spells-proof.count,
        time:g.time-proof.startTime,yaw:p.yaw,pitch:p.pitch,aimUnchanged:p.yaw===proof.startYaw&&p.pitch===proof.startPitch,
        hp:p.hp,mana:p.mana,charge:p.charge,chapter:g.i,glError:gl.getError(),contextLost:gl.isContextLost(),firstPerson:!v.outside,nonCast:[...proof.nonCast]}
      proof.records.push(record)
      return {record,png:document.querySelector('#world').toDataURL('image/png')}
    }
    return {chapter:g.i,seed:g.seed}
  })
  assert.deepEqual(records,{chapter:0,seed:234890})
  const results=[]
  const capture=async name=>{
    const {record,png}=await page.evaluate(name=>castProof.capture(name),name)
    assert.equal(record.glError,0);assert.equal(record.contextLost,false);assert(record.aimUnchanged&&record.firstPerson)
    assert.deepEqual(record.nonCast,[],'unrelated hit in isolated cast fixture '+name)
    assert.match(png,/^data:image\/png;base64,/)
    writeFileSync(join(out,name+'.png'),Buffer.from(png.split(',')[1],'base64'))
    return record
  }
  for(const id of ['fire','ice','pull']){
    const peaks=[]
    for(const heavy of [false,true]){
      const name=id+(heavy?'-charged':'-normal')
      await page.evaluate(id=>castProof.prepare(id),id)
      if(heavy)await page.evaluate(()=>castProof.charge())
      const before=await capture(name+'-before');assert.equal(before.spells,0)
      await page.evaluate(heavy=>castProof.release(heavy),heavy)
      const peak=await capture(name+'-peak');assert.equal(peak.spells,1)
      const {x,y,z}=peak.impact,n=Math.hypot(x,y,z)
      if(id==='fire')assert(n> (heavy?.60:.42)&&n<.75,'bounded, stronger longitudinal release')
      else assert(n>.10&&n<.58,'unchanged bounded non-projectile solver')
      if(id==='fire')assert(z>.13,'actual shot recoils back')
      if(id==='ice')assert(y<-.18,'actual frost drops camera')
      if(id==='pull')assert(z<-.10,'actual tether draws camera forward')
      assert(peak.time>before.time&&peak.hp===before.hp,'world advances, not a gameplay damage effect')
      peaks.push(n)
      await page.evaluate(()=>castProof.recover())
      const recovered=await capture(name+'-recovered');assert.equal(recovered.spells,1)
      assert(Math.hypot(recovered.impact.x,recovered.impact.y,recovered.impact.z)<1e-5,JSON.stringify(recovered))
      assert.equal(recovered.hp,before.hp,'no unrelated damage during measured recovery')
      console.log('Native release',name,JSON.stringify({delta:peak.delta,impulse:peak.event,settled:recovered.impact}))
      assert(recovered.time>peak.time+1.9,'real simulation recovered instead of freezing world')
      results.push({id,heavy,before,peak,recovered})
    }
    assert(peaks[1]>peaks[0],id+' charged stronger than normal')
  }
  await page.evaluate(()=>castProof.prepare('fire',false))
  await page.evaluate(()=>castProof.release(false))
  const reduced=await capture('fire-reduced-motion')
  assert.equal(reduced.spells,1);assert.equal(Math.hypot(reduced.impact.x,reduced.impact.y,reduced.impact.z),0)
  assert.deepEqual(errors,[])
  writeFileSync(join(out,'cast-camera.json'),JSON.stringify({seed:records.seed,results,reduced},null,2))
  console.log('Actual 1P cast camera:',JSON.stringify(results.map(({id,heavy,peak,recovered})=>({id,heavy,impulse:peak.event,delta:peak.delta,native:peak.impact,settled:recovered.impact,time:recovered.time}))))
}finally{await browser.close()}
