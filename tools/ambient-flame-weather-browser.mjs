import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
const out=resolve('dist/ambient-flame-weather-proof');mkdirSync(out,{recursive:true})
const seed=41,frontTime=59.25,data={...fresh('Tocha exposta'),origin:'fire',difficulty:.57,seeds:{0:seed,1:seed+1}},fixture=new Game(data)
fixture.mode='play';fixture.time=frontTime;fixture.climate.update(frontTime,fixture.p.x,fixture.p.z,frontTime);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text());else if(m.text().startsWith('FLAME WEATHER'))console.log(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false}))}const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.flameWeatherFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})},{data,k:key(data.name,false)})
 const url=pathToFileURL(resolve('dist/test-index.html'))
 await p.goto(url.href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#loading').hidden,null,{polling:50});await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden,null,{polling:50})
 let proof
 try{proof=await p.evaluate(()=>{
  window.flameWeatherFrozen=true
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,ctx=gl.getContext(),cam=v.cam,animate=v.animateLevel,pilot=animate.ambientFlameWeather,smoke=animate.torchSmoke
  if(location.search||g.data.free||!pilot||!smoke||!g.materialRegion)throw Error('normal no-query actual Selva exposure required')
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const torches=g.scenery.filter(o=>o.kind==='torch'),target=torches.find(t=>t.x===4.6&&t.z===38),protectedTorch=torches.find(t=>t.x===-4.6&&t.z===-38)
  const mesh=s.getObjectByName('Braseiros'),attr=mesh.geometry.attributes.flameSourceGain,matrices=Array.from(mesh.instanceMatrix.array),halos=[],lights=[]
  s.traverse(o=>{if(o.isPointLight&&o.distance===10&&o.decay===1.7)lights.push(o);if(o.isSprite&&torches.some(t=>Math.abs(o.position.x-t.x)<.01&&Math.abs(o.position.z-t.z)<.01&&Math.abs(o.position.y-t.y-2.34)<.01))halos.push(o)})
  if(!target||!protectedTorch||!attr||halos.length!==torches.length||lights.length!==2)throw Error('actual existing torch assets expected')
  const data={frames:[],timings:[],target:[target.x,target.y,target.z],protected:[protectedTorch.x,protectedTorch.y,protectedTorch.z],matrices,sourceGainBytes:attr.array.byteLength,controls:[]}
  const facts=()=>JSON.stringify({player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],scenery:g.scenery.map(x=>[x.kind,x.x,x.y,x.z,x.r,x.h]),time:g.climate.state.time,rain:g.climate.state.rain,fieldTime:g.climate.fieldTime,seed:g.seed})
  const camera=(torch,angle=.65)=>{cam.position.set(torch.x+Math.cos(angle)*3.5,torch.y+2.0,torch.z+Math.sin(angle)*3.5);cam.lookAt(torch.x,torch.y+2.25,torch.z);cam.updateMatrixWorld(true)}
  const actualLight=torch=>lights.find(l=>Math.hypot(l.position.x-torch.x,l.position.z-torch.z)<.01)
  function lightState(){return lights.map(l=>({position:l.position.toArray(),intensity:l.intensity,range:l.distance,decay:l.decay,color:l.color.toArray()}))}
  function haloState(){return halos.map(o=>({position:o.position.toArray(),scale:o.scale.toArray(),opacity:o.material.opacity,shape:o.material.customProgramCacheKey()}))}
  const render=gl.render.bind(gl);let record=false,passes=[]
  gl.render=function(root,c){const target=gl.getRenderTarget()?.texture?.name??'screen',t=performance.now(),value=render(root,c);if(record){ctx.finish();passes.push({target,ms:performance.now()-t,calls:gl.info.render.calls,triangles:gl.info.render.triangles})}return value}
  function prepare(active,rebirth){
   pilot.usePilot(active)
   if(rebirth){smoke.reset();for(let i=0;i<180;i++)animate(2.1+i/60,1/60,cam)}
   animate(5.1,0,cam)
  }
  function capture(label,active,torch,rebirth=true,timing=false){
   prepare(active,rebirth);d.post.reset();for(let i=0;i<4;i++){d.render(s,cam);ctx.finish()}
   const samples=[]
   if(timing)for(let i=0;i<6;i++){passes=[];record=true;const t=performance.now();d.render(s,cam);ctx.finish();record=false;samples.push({total:performance.now()-t,passes,gl:ctx.getError()})}
   const rec=pilot.receipt,l=actualLight(torch)
   if(!l)throw Error('actual native selected point light unavailable')
   const row={label,active,camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],facts:facts(),weather:rec.weather,receipt:rec,attr:Array.from(attr.array),matrixUnchanged:matrices.every((n,i)=>mesh.instanceMatrix.array[i]===n),lights:lightState(),selectedIntensity:l.intensity,halos:haloState(),smoke:smoke.stats,resources:{...gl.info.memory},draws:samples,gl:ctx.getError(),png:gl.domElement.toDataURL('image/png')}
   data.frames.push(row);return row
  }
  function pair(label,torch,angle=.65){
   camera(torch,angle);const a=capture(label,false,torch),b=capture(label,true,torch)
   if(a.facts!==b.facts)throw Error('simulation changed between A/B')
   return [a,b]
  }
  function actualWeather(mode,offset){
   g.climate.set(mode);let time=g.time+offset,state
   for(let i=0;i<=240;i++){state=g.climate.update(time+i*.025,g.p.x,g.p.z,time+i*.025);if((mode==='clear'&&state.rain===0||mode==='storm'&&state.rain>.9&&state.flash<.001)&&i>120)break}
   if(mode==='clear'&&state.rain!==0||mode==='storm'&&(state.rain<.9||state.flash>=.001))throw Error('actual climate mode did not settle')
   return state
  }
  try{
   data.localStart={exposed:g.materialRegion.weatherAt(target),protected:g.materialRegion.weatherAt(protectedTorch),observer:g.climate.state.rain}
   if(data.localStart.exposed.rain<.65||data.localStart.protected.rain>.05)throw Error('actual native wet/dry source pair missing '+JSON.stringify(data.localStart))
   const wet=pair('wet-exposed',target)
   const protectedPair=pair('dry-protected',protectedTorch)
   data.controls.push({name:'camera-independent',wet:wet[1].receipt,protected:protectedPair[1].receipt})
   // Actual camera reorder returning to the authored source. No particle
   // rebirth during synchronized ABBA timing; only one gain varies.
   camera(target);prepare(false,true)
   for(const [i,active] of [false,true,true,false].entries())capture('timing-'+i,active,target,false,true)
   console.log('FLAME WEATHER wet and protected done')
   actualWeather('clear',10);pair('dry-exposed',target)
   console.log('FLAME WEATHER dry done')
   actualWeather('storm',25);pair('storm-exposed',target)
   // Additional angle around fuel anchor; instanceSlot remains stable.
   pair('storm-motion',target,1.8)
   // Current bridge handoff uses this actual presentation veil. The
   // source must return to its exact legacy gain throughout the transition.
   animate.connectionFog=.4;pair('bridge-neutral',target);animate.connectionFog=0
   const ownHalo=halos.find(o=>Math.abs(o.position.x-target.x)<.01&&Math.abs(o.position.z-target.z)<.01)
   ownHalo.visible=false;pair('hidden-source-neutral',target);ownHalo.visible=true
   const program=gl.properties.get(mesh.material).currentProgram,src=program?.fragmentShader&&ctx.getShaderSource(program.fragmentShader)
   if(!src?.includes('sourceEmissionGain'))throw Error('actual native source gain shader not compiled')
   data.compiled={fragmentBytes:src.length,program:program.id}
   data.finalGL=ctx.getError()
  }finally{pilot.usePilot(false);animate(5.1,0,cam);gl.render=render}
  return data
 })}catch(e){writeFileSync(join(out,'failure.json'),JSON.stringify({message:e.message,errors,network},null,2));throw e}
 for(const [i,f] of proof.frames.entries()){writeFileSync(join(out,`${i}-${f.label}-${f.active?'B':'A'}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
 writeFileSync(join(out,'proof.json'),JSON.stringify({proof,errors,network},null,2))
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(proof.finalGL,0)
 const rows=proof.frames,compare=label=>rows.filter(f=>f.label===label)
 for(const f of rows){assert.equal(f.gl,0);assert.ok(f.matrixUnchanged);assert.ok(f.smoke.sources<=3&&f.smoke.particles<=90&&f.smoke.drawCalls<=1&&f.smoke.droppedEffects===0&&f.smoke.droppedParticles===0);for(const [i,g]of f.attr.entries())assert.ok(i===f.receipt.instanceSlot?g>=.8&&g<=1:g===1)}
 for(const label of ['wet-exposed','dry-protected','dry-exposed','storm-exposed','storm-motion']){
  const [a,b]=compare(label)
  for(const k of ['camera','facts','halos','weather','resources'])assert.deepEqual(a[k],b[k],label+' '+k)
  assert.equal(a.receipt.instanceSlot,b.receipt.instanceSlot);assert.equal(a.receipt.gain,1)
  if(label==='dry-protected'||label==='dry-exposed')assert.equal(a.selectedIntensity,b.selectedIntensity)
  else{assert.ok(b.receipt.gain<1&&b.receipt.gain>=.8);assert.ok(Math.abs(b.selectedIntensity-a.selectedIntensity*b.receipt.gain)<1e-9)}
 }
 const cc=proof.controls[0];assert.deepEqual(cc.wet.weather,cc.protected.weather);assert.equal(cc.wet.instanceSlot,cc.protected.instanceSlot);assert.equal(cc.wet.gain,cc.protected.gain)
 assert.equal(compare('dry-exposed')[1].receipt.gain,1)
 for(const label of ['bridge-neutral','hidden-source-neutral']){const [a,b]=compare(label);assert.equal(a.receipt.gain,1);assert.equal(b.receipt.gain,1);assert.equal(a.selectedIntensity,b.selectedIntensity);assert.deepEqual(a.attr,b.attr);assert.deepEqual(a.halos,b.halos)}
 for(const f of rows.filter(x=>x.active&&x.label.includes('exposed')&&x.receipt.smoke.length))assert.ok(f.receipt.smoke.every(x=>Math.abs(x.gain-f.receipt.gain)<1e-9))
 console.log('FLAME WEATHER done',JSON.stringify({frames:rows.length,local:proof.localStart,compiled:proof.compiled,gains:rows.filter(f=>f.active).map(f=>[f.label,f.receipt.gain,f.selectedIntensity,f.smoke.particles])}))
}finally{await browser.close()}
