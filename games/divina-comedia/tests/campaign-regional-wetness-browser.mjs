// Real normal campaign scene, actual physics/weather state and existing
// renderer. Instrumented A/B freezes the authoritative scene and changes
// only the optional optical moisture uniform for an exact scalar control.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/regional-wetness-proof/native');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:940,height:620},offline:true}),errors=[],network=[]
 p.setDefaultTimeout(180000);p.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message)});p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 const auditOnly=process.argv.includes('--audit-only')
 const data={...fresh('Solo local'),origin:'fire',difficulty:.57,seeds:{0:1024,1:1025}}
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1}))
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.wetFixtureFrozen)raf(tick);else fn(t)})
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
 },{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
 assert.equal(new URL(p.url()).search,'')
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.evaluate(()=>Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false}))
 await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await p.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden);await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game.mode==='play')
 const results=await p.evaluate(auditOnly=>{
  window.wetFixtureFrozen=true
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  // Actual continuous automatic front from the reviewed campaign seed 1024.
  g.time=205;g.climate.update(205,g.p.x,g.p.z,205)
  // Actual authored solar advance, not a light override; the same regional
  // automatic front remains authoritative while noon makes soil legible.
  g.climate.advance();g.climate.advance()
  const startZ=g.p.z
  for(let i=0;i<120;i++)g.tick(1/60)
  for(let i=0;i<600;i++)g.tick(1/60,{z:1})
  if(!(startZ-g.p.z>35&&g.climate.state.rain<.005&&g.p.hp===100))throw Error('Expected actual safe KCC wet-to-dry walk')
  const store=g.materialState.moisture,initialStore=JSON.stringify(store.checkpoint()),
    initialProps=JSON.stringify(g.environment.snapshot()),clock=g.climate.fieldTime
  const cells=[{x:-5,z:45,moisture:store.moistureAt(-5,45)},{x:5,z:5,moisture:store.moistureAt(5,5)}]
  if(!(cells[0].moisture>cells[1].moisture+.3))throw Error('Expected simultaneous natural wet and dry cells '+JSON.stringify(cells))
  const terrain=[],materials=new Set()
  s.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m?.name==='Procedural terrain · mineral layers')){terrain.push(o);for(const m of [o.material].flat())materials.add(m)}})
  if(!materials.size)throw Error('Native procedural terrain expected')
  const programs=[]
  for(const m of materials){
   const shader={uniforms:{},vertexShader:'#include <common>\n#include <worldpos_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <lights_fragment_begin>\n#include <opaque_fragment>'}
   m.onBeforeCompile(shader,gl)
   const u=shader.uniforms
   if(u.terrainMoistureGrid)programs.push(u)
  }
  if(!programs.length)throw Error('No native regional wetness uniforms')
  const grid=programs[0].terrainMoistureGrid.value
  if(programs.some(u=>u.terrainMoistureGrid.value!==grid))throw Error('Duplicate moisture texture')
  const facts=()=>JSON.stringify({state:store.checkpoint(),props:g.environment.snapshot(),time:g.time,weather:g.climate.state,
   p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],field:clock})
  const before=facts(),frames=[],targets=new Set(),setTarget=gl.setRenderTarget.bind(gl)
  gl.setRenderTarget=(t,...args)=>{if(t?.texture?.name)targets.add(t.texture.name);return setTarget(t,...args)}
  // Measure actual native draw submissions, not gl.info of the last full-screen
  // postprocess quad. Per-call deltas are the same authority used by the engine
  // diagnostics. Restrict equality to main terrain; mirror is cadence-driven.
  const terrainSet=new Set(terrain),raw=gl.renderBufferDirect
  let counts=null
  gl.renderBufferDirect=function(camera,scene,geometry,material,object,group){
   const before=gl.info.render.calls,tri=gl.info.render.triangles
   const result=raw.apply(this,arguments)
   if(counts&&terrainSet.has(object)){
    const key=gl.getRenderTarget()?.texture?.name??'screen',calls=gl.info.render.calls-before,triangles=gl.info.render.triangles-tri
    const row=counts[key]??={calls:0,triangles:0};row.calls+=calls;row.triangles+=triangles
   }
   return result
  }
  const setCamera=({x,z,y,tx,tz,ty})=>{cam.position.set(x,g.field.height(x,z)+y,z);cam.lookAt(tx,g.field.height(tx,tz)+ty,tz);cam.updateMatrixWorld(true)}
  const capture=(label,regional)=>{
   for(const u of programs){u.terrainMoistureEnabled.value=regional?1:0;u.terrainWetness.value=g.environment.wet}
   const moving=label.startsWith('motion-')
   if(!moving){rig.invalidate();d.post?.reset()}targets.clear()
   const stats=[],groundDraws=[]
   for(let i=0;i<(moving?1:4);i++){counts={};const t=performance.now();d.render(s,cam);gl.getContext().finish();stats.push(performance.now()-t);groundDraws.push(counts);counts=null}
   const projected=cells.map(c=>{const q=cam.position.clone().set(c.x,g.field.height(c.x,c.z)+.05,c.z).project(cam);return {x:(q.x*.5+.5)*gl.domElement.width,y:(.5-q.y*.5)*gl.domElement.height,z:q.z}})
   frames.push({label,regional,camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],scalar:g.environment.wet,cells,projected,targets:[...targets],
     groundDraws,textures:gl.info.memory.textures,frameMs:stats[moving?0:1],width:gl.domElement.width,height:gl.domElement.height,
     grid:[grid.image.width,grid.image.height,grid.image.data.byteLength,grid.version],worldUnchanged:before===facts(),gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
  }
  // Real terrain in one view; higher test camera shows the natural front, and
  // normal eye-level view exposes the material under the player's gaze.
  const views=[
   ['wide',{x:0,z:24,y:40,tx:0,tz:24,ty:0}],
   ['ground',{x:-10,z:24,y:4,tx:-3,tz:42,ty:0}],
   ['wet-near',{x:-12,z:47,y:2.1,tx:-8,tz:42,ty:0}],
   ['dry-near',{x:-12,z:7,y:2.1,tx:-8,tz:2,ty:0}],
  ]
  try{
   for(const [label,position] of views.filter(([label])=>!auditOnly||label.endsWith('-near'))){
    setCamera(position);v.animateLevel(v.age,0,cam)
    // Warm the actual mirror at this camera before both arms, then sample a
    // complete 4-frame reflection/exposure period at quality 1 (dry weather).
    d.render(s,cam);d.render(s,cam)
    capture(label+'-scalar',false);capture(label+'-regional',true)
   }
   // Real rendered camera motion over the same unmodified world: short silent
   // visual traversal, no simulation writes or synthetic scene.
   if(!auditOnly)for(let i=0;i<12;i++){const t=i/11;setCamera({x:-12,z:9+30*t,y:2.2,tx:-8,tz:14+30*t,ty:0});v.animateLevel(v.age,0,cam);capture('motion-'+String(i).padStart(2,'0'),true)}
  }finally{gl.setRenderTarget=setTarget;gl.renderBufferDirect=raw;for(const u of programs)u.terrainMoistureEnabled.value=1}
  return {frames,physicalUnchanged:initialStore===JSON.stringify(store.checkpoint()),propsUnchanged:initialProps===JSON.stringify(g.environment.snapshot()),clock,walkDistance:startZ-g.p.z,currentRain:g.climate.state.rain,currentFog:g.climate.state.fog,cellCount:store.stats.resident,programs:programs.length,terrainMeshes:terrain.length}
 },auditOnly)
 for(const f of results.frames){writeFileSync(join(out,f.label+'.png'),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.ok(f.worldUnchanged&&f.gl===0)}
 assert.ok(results.physicalUnchanged&&results.propsUnchanged);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(join(out,'receipt.json'),JSON.stringify({results,errors,network},null,2))
 const pairs=results.frames.filter(f=>!f.label.startsWith('motion-'))
 for(let i=0;i<pairs.length;i+=2){
  const a=pairs[i],b=pairs[i+1]
  for(const k of ['camera','scalar','cells','projected','textures','grid'])assert.deepEqual(a[k],b[k],k)
  // Existing HDR ping-pong alternates A/B storage names every frame. Both
  // exact targets and ordered pass families must still be identical.
  const family=t=>t.replace(/^(Exposure|History) [AB]$/,'$1')
  assert.deepEqual(a.targets.slice().sort(),b.targets.slice().sort())
  assert.deepEqual(a.targets.filter(t=>t!=='Water reflection').map(family),b.targets.filter(t=>t!=='Water reflection').map(family))
  // Main terrain submissions are identical across all four native frames;
  // no new terrain draw/triangle count or pass from regional sampling.
  const main=f=>f.groundDraws.map(row=>row['Linear HDR']??{calls:0,triangles:0})
  assert.ok(main(a).every(r=>r.calls>0));assert.deepEqual(main(a),main(b))
 }
 console.log('Actual normal same-frame regional ground proof',JSON.stringify({clock:results.clock,cellCount:results.cellCount,programs:results.programs,terrainMeshes:results.terrainMeshes,frames:pairs}))
}finally{await browser.close()}
