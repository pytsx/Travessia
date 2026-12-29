// Actual normal Selva campaign, one camera/seed, authoritative climate clock.
// Match the old and new recipe through real clear/storm sunrise, day, sunset
// and night. The test-only hook disables just the fog radiance option in the same live scene.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.FOG_PROOF_DIR??'dist/fog-radiance-proof');mkdirSync(out,{recursive:true})
const cloudDetail=Number(process.env.FOG_CLOUD_DETAIL??1);assert.ok([0,1,2,3].includes(cloudDetail))
const short=process.env.FOG_PROOF_SHORT==='1'
const data={...fresh('Atmosfera real'),seeds:{0:234890}},lum=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true}),errors=[],network=[]
 p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k,cloudDetail})=>{
  if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail}))}
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.fogProofFrozen)raf(tick);else fn(t)})
  document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
 },{data,k:key(data.name,false),cloudDetail})
 const url=new URL(pathToFileURL(resolve('dist/test-index.html')))
 await p.goto(url.href);await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden);await p.keyboard.press('Space')
 await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 const frames=await p.evaluate(short=>{
  window.fogProofFrozen=true
  const g=lab.game,v=lab.view,d=v.display,s=v.scene,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight,sky=s.getObjectByName('Firmamento').material.uniforms
  if(g.data.free||!d.post)throw Error('Expected ordinary campaign HDR')
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const x=g.field.path(30),z=30,h=g.field.height(x,z)+1.72
  cam.position.set(x,h,z);cam.fov=73;cam.updateProjectionMatrix();cam.lookAt(x,h,z-12);cam.updateMatrixWorld(true);v.age=3.1
  const inventory=()=>{const geometries=new Set(),materials=new Set();let meshes=0,vertices=0;s.traverse(o=>{if(o.isMesh){meshes++;if(o.geometry)geometries.add(o.geometry);for(const m of [o.material].flat())if(m)materials.add(m)}});for(const geo of geometries)vertices+=geo.attributes.position?.count??0;return [meshes,geometries.size,materials.size,vertices]}
  const pointLights=()=>{const a=[];s.traverse(o=>{if(o.isPointLight)a.push([o.color.getHex(),o.intensity,o.distance,...o.position])});return a}
  const facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.time,g.data.kills,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts()
  const fill=s.children.find(o=>o.isDirectionalLight&&o!==rig.sun),originalTarget=gl.setRenderTarget,originalRender=gl.render,targets=new Set(),rows=[]
  let renderCalls=0,drawsAll=0,trianglesAll=0,targetDraws={}
  gl.render=function(...args){const name=this.getRenderTarget()?.texture?.name??'screen';const r=originalRender.apply(this,args),counts=targetDraws[name]??={renders:0,draws:0,triangles:0};counts.renders++;counts.draws+=this.info.render.calls;counts.triangles+=this.info.render.triangles;renderCalls++;drawsAll+=this.info.render.calls;trianglesAll+=this.info.render.triangles;return r}
  gl.setRenderTarget=function(t,...args){if(t?.texture?.name)targets.add(t.texture.name);return originalTarget.call(this,t,...args)}
  const update=t=>g.climate.update(t,g.p.x,g.p.z,g.weatherEpoch+t)
  const capture=(period,label,w,direction='forward')=>{
   const yaw=direction==='forward'?0:.58
   cam.lookAt(x+Math.sin(yaw)*12,h,z-Math.cos(yaw)*12);cam.updateMatrixWorld(true)
   g.environment.update(60,w.rain)
   // Warm the exact shared scene once. Measure both modes on the same
   // authoritative clock and camera. A/B order alternates to expose any
   // accidental dependence on renderer history or material allocation.
   const order=rows.length%4===0?['original','candidate']:['candidate','original']
   window.__fogRadianceOriginal=order[0]==='original';v.animateLevel(v.age,0,cam);d.render(s,cam)
   const pair=[]
   for(const mode of order){
    window.__fogRadianceOriginal=mode==='original'
    v.animateLevel(v.age,0,cam);rig.invalidate();d.post.reset();targets.clear();renderCalls=drawsAll=trianglesAll=0;targetDraws={}
    for(let i=0;i<4;i++)d.render(s,cam)
    gl.getContext().finish()
    pair.push({mode,period,label,direction,inventory:inventory(),time:w.time,hour:w.hour,day:w.day,weather:[w.rain,w.fog,w.storm,w.flash],camera:[...cam.position,...cam.quaternion,cam.fov],sameWorld:before===facts(),fog:s.fog.color.toArray(),density:s.fog.density,direct:rig.sun.intensity,ambient:rig.hemisphere.intensity,fill:fill.intensity,water:sky.waterLight.value,glow:sky.glow.value.toArray(),pole:sky.pole.value.toArray(),horizon:sky.horizon.value.toArray(),dir:sky.starDir.value.toArray(),shaft:rig.uniforms.solarTint.value.toArray(),pointLights:pointLights(),targets:[...targets].sort(),textures:gl.info.memory.textures,geometries:gl.info.memory.geometries,draws:gl.info.render.calls,triangles:gl.info.render.triangles,renderCalls,drawsAll,trianglesAll,targetDraws:structuredClone(targetDraws),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
   }
   // The raw direct-rendering control is separate from HDR exposure. Pair
   // both modes while postprocessing is absent, then restore it once.
   if(period==='dawn'&&label==='clear'&&direction==='forward'){
    d.setPostprocessing(false)
    for(const f of pair){window.__fogRadianceOriginal=f.mode==='original';v.animateLevel(v.age,0,cam);rig.invalidate();d.render(s,cam);gl.getContext().finish();f.directPng=gl.domElement.toDataURL('image/png')}
    d.setPostprocessing(true)
   }
   rows.push(...pair)
  }
  const compact=short&&lab.settings.cloudDetail===0
  try{for(const [period,time] of (short?[['night',75],['dawn',562.5],['dusk',1387.5]]:[['night',75],['dawn',562.5],['day',975],['dusk',1387.5]])){
   g.climate.set('clear');const dry=update(time);capture(period,'clear',dry);if(!compact&&['dawn','dusk'].includes(period))capture(period,'clear',dry,'side')
   if(short&&(compact||period==='night'))continue
   g.climate.set('storm');let wet;for(let t=time+3;t<time+18;t+=.025){const w=update(t);if(w.storm>.99&&w.flash<.001){wet=w;break}}
   if(!wet)throw Error('Expected authoritative calm storm')
   capture(period,'storm',wet)
  }}finally{delete window.__fogRadianceOriginal;gl.setRenderTarget=originalTarget;gl.render=originalRender}
  return rows
 },short)
 for(const f of frames){writeFileSync(join(out,`${f.mode}-${f.period}-${f.label}-${f.direction}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;if(f.directPng){writeFileSync(join(out,`${f.mode}-${f.period}-${f.label}-${f.direction}-direct.png`),Buffer.from(f.directPng.split(',')[1],'base64'));delete f.directPng}assert.ok(f.sameWorld&&f.gl===0)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 for(const mode of ['original','candidate'])results.push({mode,cloudDetail,frames:frames.filter(f=>f.mode===mode),errors,network})
 writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2))
 await p.close()
 const [a,b]=results.map(r=>r.frames)
 for(let i=0;i<a.length;i++){
  const old=a[i],next=b[i]
  for(const k of ['period','label','direction','time','hour','day','weather','camera','density','direct','ambient','fill','water','glow','dir','shaft','pointLights','inventory','draws','triangles','textures','geometries'])assert.deepEqual(next[k],old[k],k)
  // Existing planar captures have an independent frame cadence. Compare
  // every other target and its actual accumulated draws; a reused Water
  // reflection is not an additional/new fog pass.
  const stripReflection=value=>Object.fromEntries(Object.entries(value).filter(([k])=>k!=='Water reflection'))
  assert.deepEqual(next.targets.filter(k=>k!=='Water reflection'),old.targets.filter(k=>k!=='Water reflection'))
  assert.deepEqual(stripReflection(next.targetDraws),stripReflection(old.targetDraws))
  if(next.targets.includes('Water reflection')===old.targets.includes('Water reflection'))
   for(const k of ['renderCalls','drawsAll','trianglesAll','targetDraws'])assert.deepEqual(next[k],old[k],k)
  if(['night','day'].includes(next.period)){for(const k of ['fog','pole','horizon'])assert.deepEqual(next[k],old[k],k)}
  else assert.ok(lum(next.fog)<lum(old.fog)*.70,`${next.period} ${next.label} luminance`)
 }
 for(const key of ['renderCalls','drawsAll','trianglesAll'])assert.equal(a.reduce((sum,f)=>sum+f[key],0),b.reduce((sum,f)=>sum+f[key],0),'aggregate independent reflection cadence '+key)
 console.log('Native atmospheric fog radiance same-scene A/B PASS',a.length,'pairs, cloud tier',cloudDetail)
}finally{await browser.close()}
