// Actual campaign checkpoint and shared meteorological field; A/B toggles
// only the optional low-cloud volume in sky and water at the same clock.
// No weather mutation, player teleport, replacement renderer or geometry.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SKY_PROOF_DIR??'dist/cloud-composition-proof');mkdirSync(out,{recursive:true})
const seed=42,frontTime=70,data={...fresh('Céu regional'),origin:'fire',difficulty:.57,seeds:{0:seed,1:seed+1}},fixture=new Game(data)
fixture.mode='play'
const solar=process.env.SKY_PROOF_SOLAR??'night'
assert.ok(['day','night'].includes(solar))
if(solar==='day'){fixture.climate.update(frontTime-4,fixture.p.x,fixture.p.z,frontTime-4);fixture.climate.advance();fixture.climate.advance()}
const fixedWeather=process.env.SKY_PROOF_WEATHER??'';if(fixedWeather)fixture.climate.set(fixedWeather);fixture.time=frontTime;fixture.climate.update(frontTime,fixture.p.x,fixture.p.z,frontTime);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,cloudDetail:3}))}document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined});const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.skyFixtureFrozen)fn(t)})},{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#loading').hidden,null,{polling:50});await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 let result
 try{result=await p.evaluate(({solarMotion,fixedWeather,waterProof,openSky,quick,groupDebug,reverse,fast})=>{
  window.skyFixtureFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,cam=v.cam,gl=d.gl,sky=s.getObjectByName('Firmamento'),u=sky.material.uniforms
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false});if(!d.post||!g.climate.state.spatial||g.data.free||!sky.material.defines.SPATIAL_SKY)throw Error('Actual campaign directional sky required')
  const normalPosition=cam.position.clone(),normalQuaternion=cam.quaternion.clone();const source=g.climate.skyField(),f=source.field,origin=cam.position.clone().set(g.p.x,g.p.y+1.6,g.p.z),height=u.spatialSkyHeights.value.x,high=u.spatialSkyHeights.value.y
  if(openSky){const x=0,z=g.field.river(0);origin.set(x,22,z)}
  const facts=()=>JSON.stringify({player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],clock:g.climate.state,seed:g.seed,scenery:g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])}),before=facts()
  const samples=[];for(const dy of [.45,.55,.65,.75])for(let k=0;k<48;k++){
   const a=k*Math.PI/24,h=Math.sqrt(1-dy*dy),ray=cam.position.clone().set(Math.cos(a)*h,dy,Math.sin(a)*h),distance=(height-origin.y)/dy,x=origin.x+ray.x*distance,z=origin.z+ray.z*distance
   if(Math.min(x-f.min,f.max-x,z-f.min,f.max-z)<f.cell*2)continue
   const local=g.climate.sampleAt(x,z);samples.push({ray:ray.toArray(),point:[x,z],angle:a,dy,rain:local.rain,cloud:local.cloud})
  }
  let wet,dry;for(const dy of [.45,.55,.65,.75]){const group=samples.filter(s=>s.dy===dy).sort((a,b)=>a.rain-b.rain);if(group.length&&group.at(-1).rain-group[0].rain>(wet&&dry?wet.rain-dry.rain:0)){dry=group[0];wet=group.at(-1)}}
  if(fixedWeather){const group=samples.filter(s=>s.dy===.75);wet=group[8];dry=group[27];if(!wet||!dry||(fixedWeather==='clear'?g.climate.state.rain>.01:g.climate.state.rain<.9))throw Error('Actual forced weather required')}else if(!wet||wet.rain<.25||dry.rain>.05)throw Error('Native directional wet/dry pair unavailable: '+JSON.stringify({wet,dry,local:g.climate.state.rain}))
  v.animateLevel(v.age,0,cam);const texture=u.spatialSkyField.value,version=texture.version,weatherTime=u.spatialSkyTime.value,waters=[];s.traverse(o=>{for(const m of [o.material].flat())if(m?.userData?.water)waters.push({shared:m.uniforms.spatialSkyField===u.spatialSkyField,spatial:m.defines.SPATIAL_SKY===1&&m.uniforms.spatialSkyCumulus===u.spatialSkyCumulus&&m.defines.SPATIAL_SKY_CUMULUS_REFLECT===1&&m.uniforms.spatialSkyComposition===u.spatialSkyComposition&&m.uniforms.spatialSkyCumulusDetail===u.spatialSkyCumulusDetail,bed:m.defines.WATER_BED_OPTICS===1,transparent:m.transparent,depth:m.depthWrite&&m.depthTest})})
  let draws=[],record=false;const render=gl.render.bind(gl)
  gl.render=function(root,camera){const target=gl.getRenderTarget()?.texture?.name??'screen',start=performance.now(),value=render(root,camera);if(record)draws.push({target,actualScene:root===s,calls:gl.info.render.calls,triangles:gl.info.render.triangles,submissionMs:performance.now()-start});return value}
  const horizonRay=cam.position.clone().fromArray(wet.ray);horizonRay.y=.25;horizonRay.normalize();const zenithRay=cam.position.clone().set(.10,.99,.03).normalize();const frames=[];for(const [direction,sample] of (fast?[['wet',wet],['horizon',{ray:horizonRay.toArray()}]]:[['wet',wet],['dry',dry],['horizon',{ray:horizonRay.toArray()}],['zenith',{ray:zenithRay.toArray()}]]))for(const mode of (fast?['original','composite','economy','medium']:['original','cumulus','composite','economy','medium'])){
   cam.position.copy(origin);cam.lookAt(origin.clone().add(cam.position.clone().fromArray(sample.ray).multiplyScalar(100)));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)
   if(u.spatialSkyEnabled.value!==1||u.spatialSkyCumulus.value!==1||u.spatialSkyComposition.value!==1)throw Error('Native authored port not active')
   u.spatialSkyCumulus.value=mode==='original'?0:1;u.spatialSkyComposition.value=mode==='cumulus'?0:1;u.spatialSkyCumulusDetail.value=mode==='economy'?1:mode==='medium'?2:3;d.post.reset();for(let i=0;i<3;i++)d.render(s,cam);draws=[];record=true;const start=performance.now();d.render(s,cam);const submissionMs=performance.now()-start;record=false
   frames.push({direction,mode,camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],dimensions:[d.post.world.width,d.post.world.height],fieldRevision:f.revision,textureVersion:texture.version,cloudTime:u.spatialSkyTime.value,localRain:g.climate.state.rain,localFog:s.fog.density,draws,submissionMs,resources:{...gl.info.memory},sun:sky.material.uniforms.starDir.value.toArray(),world:before===facts(),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
   u.spatialSkyCumulus.value=1;u.spatialSkyComposition.value=1;u.spatialSkyCumulusDetail.value=3
  }
  // A real render camera displacement (not player teleport) at same world
  // time: both planes retain globally anchored phase and different depths.
  const ray=cam.position.clone().fromArray(wet.ray),shift=cam.position.clone().set(5,0,0),moved=origin.clone().add(shift);cam.position.copy(moved);cam.lookAt(moved.clone().addScaledVector(ray,100));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam);d.post.reset();for(let i=0;i<4;i++)d.render(s,cam)
  const parallax={origin:origin.toArray(),moved:moved.toArray(),lowerDistance:(height-origin.y)/ray.y,upperDistance:(high-origin.y)/ray.y,textureVersion:texture.version,cloudTime:u.spatialSkyTime.value,world:before===facts(),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')}
  // Same-camera ABBA each mode: five warm frames then 12 measured
  // draws/block; software gl.finish timing includes renderer waits.
  cam.position.copy(origin);cam.lookAt(origin.clone().addScaledVector(ray,100));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)
  const perf=[],ctx=gl.getContext(),normalFrames=[];
  const setTier=mode=>{u.spatialSkyCumulus.value=mode>0?1:0;u.spatialSkyComposition.value=mode>0?1:0;u.spatialSkyCumulusDetail.value=Math.max(1,mode)}
  for(const mode of [0,1]){
   cam.position.copy(normalPosition);cam.quaternion.copy(normalQuaternion);cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam);u.spatialSkyCumulus.value=mode;d.post.reset();for(let j=0;j<4;j++)d.render(s,cam);normalFrames.push({mode,png:gl.domElement.toDataURL('image/png')})
  }
  cam.position.copy(origin);cam.lookAt(origin.clone().addScaledVector(ray,100));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)
  for(const view of (quick?[]:['open','normal'])){
   if(view==='normal'){cam.position.copy(normalPosition);cam.quaternion.copy(normalQuaternion);cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)}
   for(const mode of (reverse?[3,2,1,0,0,1,2,3]:[0,1,2,3,3,2,1,0])){
   setTier(mode);d.post.reset()
   for(let j=0;j<(fast?3:5);j++){d.render(s,cam);ctx.finish()}
   for(let j=0;j<(fast?8:12);j++){draws=[];record=true;const t=performance.now();d.render(s,cam);const submit=performance.now()-t;ctx.finish();record=false;perf.push({view,mode,submit,finish:performance.now()-t,draws:structuredClone(draws),gl:ctx.getError()})}
  }}
  u.spatialSkyCumulus.value=1;u.spatialSkyComposition.value=1;u.spatialSkyCumulusDetail.value=3
  // Short camera pan across actual sky with translation, fixed time and
  // projection; frames are real native game captures, not interpolation.
  const movement=[]
  if(solarMotion){
   for(const mode of [0,1]){
    setTier(mode?3:0)
    for(let j=0;j<24;j++){
     const k=j/23,pos=origin.clone().add(cam.position.clone().set(4*k,0,0))
     const look=cam.position.clone().fromArray(wet.ray).lerp(cam.position.clone().fromArray(dry.ray),k).normalize()
     cam.position.copy(pos);cam.lookAt(pos.clone().addScaledVector(look,100));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam);d.render(s,cam);ctx.finish()
     movement.push({mode,j,png:gl.domElement.toDataURL('image/png')})
    }
   }
  }
  u.spatialSkyCumulus.value=1
  let water=null
  if(waterProof){
   const terrain=g.field,meshes=[]
   s.traverse(o=>{if(o.material?.userData?.water)meshes.push(o)})
   if(!meshes.length)throw Error('Actual water mesh required')
   let chosen
   for(const x of [8,12,-8,-12,18,-18,25,-25])for(const sign of [1,-1]){
    if(chosen)continue
    const z=terrain.river(x)+sign*(terrain.radius(x)+.6),y=terrain.height(x,z)+1.66
    if(terrain.depth(x,z)>0||g.obstacles.some(o=>Math.hypot(o.x-x,o.z-z)<o.r+.7))continue
    const lx=x+(x>0?2:-2),lz=terrain.river(lx)
    cam.position.set(x,y,z);cam.lookAt(lx,terrain.surface(lx)-.08,lz);cam.updateMatrixWorld(true)
    let hit=0,total=0
    for(let i=-.9;i<=.91;i+=.12)for(let j=-.9;j<=.91;j+=.12){
     total++;const dir=cam.position.clone().set(i,j,.5).unproject(cam).sub(cam.position).normalize()
     if(dir.y>=0)continue
     let t=(terrain.surface(lx)-y)/dir.y
     for(let k=0;k<4;k++)t=(terrain.surface(x+dir.x*t)-y)/dir.y
     if(t>0&&t<40&&terrain.depth(x+dir.x*t,z+dir.z*t)>.1)hit++
    }
    if(hit/total>.48)chosen={x,y,z,lx,lz,projectedFraction:hit/total}
   }
   if(!chosen)throw Error('No broad actual river view')
   cam.position.set(chosen.x,chosen.y,chosen.z);cam.lookAt(chosen.lx,terrain.surface(chosen.lx)-.08,chosen.lz);cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)
   const hooks=meshes.map(mesh=>({mesh,before:mesh.onBeforeRender,after:mesh.onAfterRender})),waterRows=[],waterFrames=[]
   let mirrorFade=1,observed=[]
   for(const q of hooks){
    q.mesh.onBeforeRender=function(renderer,scene,eye,...args){
     q.before.call(this,renderer,scene,eye,...args)
     if(eye===cam){const m=this.material.uniforms.mirrorActive;q.saved=m.value;observed.push(m.value);m.value*=mirrorFade}
    }
    q.mesh.onAfterRender=function(renderer,scene,eye,...args){
     if(eye===cam&&q.saved!==undefined){this.material.uniforms.mirrorActive.value=q.saved;q.saved=undefined}
     q.after.call(this,renderer,scene,eye,...args)
    }
   }
   try{
    for(const fade of [1,0])for(const mode of (reverse?[3,0,0,3]:[0,3,3,0])){
     mirrorFade=fade;setTier(mode);d.post.reset()
     for(let j=0;j<(fast?3:5);j++){d.render(s,cam);ctx.finish()}
     for(let j=0;j<(fast?8:10);j++){draws=[];observed=[];record=true;const t=performance.now();d.render(s,cam);const submit=performance.now()-t;ctx.finish();record=false;waterRows.push({fade,mode,submit,finish:performance.now()-t,draws:structuredClone(draws),mirror:observed.slice(),gl:ctx.getError()})}
     if(!waterFrames.some(f=>f.fade===fade&&f.mode===mode))waterFrames.push({fade,mode,png:gl.domElement.toDataURL('image/png')})
    }
   }finally{for(const q of hooks){q.mesh.onBeforeRender=q.before;q.mesh.onAfterRender=q.after}u.spatialSkyCumulus.value=1}
   if(!waterRows.some(r=>r.fade===1&&r.mirror.some(m=>m>.85))||waterRows.some(r=>r.gl!==0))throw Error('Valid mirror / GL proof unavailable')
   water={chosen,rows:waterRows,frames:waterFrames}
  }
  const temporal=[]
  if(!fixedWeather){
   cam.position.copy(normalPosition);cam.quaternion.copy(normalQuaternion);cam.updateMatrixWorld(true);u.spatialSkyCumulus.value=1;u.spatialSkyComposition.value=1;u.spatialSkyCumulusDetail.value=3
   // Real clock/meteorological owner, not a camera-driven sky fade or
   // synthetic field. Advance the atmospheric simulation monotonically.
   const start=g.time-g.arrival,globalStart=g.weatherEpoch+g.time,initialRain=g.climate.state.rain
   for(let i=0;i<=12;i++){
    const time=start+i*.5,globalTime=globalStart+i*.5
    g.climate.update(time,g.p.x,g.p.z,globalTime)
    v.animateLevel(v.age+i*.5,.5,cam);d.render(s,cam);ctx.finish()
    const local=g.climate.state,source=g.climate.skyField(),q=g.climate.sampleAt(wet.point[0],wet.point[1]),q2=g.climate.sampleAt(dry.point[0],dry.point[1])
    if(i===0&&Math.abs(g.climate.state.rain-initialRain)>.03)throw Error('Initial real weather clock mismatch');
    temporal.push({i,time,globalTime,fieldTime:source.field.fieldTime,revision:source.field.revision,localRain:local.rain,wetRain:q.rain,dryRain:q2.rain,gl:ctx.getError(),png:gl.domElement.toDataURL('image/png')})
   }
  }
  gl.render=render;return {frames,perf,movement,water,normalFrames,temporal,wet,dry,parallax,version,weatherTime,solar:{hour:g.climate.state.hour,day:g.climate.state.day},waters,sourceBytes:f.skyImage.byteLength,textureBytes:texture.image.data.byteLength,layers:u.spatialSkyHeights.value.toArray(),speeds:u.spatialSkySpeeds.value.toArray()}
 },{solarMotion:process.env.SKY_PROOF_MOTION==='1',fixedWeather,waterProof:process.env.SKY_PROOF_WATER==='1',openSky:process.env.SKY_PROOF_OPEN==='1',quick:process.env.SKY_PROOF_QUICK==='1',groupDebug:process.env.SKY_PROOF_GROUP_DEBUG==='1',reverse:process.env.SKY_PROOF_REVERSE==='1',fast:process.env.SKY_PROOF_FAST==='1'})}catch(error){writeFileSync(join(out,'failure.json'),JSON.stringify({error:error.message,errors,network},null,2));await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw error}
 for(const f of result.frames){writeFileSync(join(out,`${f.direction}-${f.mode}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}writeFileSync(join(out,'parallax.png'),Buffer.from(result.parallax.png.split(',')[1],'base64'));delete result.parallax.png
 for(const m of result.movement){writeFileSync(join(out,'motion-'+m.mode+'-'+String(m.j).padStart(2,'0')+'.png'),Buffer.from(m.png.split(',')[1],'base64'));delete m.png}for(const m of result.normalFrames){writeFileSync(join(out,'normal-'+m.mode+'.png'),Buffer.from(m.png.split(',')[1],'base64'));delete m.png}if(result.water)for(const m of result.water.frames){writeFileSync(join(out,'water-'+m.fade+'-'+m.mode+'.png'),Buffer.from(m.png.split(',')[1],'base64'));delete m.png}for(const m of result.temporal){writeFileSync(join(out,'temporal-'+String(m.i).padStart(2,'0')+'.png'),Buffer.from(m.png.split(',')[1],'base64'));delete m.png}assert.ok(result.temporal.every((t,i)=>t.gl===0&&[t.fieldTime,t.localRain,t.wetRain,t.dryRain].every(Number.isFinite)&&(!i||t.fieldTime>=result.temporal[i-1].fieldTime&&t.revision>=result.temporal[i-1].revision)));assert.ok(result.perf.every(r=>r.gl===0));writeFileSync(join(out,'proof.json'),JSON.stringify({result,errors,network},null,2));assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(result.solar.day,solar==='day'?1:0)
 assert.ok(result.waters.length&&result.waters.every(w=>w.shared&&w.spatial));assert.ok(result.waters.some(w=>w.bed&&w.transparent&&w.depth),'real Selva water must keep optics and directional sky enabled together');assert.equal(result.sourceBytes,4096);assert.equal(result.textureBytes,4096);assert.ok(result.parallax.upperDistance>result.parallax.lowerDistance&&result.parallax.world&&result.parallax.gl===0)
 assert.equal(result.parallax.cloudTime,result.weatherTime);assert.equal(result.parallax.textureVersion,result.version)
 for(const [a,b] of Array.from({length:result.frames.length/(process.env.SKY_PROOF_FAST==='1'?4:5)},(_,i)=>{const n=process.env.SKY_PROOF_FAST==='1'?4:5;return result.frames.slice(n*i,n*i+n)}).flatMap(group=>group.slice(1).map(b=>[group[0],b]))){for(const k of ['camera','dimensions','fieldRevision','textureVersion','cloudTime','localRain','localFog','sun'])assert.deepEqual(a[k],b[k],k);assert.ok(a.world&&b.world&&a.gl===0&&b.gl===0);assert.equal(a.textureVersion,result.version);assert.deepEqual(a.draws.map(({target,actualScene,calls,triangles})=>({target,actualScene,calls,triangles})),b.draws.map(({target,actualScene,calls,triangles})=>({target,actualScene,calls,triangles})));assert.deepEqual(a.resources,b.resources)}
 if(process.env.SKY_PROOF_UI==='1'){
  await p.evaluate(()=>window.skyFixtureFrozen=false);await p.keyboard.press('Escape')
  await p.getByRole('button',{name:'Opções',exact:true}).click()
  const detail=p.getByLabel('Detalhe das nuvens',{exact:true})
  await detail.selectOption('0')
  await p.waitForFunction(()=>{const sky=lab.view.scene.getObjectByName('Firmamento');return !!sky&&!sky.material.defines.SPATIAL_SKY_CUMULUS&&sky.material.uniforms.spatialSkyCumulus.value===0})
  await detail.selectOption('1')
  await p.waitForFunction(()=>lab.view.scene.getObjectByName('Firmamento')?.material.uniforms.spatialSkyCumulusDetail.value===1)
  await detail.selectOption('2')
  await p.waitForFunction(()=>lab.view.scene.getObjectByName('Firmamento')?.material.uniforms.spatialSkyCumulusDetail.value===2)
  await detail.selectOption('3')
  await p.waitForFunction(()=>lab.view.scene.getObjectByName('Firmamento')?.material.uniforms.spatialSkyCumulusDetail.value===3)
  const ui=await p.evaluate(()=>({saved:JSON.parse(localStorage.getItem('comedia.settings')).cloudDetail,quality:lab.settings.quality,cloud:lab.view.scene.getObjectByName('Firmamento').material.uniforms.spatialSkyCumulusDetail.value}))
  assert.deepEqual(ui,{saved:3,quality:1,cloud:3});writeFileSync(join(out,'ui-proof.json'),JSON.stringify(ui))
 }
 console.log('Actual regional directional sky A/B: same clock and player, native wet/dry projected field, water reflection shared map, two parallax layers',JSON.stringify({wet:result.wet,dry:result.dry,parallax:result.parallax,layers:result.layers,speeds:result.speeds}))
}finally{await browser.close()}
