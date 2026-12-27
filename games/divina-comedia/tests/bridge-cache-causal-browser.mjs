import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Opt-in CPU causal instrument. Uses real campaign checkpoint, seeded browser RNG, actual renderer;
// no user saves or data. BRIDGE_HTML selects baseline/candidate; BRIDGE_IMAGE optional stabilized frame.
// No absolute timing gate: software/browser scheduling differs across machines.
// Real campaign checkpoint -> actual mission exit -> native bridge combat ->
// actual Aqueronte. This fixture starts from a legitimate completed Selva
// checkpoint; it does not claim to replay the Selva boss itself here.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,500));console.error(m.text().slice(0,500))}})
page.setDefaultTimeout(180000)
const out=process.env.SNAP_DIR,seamDir=process.env.SEAM_FRAMES
const warmCount=Number(process.env.BRIDGE_WARM??0)
assert.ok(Number.isSafeInteger(warmCount)&&warmCount>=0&&warmCount<=120,'bounded paced warm samples')
if(out)mkdirSync(out,{recursive:true})
if(seamDir)mkdirSync(seamDir,{recursive:true})
// Capture the actual renderer immediately after its present call, avoiding
// software Chromium's repeated compositor mailbox crash on page.screenshot.
const snap=async name=>{if(out){const image=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(image.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}}
try{
  await page.addInitScript(()=>{let random=0x6f4d2c1;Math.random=()=>{random^=random<<13;random^=random>>>17;random^=random<<5;return (random>>>0)/4294967296};const raf=window.requestAnimationFrame.bind(window);window.bridgeNativeRAF=raf;window.requestAnimationFrame=fn=>raf(t=>{if(!window.bridgeFixtureFrozen)fn(t)})})
  console.log('open')
  await page.goto(pathToFileURL(process.env.BRIDGE_HTML??'dist/test-index.html').href+'?fps=1')
  await page.waitForFunction(()=>window.lab)
  assert.equal(new URL(page.url()).search,'?fps=1')
  await page.evaluate(()=>{
    Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,motion:false,depthOfField:false,motionBlur:false});document.querySelector('#world').requestPointerLock=undefined
    void lab.begin({name:'Peregrino · ponte',free:false,chapter:0,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}})
  })
  try { await page.waitForFunction(()=>lab.view?.campaignBridge&&document.querySelector('#loading').hidden) } catch(error) {console.error('bridge startup',await page.evaluate(()=>({chapter:lab.game?.i,mode:lab.game?.mode,view:!!lab.view,bridge:!!lab.view?.campaignBridge,mouth:lab.game?.connectionMouth,loading:document.querySelector('#loading').hidden,panel:document.querySelector('#panel').textContent.slice(0,300)})).catch(()=>null),errors);throw error}
  await page.evaluate(count=>{window.bridgeWarmCount=count;lab.endFilm();window.bridgeFixtureFrozen=true;window.proof={actor:lab.game.p,camera:lab.view.cam,game:lab.game,step:0,cam:0,loading:false}},warmCount)
  await page.evaluate(fixedVisual=>{
   const v=lab.view,gl=v.gl,realClock=performance.now.bind(performance);v.display.adapt=()=>1;v.display.scale=1;v.resize()
   if(fixedVisual){
     // Separate visual-control run: stabilize presentation clock/history after
     // actual startup. Keep native GPU draws and measure with the real clock.
     // Never alter game.time, camera input, geometry, or the product renderer.
     if(v.age>10)throw Error('unexpected initial presentation age')
     v.age=10;v.display.post.reset()
     let visualTick=0
     const post=v.display.post,present=post.present
     post.present=function(...args){
       const descriptor=Object.getOwnPropertyDescriptor(performance,'now')
       // The whole draw shares one presentation timestamp; only one tick per frame.
       const tick=visualTick++
       Object.defineProperty(performance,'now',{configurable:true,value:()=>10000+tick/60*1000})
       try{return present.apply(this,args)}finally{if(descriptor)Object.defineProperty(performance,'now',descriptor);else delete performance.now}
     }
   }
   const render=gl.render,bind=gl.setRenderTarget;let active=null,lastMirror=null
   gl.render=function(scene,camera){if(!active)return render.call(this,scene,camera)
     const target=this.getRenderTarget(),name=target?.texture?.name??(target?'offscreen':'default')
     if(name==='Water reflection')lastMirror=target
     const before=this.info.programs.length,begin=realClock(),geom=this.info.memory.geometries,tex=this.info.memory.textures
     try{return render.call(this,scene,camera)}finally{active.draws.push({name,ms:realClock()-begin,programs:this.info.programs.length-before,geometries:this.info.memory.geometries-geom,textures:this.info.memory.textures-tex,triangles:this.info.render.triangles,calls:this.info.render.calls})}
   }
   gl.setRenderTarget=function(target,...args){if(!active)return bind.call(this,target,...args);const begin=realClock();try{return bind.call(this,target,...args)}finally{active.binds.push({name:target?.texture?.name??(target?'offscreen':'default'),ms:realClock()-begin,width:target?.width,height:target?.height})}}
   window.bridgeSamples=[]
   window.bridgeTrace=(label,dt=0,rafAt=null)=>{const state=lab.game,scene=v.scene;active={label,rafAt,draws:[],binds:[],origin:v.campaignBridge.origin,pos:[state.p.x,state.p.z,state.p.hp,state.p.mana],time:state.time,visualAge:v.age,history:v.display.post.samples,programs:gl.info.programs.length,rain:state.climate.state.rain,mobs:state.mobs.length,camera:[...v.cam.position.toArray(),...v.cam.quaternion.toArray()],quality:v.display.quality,scale:v.display.scale,dim:[gl.domElement.width,gl.domElement.height],sceneChildren:scene.children.length};const begin=realClock();try{v.draw(dt,null)}finally{active.cpu=realClock()-begin;active.endPrograms=gl.info.programs.length;active.glError=gl.getContext().getError();window.bridgeSamples.push(active);active=null}}
   // Test-only ablation: reallocate the existing mirror attachment after warmed captures.
   // Never change game/scene/quality or retain a second renderer.
   window.bridgeRecreateMirror=()=>{if(!lastMirror)return false;lastMirror.dispose();return true}
  },process.env.BRIDGE_FIXED_VISUAL==='1')
  await snap('01-real-selva')
  async function drive(goal,bridge=false,third=false){
    const result=await page.evaluate(async({goal,bridge,third,record})=>{
      const g=lab.game,v=lab.view,b=v.campaignBridge,p=g.p,proof=window.proof,dt=1/60
      lab.settings.third=third
      let tick=0,frames=[]
      for(;tick<5000&&g.mode==='play'&&!b.committed;tick++){
        const progress=b.progress
        if(bridge&&progress>=goal&&(goal!==62||g.alive.length===0))break
        if(!bridge&&b.active)break
        b.update()
        if(tick%12===0)await Promise.resolve()
        const enemy=bridge?g.alive.filter(m=>Math.hypot(m.x-p.x,m.z-p.z)<20).sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]:null
        const globalZ=p.z+b.origin
        let target
        if(!bridge)target={x:Math.abs(p.x)<2?0:p.x*.7,z:p.z>21?18:p.z>8?2:p.z>0?-5:-49}
        else if(globalZ>-72)target={x:0,z:-72-b.origin}
        else if(globalZ<b.route.stations.at(-1).point.z)target={x:0,z:43}
        else {const point=b.route.stationAt(progress+2).point;target={x:point.x,z:point.z-b.origin}}
        if(enemy)target=enemy
        const d=Math.hypot(target.x-p.x,target.z-p.z),wanted=Math.atan2(target.x-p.x,p.z-target.z)
        const delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
        const guard=!!enemy&&enemy.wind>0&&d<4&&p.swing<=0
        const before={x:p.x,z:globalZ,origin:b.origin}, camera=v.cam.position.clone();camera.z+=b.origin
        g.tick(dt,{look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65&&(!enemy||d>1.9)?1:0,run:!enemy,primary:!!enemy&&d<2.8&&Math.abs(delta)<.55&&!guard,secondary:guard})
        b.update()
        if(before.origin!==b.origin){const after=v.cam.position.clone();after.z+=b.origin;proof.cam=Math.max(proof.cam,after.distanceTo(camera));
            window.bridgeTrace('first-rebase',dt);window.bridgeFirstImage=v.gl.domElement.toDataURL('image/png');
            // Preserve authoritative state/time and replay real presentation of the same pose.
            for(let n=0;n<8;n++)window.bridgeTrace('same-pose-'+n);window.bridgeSeamImage=v.gl.domElement.toDataURL('image/png');
            if(window.bridgeRecreateMirror())for(let n=0;n<4;n++)window.bridgeTrace('recreate-reflection-'+n);
            // Pacing is genuine rAF while authoritative time remains isolated.
            if(window.bridgeWarmCount>0)for(let n=0;n<window.bridgeWarmCount;n++){const rafAt=await new Promise(window.bridgeNativeRAF);window.bridgeTrace('paced-warm-'+n,0,rafAt)}
          }
        proof.step=Math.max(proof.step,Math.hypot(p.x-before.x,p.z+b.origin-before.z))
        if(record&&b.progress>=68&&b.progress<=92){
          if(tick%12===0){v.draw(dt*12,null);frames.push(document.querySelector('#world').toDataURL('image/png'))}
        }else if(tick%120===0){window.bridgeTrace('route-'+tick,dt);proof.loading||=!document.querySelector('#loading').hidden}
      }
      v.draw(dt,null)
      return {tick,progress:b.progress,origin:b.origin,pos:[p.x,p.z],hp:p.hp,active:b.active,committed:b.committed,chapter:g.i,kills:g.data.kills,assists:g.data.assists,alive:g.alive.length,checkpoint:b.checkpoint,events:b.events,sameActor:g.p===proof.actor,sameCamera:v.cam===proof.camera,sameGame:g===proof.game,step:proof.step,cam:proof.cam,loading:proof.loading,frames}
    },{goal,bridge,third,record:!!seamDir&&goal===92})
    if(result.frames.length){for(const [i,frame] of result.frames.entries())writeFileSync(join(seamDir,String(i).padStart(3,'0')+'.png'),Buffer.from(frame.split(',')[1],'base64'));console.log('Native seam frames',result.frames.length)}
    delete result.frames;console.log(result)
    assert.ok(result.hp>0);assert.ok(result.step<.42);assert.ok(result.cam<1e-5,'camera origin must not jump');assert.ok(result.sameActor&&result.sameCamera&&result.sameGame&&!result.loading)
    return result
  }
  const entered=await drive(0)
  assert.ok(entered.active,'walking through the actual exit should start the real connection without E')
  assert.ok(entered.pos[1]<=-43 && entered.pos[1]>-45)
  await snap('02-exit')
  await drive(20,true)
  await snap('03-bridge')
  await drive(62,true,true)
  await snap('04-combat-third')
  await drive(92,true)
  const samples=await page.evaluate(()=>window.bridgeSamples)
  assert.ok(samples.some(s=>s.label==='first-rebase'&&s.draws.some(d=>d.name==='Water reflection')))
  assert.ok(samples.every(s=>s.glError===0),'actual diagnostic route must have no GL error')
  console.log('BRIDGE_SAMPLES '+JSON.stringify(samples))
  if(process.env.BRIDGE_FIRST_IMAGE)writeFileSync(process.env.BRIDGE_FIRST_IMAGE,Buffer.from((await page.evaluate(()=>window.bridgeFirstImage)).split(',')[1],'base64'))
  if(process.env.BRIDGE_IMAGE)writeFileSync(process.env.BRIDGE_IMAGE,Buffer.from((await page.evaluate(()=>window.bridgeSeamImage)).split(',')[1],'base64'))
  await snap('05-fog-seam')
  const arrived=await drive(999,true,true)
  assert.equal(arrived.chapter,1);assert.equal(arrived.committed,true)
  assert.ok(arrived.kills+arrived.assists>=3)
  await snap('06-aqueronte')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
