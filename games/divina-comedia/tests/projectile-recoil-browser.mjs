import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Test-build A/B of one accepted release in the real offline Game and
// renderer. The only flag that differs is the new projectile recoil profile.
// Capture every third simulation tick (20fps), never a second action clock.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/projectile-recoil-proof')
mkdirSync(out,{recursive:true})
const existing=process.argv.includes('--validate-existing')
const browser=existing?null:await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN??'/usr/bin/chromium',
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results={}
try{
  if(existing){
    for(const variant of ['old','new']){
      results[variant]={}
      for(const name of ['fire-tap','fire-heavy','ice-tap'])
        results[variant][name]=JSON.parse(readFileSync(join(out,variant,name,'case.json'),'utf8'))
    }
  }else for(const changed of [false,true]){
    const variant=changed?'new':'old'
    const page=await newNativeAudioPage(browser,{viewport:{width:640,height:400},offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')})
    page.setDefaultTimeout(120000)
    await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.cameraFixtureFrozen)fn(t)})})
    const url=pathToFileURL(resolve('dist/test-index.html')).href+'?projectileRecoil='+(changed?'1':'0')
    await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
    await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Câmera Projétil',true),seeds:{0:234890}})
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    await page.evaluate(()=>{
      window.cameraFixtureFrozen=true
      const g=lab.game,v=lab.view,p=g.p,dt=1/60,proof=window.recoilProof={}
      g.friends=[];g.mobs=[];g.shots=[];g.warnings=[]
      const original={x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch}
      // The native simulation clock is monotonic; compare relative times.
      const state=()=>({body:[p.x,p.y,p.z,p.yaw,p.pitch,p.hp,p.mana,p.energy,p.cast,p.charge],time:g.time-(proof.startTime??g.time),
        spells:g.data.spells,props:structuredClone(g.book.profile),cooldowns:[...g.book.cooldowns].map(([id,t])=>[id,t-g.time]),
        target:g.mobs.map(m=>[m.x,m.z,m.hp,m.stun,Number.isFinite(m.frozenUntil)?m.frozenUntil-g.time:null,m.pulling]),
        shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.damage,s.life,s.rank,s.heavy])})
      const collect=()=>{
        const pos=v.cam.position.toArray()
        const dx=pos[0]-proof.base[0],dz=pos[2]-proof.base[2]
        const back=-Math.sin(original.yaw)*dx+Math.cos(original.yaw)*dz
        const gl=v.gl.getContext()
        if(gl.getError()||gl.isContextLost())throw Error('GL problem')
        return {state:state(),pos,back,fov:v.cam.fov,impact:v.playerImpact.sample()}
      }
      function step(input={}){
        g.tick(dt,input)
        proof.events.push(...g.playerImpacts.filter(e=>e.type==='cast').map(e=>JSON.parse(JSON.stringify(e))))
        const before=JSON.stringify(state());v.age+=dt;v.camera(dt,null)
        v.cast.draw(v.age,v.cam,v.outside);v.effects(dt)
        if(JSON.stringify(state())!==before)throw Error('Camera mutated-authority')
        proof.series.push(collect())
      }
      proof.prepare=id=>{
        g.mobs=[];g.shots=[];g.warnings=[];g.links=[];g.book.cooldowns.clear();g.playerImpacts.length=0
        p.mana=100;p.energy=100;p.wait=0;p.hurt=0;p.cast=0;p.guard=0;p.hp=p.max
        Object.assign(p,{...original,pitch:-.12,vx:0,vz:0,vy:0,grounded:true});g.equip(id);g.loadout.reset();p.charge=0
        const m=g.enemy(g.region.threats[0],p.x+.4,p.z-4,99);m.hp=m.max=500;m.stun=10;m.wait=10;m.nextPower=g.time+20;g.mobs.push(m)
        v.settings.motion=true;v.settings.third=false;g.view.free=false;g.view.yaw=0;g.view.pitch=0
        v.follow.reset();v.playerImpact.reset();v.cameraGait.reset()
        proof.events=[];proof.series=[];proof.startTime=g.time;proof.base=v.cam.position.toArray()
        for(let i=0;i<35;i++)step()
        proof.base=v.cam.position.toArray();proof.events=[];proof.series=[]
        proof.spellCount=g.data.spells
      }
      proof.step=step
      proof.tap=()=>{
        g.action('primary')
        // The queued event exists only at the accepted action, before render.
        if(g.data.spells!==proof.spellCount+1)throw Error('tap denied')
        // A camera update consumes events without advancement of gameplay.
        proof.events.push(...g.playerImpacts.filter(e=>e.type==='cast').map(e=>JSON.parse(JSON.stringify(e))))
        v.camera(0,null);proof.series.push(collect())
      }
      proof.capture=()=>{
        const before=JSON.stringify(state());v.draw(0,null)
        if(JSON.stringify(state())!==before)throw Error('Render mutated authority')
        return document.querySelector('#world').toDataURL('image/jpeg',.86).split(',')[1]
      }
      proof.result=()=>({series:proof.series,events:proof.events,spellCount:proof.spellCount})
    })
    results[variant]={}
    for(const [id,heavy] of [['fire',false],['fire',true],['ice',false]]){
      const name=id+(heavy?'-heavy':'-tap'),dir=join(out,variant,name)
      mkdirSync(dir,{recursive:true})
      await page.evaluate(id=>recoilProof.prepare(id),id)
      let frame=0
      const shot=async()=>{
        const b=await page.evaluate(()=>recoilProof.capture())
        writeFileSync(join(dir,'frame_'+String(frame++).padStart(3,'0')+'.jpg'),Buffer.from(b,'base64'))
      }
      if(heavy){
        await page.evaluate(()=>{for(let i=0;i<42;i++)recoilProof.step({secondary:true})})
        await shot()
        for(let q=0;q<3;q++){await page.evaluate(()=>{for(let i=0;i<3;i++)recoilProof.step({secondary:true})});await shot()}
        // 51 real ticks trigger the native charged release (0.85s).
      }else{
        await shot();await page.evaluate(()=>{for(let i=0;i<3;i++)recoilProof.step()});await shot()
        await page.evaluate(()=>recoilProof.tap())
      }
      for(let q=0;q<14;q++){
        await page.evaluate(()=>{for(let i=0;i<3;i++)recoilProof.step()})
        if(id==='fire'||q===1||q===13)await shot()
      }
      await page.evaluate(()=>{for(let i=0;i<120;i++)recoilProof.step()})
      const result=await page.evaluate(()=>recoilProof.result())
      assert.equal(result.events.length,1,name+' accepted event exactly once')
      assert.equal(result.series.at(-1).state.spells,result.spellCount+1)
      const launch=result.series.findIndex(s=>s.state.spells>result.spellCount)
      assert(launch>=0)
      result.peak=Math.max(...result.series.slice(launch).map(s=>s.back))
      result.tail=result.series.at(-1).back
      result.pre=Math.max(0,...result.series.slice(0,launch).map(s=>Math.abs(s.back)))
      // There must be no release spring before the accepted action,
      // even if the view has other presentation layers during charge.
      // The A/B trajectories must match throughout the charge.
      assert(result.series.slice(0,launch).every(s=>Math.hypot(s.impact.x,s.impact.y,s.impact.z)<1e-7),
        'no release impulse before accepted action')
      result.launch=launch
      assert(Math.abs(result.tail)<1e-5,'return to original position')
      if(id==='fire')assert(result.series.slice(launch).every(s=>s.back>=-1e-5),'never overshoot past original position')
      results[variant][name]=result
      writeFileSync(join(dir,'case.json'),JSON.stringify(result))
      console.log(variant,name,JSON.stringify({peak:result.peak,tail:result.tail,pre:result.pre,event:result.events[0],frames:frame}))
    }
    assert.deepEqual(errors,[]);await page.close()
  }
  function nearTree(a,b,path){
    if(typeof a==='number'&&typeof b==='number'){
      // Distinct browser bootstraps can differ at sub-micrometre scale in
      // terrain-derived eye height. It also perturbs the projectile's initial
      // vertical velocity at <5 micrometres/s. Assert tightly only for these
      // physical coordinates; action/damage/cost/HP and actor are exact.
      const epsilon=/\.shots\.\d+\.[0-5]$/.test(path)?1e-5:
        /^(no new anticipation|unchanged non-projectile effect)/.test(path)?1e-6:
        /\.(time|cooldowns\.\d+\.1|target\.\d+\.[34])$/.test(path)?1e-9:0
      assert(epsilon?Math.abs(a-b)<epsilon:a===b,path+': '+a+' != '+b);return
    }
    if(a&&b&&typeof a==='object'&&typeof b==='object'){
      assert.deepEqual(Object.keys(a),Object.keys(b),path)
      for(const k of Object.keys(a))nearTree(a[k],b[k],path+'.'+k)
    }else assert.deepEqual(a,b,path)
  }
  for(const name of ['fire-tap','fire-heavy','ice-tap']){
    const a=results.old[name],b=results.new[name]
    nearTree(a.series.map(x=>x.state),b.series.map(x=>x.state),'same authority '+name)
    assert.deepEqual(a.series.map(x=>x.fov),b.series.map(x=>x.fov),'no fake FOV recoil '+name)
    nearTree(a.series.slice(0,a.launch).map(s=>s.pos),b.series.slice(0,b.launch).map(s=>s.pos),'no new anticipation '+name)
    if(name==='ice-tap')nearTree(a.series.map(x=>x.pos),b.series.map(x=>x.pos),'unchanged non-projectile effect')
    else assert(b.peak>a.peak*1.7&&b.peak>.10&&b.peak<.18,'visibly stronger bounded longitudinal recoil')
  }
  writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2))
  console.log('A/B authority, FOV, release, return and non-projectile control: PASS')
}finally{await browser?.close()}
