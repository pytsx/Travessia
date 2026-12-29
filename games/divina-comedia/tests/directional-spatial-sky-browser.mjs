// Actual campaign checkpoint and shared meteorological field. Native A/B
// only toggles optional directional sky shader at a fixed simulation clock;
// no weather mutation, repositioning player, replacement renderer/geometry.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SKY_PROOF_DIR??'dist/directional-sky-proof');mkdirSync(out,{recursive:true})
const seed=42,frontTime=70,data={...fresh('Céu regional'),origin:'fire',difficulty:.57,seeds:{0:seed,1:seed+1}},fixture=new Game(data)
fixture.mode='play'
const solar=process.env.SKY_PROOF_SOLAR??'night'
assert.ok(['day','night'].includes(solar))
if(solar==='day'){fixture.climate.update(frontTime-4,fixture.p.x,fixture.p.z,frontTime-4);fixture.climate.advance();fixture.climate.advance()}
fixture.time=frontTime;fixture.climate.update(frontTime,fixture.p.x,fixture.p.z,frontTime);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1}))}document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined});const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.skyFixtureFrozen)fn(t)})},{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#loading').hidden,null,{polling:50});await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 let result
 try{result=await p.evaluate(()=>{
  window.skyFixtureFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,cam=v.cam,gl=d.gl,sky=s.getObjectByName('Firmamento'),u=sky.material.uniforms
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false});if(!d.post||!g.climate.state.spatial||g.data.free||!sky.material.defines.SPATIAL_SKY)throw Error('Actual campaign directional sky required')
  const source=g.climate.skyField(),f=source.field,origin=cam.position.clone().set(g.p.x,g.p.y+1.6,g.p.z),height=u.spatialSkyHeights.value.x,high=u.spatialSkyHeights.value.y
  const facts=()=>JSON.stringify({player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],clock:g.climate.state,seed:g.seed,scenery:g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])}),before=facts()
  const samples=[];for(const dy of [.45,.55,.65,.75])for(let k=0;k<48;k++){
   const a=k*Math.PI/24,h=Math.sqrt(1-dy*dy),ray=cam.position.clone().set(Math.cos(a)*h,dy,Math.sin(a)*h),distance=(height-origin.y)/dy,x=origin.x+ray.x*distance,z=origin.z+ray.z*distance
   if(Math.min(x-f.min,f.max-x,z-f.min,f.max-z)<f.cell*2)continue
   const local=g.climate.sampleAt(x,z);samples.push({ray:ray.toArray(),point:[x,z],angle:a,dy,rain:local.rain,cloud:local.cloud})
  }
  let wet,dry;for(const dy of [.45,.55,.65,.75]){const group=samples.filter(s=>s.dy===dy).sort((a,b)=>a.rain-b.rain);if(group.length&&group.at(-1).rain-group[0].rain>(wet&&dry?wet.rain-dry.rain:0)){dry=group[0];wet=group.at(-1)}}
  if(!wet||wet.rain<.25||dry.rain>.05)throw Error('Native directional wet/dry pair unavailable: '+JSON.stringify({wet,dry,local:g.climate.state.rain}))
  v.animateLevel(v.age,0,cam);const texture=u.spatialSkyField.value,version=texture.version,weatherTime=u.spatialSkyTime.value,waters=[];s.traverse(o=>{for(const m of [o.material].flat())if(m?.userData?.water)waters.push({shared:m.uniforms.spatialSkyField===u.spatialSkyField,spatial:m.defines.SPATIAL_SKY===1,bed:m.defines.WATER_BED_OPTICS===1,transparent:m.transparent,depth:m.depthWrite&&m.depthTest})})
  let draws=[],record=false;const render=gl.render.bind(gl)
  gl.render=function(root,camera){const target=gl.getRenderTarget()?.texture?.name??'screen',start=performance.now(),value=render(root,camera);if(record)draws.push({target,actualScene:root===s,calls:gl.info.render.calls,triangles:gl.info.render.triangles,submissionMs:performance.now()-start});return value}
  const frames=[];for(const [direction,sample] of [['wet',wet],['dry',dry]])for(const mode of ['original','directional']){
   cam.position.copy(origin);cam.lookAt(origin.clone().add(cam.position.clone().fromArray(sample.ray).multiplyScalar(100)));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)
   if(u.spatialSkyEnabled.value!==1)throw Error('Native authored port not active')
   u.spatialSkyEnabled.value=mode==='directional'?1:0;d.post.reset();for(let i=0;i<3;i++)d.render(s,cam);draws=[];record=true;const start=performance.now();d.render(s,cam);const submissionMs=performance.now()-start;record=false
   frames.push({direction,mode,camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],dimensions:[d.post.world.width,d.post.world.height],fieldRevision:f.revision,textureVersion:texture.version,cloudTime:u.spatialSkyTime.value,localRain:g.climate.state.rain,localFog:s.fog.density,draws,submissionMs,resources:{...gl.info.memory},sun:sky.material.uniforms.starDir.value.toArray(),world:before===facts(),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
   u.spatialSkyEnabled.value=1
  }
  // A real render camera displacement (not player teleport) at same world
  // time: both planes retain globally anchored phase and different depths.
  const ray=cam.position.clone().fromArray(dry.ray),shift=cam.position.clone().set(5,0,0),moved=origin.clone().add(shift);cam.position.copy(moved);cam.lookAt(moved.clone().addScaledVector(ray,100));cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam);d.post.reset();for(let i=0;i<4;i++)d.render(s,cam)
  const parallax={origin:origin.toArray(),moved:moved.toArray(),lowerDistance:(height-origin.y)/ray.y,upperDistance:(high-origin.y)/ray.y,textureVersion:texture.version,cloudTime:u.spatialSkyTime.value,world:before===facts(),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')}
  gl.render=render;return {frames,wet,dry,parallax,version,weatherTime,solar:{hour:g.climate.state.hour,day:g.climate.state.day},waters,sourceBytes:f.skyImage.byteLength,textureBytes:texture.image.data.byteLength,layers:u.spatialSkyHeights.value.toArray(),speeds:u.spatialSkySpeeds.value.toArray()}
 })}catch(error){writeFileSync(join(out,'failure.json'),JSON.stringify({error:error.message,errors,network},null,2));await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw error}
 for(const f of result.frames){writeFileSync(join(out,`${f.direction}-${f.mode}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}writeFileSync(join(out,'parallax.png'),Buffer.from(result.parallax.png.split(',')[1],'base64'));delete result.parallax.png
 writeFileSync(join(out,'proof.json'),JSON.stringify({result,errors,network},null,2));assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(result.solar.day,solar==='day'?1:0)
 assert.ok(result.waters.length&&result.waters.every(w=>w.shared&&w.spatial));assert.ok(result.waters.some(w=>w.bed&&w.transparent&&w.depth),'real Selva water must keep optics and directional sky enabled together');assert.equal(result.sourceBytes,4096);assert.equal(result.textureBytes,4096);assert.ok(result.parallax.upperDistance>result.parallax.lowerDistance&&result.parallax.world&&result.parallax.gl===0)
 assert.equal(result.parallax.cloudTime,result.weatherTime);assert.equal(result.parallax.textureVersion,result.version)
 for(const [a,b] of [[result.frames[0],result.frames[1]],[result.frames[2],result.frames[3]]]){for(const k of ['camera','dimensions','fieldRevision','textureVersion','cloudTime','localRain','localFog','sun'])assert.deepEqual(a[k],b[k],k);assert.ok(a.world&&b.world&&a.gl===0&&b.gl===0);assert.equal(a.textureVersion,result.version);assert.deepEqual(a.draws.map(({target,actualScene,calls,triangles})=>({target,actualScene,calls,triangles})),b.draws.map(({target,actualScene,calls,triangles})=>({target,actualScene,calls,triangles})));assert.deepEqual(a.resources,b.resources)}
 console.log('Actual regional directional sky A/B: same clock and player, native wet/dry projected field, water reflection shared map, two parallax layers',JSON.stringify({wet:result.wet,dry:result.dry,parallax:result.parallax,layers:result.layers,speeds:result.speeds}))
}finally{await browser.close()}
