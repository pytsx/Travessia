// Matched real-game halo depth proof. The opaque test panel is diagnostic
// instrumentation, not an authored gameplay object. Never bypass depth.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.TORCH_PROOF_DIR??'dist/torch-halo-depth-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.torchHaloFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 const legacy=new URL(pathToFileURL(resolve('dist/test-index.html')));legacy.searchParams.set('torchPresentation','original');await p.goto(legacy.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false});void lab.begin(data)},{...fresh('Bruma da tocha',true),chapter:0,seeds:{0:234890}})
 await p.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 let proof
 try{proof=await p.evaluate(()=>{
  window.torchHaloFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const torch=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0],halos=[]
  s.traverse(o=>{if(o.isSprite&&Math.abs(o.position.x-torch.x)<.01&&Math.abs(o.position.z-torch.z)<.01&&Math.abs(o.scale.x-4.2)<.01)halos.push(o)})
  if(halos.length!==1)throw Error('Expected actual torch halo')
  const halo=halos[0],candidate=halo.material,original=new candidate.constructor().copy(candidate)
  delete original.userData.vfxDepthEnvelope
  if(candidate.userData.vfxDepthEnvelope!==.6||!candidate.depthTest||candidate.depthWrite||candidate.customProgramCacheKey()===original.customProgramCacheKey())throw Error('Expected finite authored depth envelope')
  const smoke=s.getObjectByName('VFX · Fumaça de tochas'),flame=s.getObjectByName('Braseiros')
  g.climate.set('clear');const climate=g.climate.update(75);if(climate.day!==0||climate.rain!==0)throw Error('Expected actual dry night')
  g.environment.update(60,0);v.age=3.1
  const data={torch:[torch.x,torch.y,torch.z],halo:{position:halo.position.toArray(),scale:halo.scale.toArray(),depthEnvelope:candidate.userData.vfxDepthEnvelope},frames:[],pairs:[]}
  const facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,climate.time,climate.rain,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts()
  function camera(angle,distance,eyeOffset,aimOffset,roll=0){
   cam.position.set(torch.x+Math.cos(angle)*distance,torch.y+2+eyeOffset,torch.z+Math.sin(angle)*distance)
   cam.lookAt(torch.x,torch.y+2+aimOffset,torch.z);cam.rotateZ(roll);cam.updateMatrixWorld(true)
  }
  let draw=0;halo.onAfterRender=()=>draw++
  function capture(angle,label,roi=null){
   // Invalidate both A/B captures identically, so the first does not
   // include a one-off shadow update that its counterpart cannot see.
   rig.invalidate();const targets=new Set(),setTarget=gl.setRenderTarget.bind(gl);gl.setRenderTarget=function(t,...args){if(t?.texture?.name)targets.add(t.texture.name);return setTarget(t,...args)}
   d.post?.reset();draw=0;for(let j=0;j<(d.post?4:2);j++)d.render(s,cam)
   gl.setRenderTarget=setTarget
   const W=gl.domElement.width,H=gl.domElement.height,projected=(roi??halo.position).clone().project(cam)
   const cx=Math.round((projected.x+1)*W*.5),cy=Math.round((1-projected.y)*H*.5),read=document.createElement('canvas')
   read.width=W;read.height=H;const ctx=read.getContext('2d');ctx.drawImage(gl.domElement,0,0)
   const r=ctx.getImageData(cx-6,cy-6,12,12).data,pixels=Array.from(r)
   const frame={angle,label,hdr:d.postprocessing,depthTest:halo.material.depthTest,depthWrite:halo.material.depthWrite,visible:halo.visible,draw,clock:climate.time,world:before===facts(),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],dimensions:[W,H],roi:[cx,cy],pixels,targets:[...targets],gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')}
   data.frames.push(frame);return frame
  }
  const compare=(a,b,kind)=>{
   const diffs=a.pixels.map((x,i)=>Math.abs(x-b.pixels[i])).filter((_,i)=>i%4!==3)
   const mean=diffs.reduce((a,b)=>a+b,0)/diffs.length,max=Math.max(...diffs)
   data.pairs.push({kind,mean,max});return {mean,max}
  }
  let panel
  try{
   for(const hdr of [false,true]){
    if(hdr&&!d.setPostprocessing(true))throw Error('Native HDR unavailable')
    if(!hdr)d.setPostprocessing(false)
    d.resize(1)
    for(const [name,a,distance,eyeOffset,aimOffset,roll] of [['lateral',.65,3.2,-.28,.35,0],['opposite',2.15,3.2,-.05,.35,0],['elevated',4,4.1,.85,.15,0],['inclined',.65,5.1,.22,.3,.25]]){
     camera(a,distance,eyeOffset,aimOffset,roll)
     for(let j=0;j<120;j++)v.animateLevel(3.1+j/60,1/60,cam)
     v.animateLevel(5.1,0,cam);rig.invalidate()
     const label=hdr?'hdr':'raw'
     halo.material=original;original.opacity=candidate.opacity;const aFrame=capture(name,label+'-original')
     halo.material=candidate;const bFrame=capture(name,label+'-candidate')
     if(aFrame.draw!==bFrame.draw||aFrame.draw<1||JSON.stringify(aFrame.targets)!==JSON.stringify(bFrame.targets))throw Error('Unexpected render cost '+JSON.stringify({name,hdr,a:[aFrame.draw,aFrame.targets],b:[bFrame.draw,bFrame.targets]}))
     if(name!=='lateral')continue
     // Opaque real geometry in the same scene and native renderer. The center
     // is 1.2m in front of the emitter, outside its .6m luminous volume.
     const direction=cam.position.clone().sub(halo.position).normalize(),right=cam.position.clone().set(1,0,0).applyQuaternion(cam.quaternion)
     const origin=halo.position.clone().addScaledVector(right,.35)
     panel=v.art.mesh(s,'box','!#152335',0,0,0,.85,.85,.08)
     panel.name='Diagnostic opaque foreground';panel.quaternion.copy(cam.quaternion);panel.position.copy(origin).addScaledVector(direction,1.2);panel.updateMatrixWorld(true)
     const frontOn=capture(name,label+'-front-on',panel.position)
     halo.visible=false;const frontOff=capture(name,label+'-front-off',panel.position);halo.visible=true
     compare(frontOn,frontOff,label+'-front')
     // Same opaque panel behind the emitter: its central pixels must now
     // contain additive haze, proving the foreground result is not a dead halo.
     panel.position.copy(origin).addScaledVector(direction,-.9);panel.updateMatrixWorld(true)
     const backOn=capture(name,label+'-behind-on',panel.position)
     halo.visible=false;const backOff=capture(name,label+'-behind-off',panel.position);halo.visible=true
     compare(backOn,backOff,label+'-behind')
     panel.removeFromParent();panel=null
    }
   }
  }finally{panel?.removeFromParent();halo.material=candidate;halo.visible=true;original.dispose();d.setPostprocessing(true)}
  return data
 })}catch(e){writeFileSync(join(out,'failure.json'),JSON.stringify({message:e.message,errors,network},null,2));throw e}
 for(const f of proof.frames){writeFileSync(join(out,`${f.angle}-${f.label}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.gl,0);assert.equal(f.world,true);assert.equal(f.depthTest,true);assert.equal(f.depthWrite,false)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);writeFileSync(join(out,'proof.json'),JSON.stringify({proof,errors,network},null,2))
 const pairs=Object.fromEntries(proof.pairs.map(x=>[x.kind,x]))
 assert.equal(pairs['raw-front'].max,0,'opaque panel in front blocks halo completely in raw depth pass')
 assert.ok(pairs['raw-behind'].mean>4,'panel behind halo receives visible haze')
 // HDR bloom can diffuse around a real occlusion, but its foreground center
 // must remain substantially darker than the unobstructed additive negative.
 assert.ok(pairs['hdr-front'].mean<pairs['hdr-behind'].mean*.35,'native HDR retains foreground occlusion')
 console.log('Native finite torch halo depth passes',JSON.stringify({halo:proof.halo,pairs:proof.pairs,frames:proof.frames.length}))
}finally{await browser.close()}
