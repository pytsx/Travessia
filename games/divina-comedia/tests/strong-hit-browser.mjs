import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Exact former test HTML supplied independently; compare actual game and
// renderer under one accepted 24 HP hit, not a synthetic camera animation.
// Fixed 60 Hz simulation, frames at 15 Hz. This is not a hardware FPS test.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'strong-hit-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
  for(const [label,html] of [['old',process.env.BASELINE_HTML],['new','dist/test-index.html']]){
    if(!html)continue
    const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000)
    await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.strongHitFrozen)fn(t)})})
    await page.goto(pathToFileURL(resolve(html)).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.lab)
    await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Impacto',true),seeds:{0:234890}})
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    await page.evaluate(()=>{
      window.strongHitFrozen=true
      const g=lab.game,v=lab.view,p=g.p,dt=1/60,enemy=g.alive[0]
      g.friends=[];g.mobs=[];g.shots=[];g.warnings=[];g.equip('fire')
      let spot
      for(let x=-6;x<=6&&!spot;x+=.5)for(let z=24;z<38&&!spot;z+=.5){
        if(g.obstacles.some(o=>Math.abs(x-o.x)<(o.r||0)+1&&o.z<z+3&&o.z>z-14))continue
        if(Math.abs(g.field.height(x,z)-g.field.height(x,z-6))>1.6)continue
        spot={x,z}
      }
      if(!spot)throw Error('no clear native camera point')
      const initial={...spot,y:0,yaw:0,pitch:0,vx:0,vz:0,vy:0,grounded:true,travel:0,moving:0,cycle:0,support:0}
      const actor=()=>[p.x,p.y,p.z,p.yaw,p.pitch,p.hp,p.moving,p.vx,p.vz]
      const proof=window.strongHitProof={}
      proof.step=(n,draw=true)=>{for(let i=0;i<n;i++){
        g.tick(dt,{})
        const before=actor()
        if(draw&&i===n-1)v.draw(dt,null)
        else{v.age+=dt;v.camera(dt,null)}
        if(actor().some((x,j)=>x!==before[j]))throw Error('camera/renderer mutated authoritative actor')
      }}
      proof.reset=third=>{
        Object.assign(p,initial,{hp:p.max,hurt:0,dash:0})
        g.shots=[];g.warnings=[];g.playerImpacts.length=0;g.hitFocus?.reset()
        v.settings.third=third;v.settings.motion=true;g.view.free=false;g.view.yaw=0;g.view.pitch=0
        v.follow.reset();v.playerImpact.reset();v.cameraGait.reset()
        proof.step(120)
        proof.origin=v.cam.position.toArray();proof.orientation=v.cam.quaternion.clone();proof.time=g.time
      }
      proof.hit=(x,z)=>{
        enemy.x=p.x+x;enemy.z=p.z+z;const before=p.hp
        g.hurt(enemy,24)
        if(before-p.hp!==24)throw Error('native hit was not accepted exactly once')
      }
      proof.frame=()=>{
        const impact=v.playerImpact.sample(),effective=g.effectiveAim?.()??{yaw:p.yaw,pitch:p.pitch}
        const position=v.cam.position.toArray(),base=proof.origin
        const yaw=effective.yaw-p.yaw,pitch=effective.pitch-p.pitch
        const r={time:g.time-proof.time,hp:p.hp,baseYaw:p.yaw,basePitch:p.pitch,x:p.x,z:p.z,
          aimYaw:yaw,aimPitch:pitch,position,delta:position.map((x,i)=>x-base[i]),
          angle:v.cam.quaternion.angleTo(proof.orientation),impact,gl:v.gl.getContext().getError(),
          post:v.display.postprocessing}
        return {r,png:v.gl.domElement.toDataURL('image/png')}
      }
      proof.shot=()=>{
        const effective=g.effectiveAim?.()??p
        g.shoot(p,null,'fire',1);const shot=g.shots.pop()
        return {expectedYaw:effective.yaw,expectedPitch:effective.pitch,
          actualYaw:Math.atan2(shot.vx,-shot.vz),actualPitch:Math.atan2(shot.vy,Math.hypot(shot.vx,shot.vz))}
      }
    })
    const clips=[]
    for(const [name,third,source] of [['1p-side',false,[-2,0]],['1p-front',false,[0,-2]],['3p-side',true,[-2,0]]]){
      await page.evaluate(t=>strongHitProof.reset(t),third)
      const frames=[]
      const save=async(i,n=0)=>{
        // HDR default framebuffer is not preserved after the JS draw task.
        // Capture it immediately, never read a cleared canvas next task.
        const {r,png}=await page.evaluate(n=>{
          if(n)strongHitProof.step(n)
          else lab.view.draw(0,null)
          return strongHitProof.frame()
        },n)
        assert.equal(r.gl,0);assert.match(png,/^data:image\/png;base64,/)
        assert.ok(png.length>50000,'nonblank native framebuffer')
        writeFileSync(join(out,`${label}-${name}-${String(i).padStart(2,'0')}.png`),Buffer.from(png.split(',')[1],'base64'))
        frames.push(r)
      }
      await save(0)
      await page.evaluate(([x,z])=>strongHitProof.hit(x,z),source)
      const count=third?4:15
      let shot
      for(let i=1;i<=count;i++){
        await save(i,4)
        if(i===1)shot=await page.evaluate(()=>strongHitProof.shot())
      }
      await save(count+1,180-count*4)
      assert.equal(frames[1].hp,76);assert.equal(frames.at(-1).hp,76)
      assert.ok(frames.every(r=>r.baseYaw===0&&r.basePitch===0))
      assert.ok(Math.abs(shot.actualYaw-shot.expectedYaw)<1e-8&&Math.abs(shot.actualPitch-shot.expectedPitch)<1e-8)
      if(label==='new'){
        const peak=frames[1]
        assert.ok(Math.hypot(peak.aimYaw,peak.aimPitch)>.12)
        assert.ok(Math.hypot(peak.impact.x,peak.impact.y,peak.impact.z)*peak.impact.maxTranslation>.21)
        assert.equal(frames.at(-1).aimYaw,0);assert.equal(frames.at(-1).aimPitch,0)
      }else assert.equal(frames[1].aimYaw,0)
      clips.push({name,frames,shot})
      console.log(label,name,JSON.stringify({peak:frames[1],settled:frames.at(-1),shot}))
    }
    assert.deepEqual(errors,[])
    writeFileSync(join(out,label+'.json'),JSON.stringify(clips,null,2));results.push({label,clips})
    await page.close()
  }
  if(results.length===2){
    const [before,after]=results.map(r=>r.clips)
    for(let i=0;i<before.length;i++){
      const a=before[i].frames[1],b=after[i].frames[1]
      const recoil=r=>Math.hypot(r.impact.x,r.impact.y,r.impact.z)*r.impact.maxTranslation
      assert.ok(recoil(b)/recoil(a)>1.35&&recoil(b)/recoil(a)<1.6)
      assert.equal(a.hp,b.hp);assert.ok(b.angle>a.angle*1.6)
    }
  }
}finally{await browser.close()}
