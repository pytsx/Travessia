// Native matched A/B within the actual campaign scene. Only A opts into
// legacy wood; B is the ordinary default. The approved directional canopy,
// materials, renderer, real sun/moon, wind and world remain shared.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.WOOD_PROOF_DIR??'dist/rounded-wood-resource-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts=[]
try{for(const chapter of [5])for(const [replica,mode] of ['A','B','B','A'].entries()){
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{
  const raf=requestAnimationFrame.bind(window)
  const install=gl=>{
   if(window.woodResourceTrace)return
   const geometries=new Map(),targets=new Map(),materialTextures=new Map()
   const owner=o=>o?.userData?.campaignTree?`tree:${o.name||JSON.stringify(o.userData.campaignTree)}`:`${o?.type??'unknown'}:${o?.name??''}:${o?.geometry?.type??''}`
   const add=(map,key,value)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(value)}
   const tex=(t,label)=>{if(!t?.isTexture)return;add(materialTextures,t,label)}
   const material=(m,label)=>{if(!m)return;for(const [k,t] of Object.entries(m)){if(t?.isTexture)tex(t,label+':'+m.type+':'+k)};for(const [k,u] of Object.entries(m.uniforms??{})){if(u?.value?.isTexture)tex(u.value,label+':uniform:'+k)}}
   const target=t=>{if(!t)return;const name=t.texture?.name||`${t.width}x${t.height}/${t.samples}`;add(targets,t,name);tex(t.texture,'target:'+name);tex(t.depthTexture,'depth:'+name);for(const q of t.textures??[])tex(q,'attachment:'+name)}
   const before={...gl.info.memory},draw=gl.renderBufferDirect,set=gl.setRenderTarget
   gl.renderBufferDirect=function(camera,scene,geometry,m,object,group){const label=owner(object);if(!geometries.has(geometry))geometry.addEventListener('dispose',()=>geometries.delete(geometry));add(geometries,geometry,label);material(m,label);return draw.call(this,camera,scene,geometry,m,object,group)}
   gl.setRenderTarget=function(t,...args){target(t);return set.call(this,t,...args)}
   window.woodResourceTrace={before,frames:0,snapshot(scene){
    scene?.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material])material(m,owner(o))})
    const textures=new Map()
    for(const [t,labels] of materialTextures){if(!gl.properties.has(t))continue;const handle=gl.properties.get(t).__webglTexture;if(!handle)continue;if(!textures.has(handle))textures.set(handle,new Set());const img=t.image??{};for(const l of labels)textures.get(handle).add(`${l}|${t.name}|${img.width??0}x${img.height??0}|${t.format}/${t.type}`)}
    const geo=[...geometries].map(([g,labels])=>({owners:[...labels].sort(),type:g.type,position:g.attributes.position?.count,index:g.index?.count,attrs:Object.keys(g.attributes).sort()}))
    const nativeTextures=[...textures.values()].map(v=>[...v].sort())
    return {before,frameCount:this.frames,readyAt:this.readyAt,memory:{...gl.info.memory},geometry:geo.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),textures:nativeTextures.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))}
   }}
  }
  window.requestAnimationFrame=fn=>raf(function tick(t){
   if(window.woodFrozen){raf(tick);return}
   const early=window.lab?.view?.display?.gl;if(early)install(early)
   fn(t)
   const gl=window.lab?.view?.display?.gl;if(gl)install(gl)
   if(window.woodResourceTrace)window.woodResourceTrace.frames++
   if(window.woodFreezeOnPlayable&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){window.woodFrozen=true;window.woodResourceTrace.readyAt={time:window.lab.game.time,memory:{...gl.info.memory}}}
  });Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
 })
 const url=new URL(pathToFileURL(resolve('dist/test-index.html')));url.search='proceduralWood='+(mode==='A'?'legacy':'rounded')+'&proceduralBarkMaterial=original';await p.goto(url.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.woodFreezeOnPlayable=true;void lab.begin(data)},{...fresh('Prova tronco',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))})
 await p.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden&&window.woodFrozen,chapter)
 console.log('Native loaded',chapter,mode,replica)
 const setup=await p.evaluate(()=>{
  window.woodFrozen=true
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,ctx=gl.getContext(),rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.postprocessing||!d.post)throw Error('HDR required')
  const tree=g.scenery.find(o=>(o.kind==='tree'||o.kind==='cypress')&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001)
  if(!tree)throw Error('authored tree missing')
  const {x,y,z,h,r}=tree,roster=()=>JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h,o.spin,g.obstacles.includes(o)])),original=roster()
  const arrays=new Set(),meshes=[],props=[];s.traverse(o=>{if(!o.userData.campaignTree)return;meshes.push(o);for(const a of [o.instanceMatrix,o.geometry.index,...Object.values(o.geometry.attributes)])if(a?.array)arrays.add(a.array);if(o.userData.campaignTree.kind==='wood'&&!o.userData.campaignTree.shadow)props.push([o.name,o.geometry.getAttribute('position').count,o.geometry.index.count])})
  let mainCalls=0,mainTriangles=0;const render=gl.render;gl.info.autoReset=false;gl.render=function(root,eye){const target=root===s&&gl.getRenderTarget()?.texture?.name==='Linear HDR',before=gl.info.render.calls,triangles=gl.info.render.triangles,result=render.call(this,root,eye);if(target){mainCalls=gl.info.render.calls-before;mainTriangles=gl.info.render.triangles-triangles}return result}
  const baseHour=g.field.spec.hour??9,period=g.field.spec.daySeconds??360;let lastPhase=0
  g.climate.set('clear')
  const pixel=new Uint8Array(4)
  window.drawWood=({hour,angle,rad,height,look,wind,shot})=>{
   let phase=((hour-baseHour+24)%24)*period/24;while(phase<lastPhase)phase+=period;lastPhase=phase;const weather=g.climate.update(phase)
   if(Math.abs(weather.hour-hour)>1e-7||weather.rain!==0)throw Error('actual solar time')
   g.environment.update(60,0);const a=angle*Math.PI/180,px=x+Math.cos(a)*rad,pz=z+Math.sin(a)*rad
   cam.fov=65;cam.updateProjectionMatrix();cam.position.set(px,height<0?g.field.height(px,pz)-height:y+height*h,pz);cam.lookAt(x,y+h*look,z);cam.updateMatrixWorld(true)
   weather.windTravel=wind;v.age=wind;v.animateLevel(wind,0,cam);rig.invalidate();d.post.reset();gl.info.reset();mainCalls=mainTriangles=0
   const start=performance.now();d.render(s,cam);ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel);const ms=performance.now()-start
   const info={hour,angle,rad,height,look,wind,ms,calls:gl.info.render.calls,triangles:gl.info.render.triangles,mainCalls,mainTriangles,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures,camera:[...cam.position,...cam.quaternion,cam.fov],windStrength:weather.wind,direct:rig.sun.intensity,ambient:rig.hemisphere.intensity,gl:ctx.getError(),unchanged:roster()===original}
   if(shot)info.png=gl.domElement.toDataURL('image/png')
   return info
  }
  return {startup:woodResourceTrace.snapshot(s),tree:[x,y,z,h,r,tree.spin],roster:original,bytes:[...arrays].reduce((sum,a)=>sum+a.byteLength,0),meshes:meshes.length,sectors:meshes.filter(o=>o.userData.campaignTree.sector!=null).length,props}
 })
 assert.equal(setup.sectors,8);const frames=[]
 // Same under-trunk and branch-level orbit, both real solar endpoints.
 const poses=[{name:'day-trunk',hour:12,angle:142,rad:2.7,height:-1.65,look:.43,wind:6,shot:true},{name:'day-fork',hour:12,angle:142,rad:4.8,height:.42,look:.62,wind:6,shot:true},{name:'day-fork-wind',hour:12,angle:142,rad:4.8,height:.42,look:.62,wind:7.2,shot:true},{name:'night-trunk',hour:0,angle:142,rad:2.7,height:-1.65,look:.43,wind:6,shot:true},{name:'night-fork',hour:0,angle:142,rad:4.8,height:.42,look:.62,wind:7.2,shot:true}]
 // Three representative matched poses are sufficient for the resource
 // diagnostic; the original full 11-pose strict test remains unchanged.
 poses.splice(1,2);poses.splice(2,1)
 poses.push({name:'orbit-260',hour:12,angle:260,rad:5.8,height:.38,look:.61,wind:8.6,shot:false})
 // Warm native renderer before receipts. Keep each real scene frame a
 // bounded evaluate, rather than one long screenshot encoding task.
 await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0]);await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0])
 for(const pose of poses){const row=await p.evaluate(pose=>drawWood(pose),pose);if(row.png){writeFileSync(join(out,`${chapter}-${mode}-${replica}-${pose.name}.png`),Buffer.from(row.png.split(',')[1],'base64'));delete row.png}assert.ok(row.mainCalls>0&&row.unchanged);assert.equal(row.gl,0);const resources=await p.evaluate(()=>woodResourceTrace.snapshot(lab.view.scene));frames.push({name:pose.name,...row,resources});console.log('Native row',chapter,mode,pose.name,row.mainCalls,row.mainTriangles,row.ms)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);receipts.push({chapter,mode,replica,setup,frames});writeFileSync(join(out,'proof.json'),JSON.stringify(receipts,null,2));await p.close()
 }
 // Diagnostic ABBA: all original strict resource/camera/budget checks
 // remain; report all four independent receipts before a failure.
 for(const pair of [[0,1],[3,2],[0,3],[1,2]]){const a=receipts[pair[0]],b=receipts[pair[1]]
  for(const k of ['tree','roster','meshes','sectors'])assert.deepEqual(a.setup[k],b.setup[k],k)
  assert.equal(a.setup.startup.readyAt.time,b.setup.startup.readyAt.time,'same first playable simulation time')
  assert.ok(b.setup.bytes<=a.setup.bytes*1.20,'bounded native geometry arrays')
  for(const [i,x] of a.frames.entries()){const y=b.frames[i];for(const k of ['name','hour','camera','windStrength','direct','ambient','textures','geometries'])assert.deepEqual(y[k],x[k],k);assert.equal(y.mainCalls,x.mainCalls);assert.equal(y.calls,x.calls);assert.ok(y.mainTriangles<=x.mainTriangles*1.10);assert.ok(y.triangles<=x.triangles*1.10)}
 }
 console.log('Native Jardim independent ABBA resource diagnostic PASS')
}finally{await browser.close()}
