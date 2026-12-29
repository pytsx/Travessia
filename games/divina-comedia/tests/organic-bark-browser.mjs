// Native A/B/C within same real campaign. A is rounded baseline, B changes
// only geometry; C is plated with the procedural bark material. No substitute
// trees, camera trick, lighting change or laboratory.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
// Default runs the full 36-frame real campaign proof. Recheck preserves
// the full reference and only reruns the affected tree after a topology
// correction; motion records actual matched frames, never interpolation.
const recheck=process.env.BARK_RECHECK==='1',motion=process.env.BARK_MOTION==='1'
if(recheck&&motion)throw Error('Choose one native proof mode')
const chapters=process.env.BARK_CHAPTERS?.split(',').map(Number)??[0]
const modes=process.env.BARK_MODE==='A'?['A']:process.env.BARK_MODE==='B'?['B']:['A','B']
const reference=recheck?JSON.parse(readFileSync(resolve(process.env.BARK_REFERENCE??'dist/procedural-bark-proof/proof.json'),'utf8')):null
const out=resolve(process.env.BARK_PROOF_DIR??(recheck?'dist/procedural-bark-recheck':motion?'dist/procedural-bark-motion':'dist/procedural-bark-proof'));mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts=[]
try{for(const chapter of chapters)for(const mode of modes){
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>{errors.push(e.message);console.error('Page error',e.message)});p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text())){errors.push(m.text());console.error('Browser error',m.text())}});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.woodFrozen){raf(tick);return}fn(t);if(window.woodFreezeOnPlayable&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){window.woodFrozen=true;window.woodReadyTime=window.lab.game.time}});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 const url=new URL(pathToFileURL(resolve(mode==='A'?'dist/organic-ab/baseline.html':'dist/test-index.html')));url.search='proceduralWood='+(mode==='A'?'plated':'weathered');const loadStart=performance.now();await p.goto(url.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.woodFreezeOnPlayable=true;void lab.begin(data)},{...fresh('Prova tronco',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))})
 try{await p.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden&&window.woodFrozen,chapter,{polling:50})}catch(error){const state=await Promise.race([p.evaluate(()=>({chapter:window.lab?.game?.i,mode:window.lab?.game?.mode,time:window.lab?.game?.time,loading:document.querySelector('#loading')?.hidden,frozen:window.woodFrozen,readyTime:window.woodReadyTime})).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);console.error('Native readiness failure',state,errors);throw error}
 const loadingMs=performance.now()-loadStart;console.log('Native loaded',chapter,mode,loadingMs)
 if(!await p.evaluate(()=>!!lab.view?.animateLevel)){console.log('Missing scene',await p.locator('body').innerText(),errors);throw Error('Native scene build failed')}
 const setup=await p.evaluate(()=>{
  window.woodFrozen=true
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,ctx=gl.getContext(),rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.postprocessing||!d.post)throw Error('HDR required')
  const tree=g.scenery.find(o=>(o.kind==='tree'||o.kind==='cypress')&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001)
  if(!tree)throw Error('authored tree missing')
  const {x,y,z,h,r}=tree,roster=()=>JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h,o.spin,g.obstacles.includes(o)])),original=roster()
  const arrays=new Set(),meshes=[],props=[],textures=new Map(),barkMaps=new Set();s.traverse(o=>{if(!o.userData.campaignTree)return;meshes.push(o);for(const [kind,tex] of Object.entries(o.material??{}))if(tex?.isTexture){textures.set(tex, {kind,width:tex.image?.width,height:tex.image?.height});if(o.userData.campaignTree.kind==='wood'&&o.material.name==='PBR / forest-bark')barkMaps.add(tex)}for(const a of [o.instanceMatrix,o.geometry.index,...Object.values(o.geometry.attributes)])if(a?.array)arrays.add(a.array);if(o.userData.campaignTree.kind==='wood'&&!o.userData.campaignTree.shadow)props.push([o.name,o.geometry.getAttribute('position').count,o.geometry.index.count])})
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
  return {readyTime:woodReadyTime,materialTextures:[...textures.values()],barkMaps:barkMaps.size,tree:[x,y,z,h,r,tree.spin],roster:original,bytes:[...arrays].reduce((sum,a)=>sum+a.byteLength,0),meshes:meshes.length,sectors:meshes.filter(o=>o.userData.campaignTree.sector!=null).length,props}
 })
 assert.equal(setup.sectors,8);const frames=[]
 // Same under-trunk and branch-level orbit, both real solar endpoints.
 const standard=[{name:'day-close',hour:12,angle:142,rad:1.8,height:-1.65,look:.20,wind:6,shot:true},{name:'day-orbit',hour:12,angle:230,rad:2.4,height:-1.65,look:.24,wind:6,shot:true},{name:'fork-low',hour:12,angle:142,rad:3.4,height:.30,look:.38,wind:6,shot:true},{name:'fork-high',hour:12,angle:230,rad:4.0,height:.45,look:.50,wind:6,shot:true}]
 const poses=motion?Array.from({length:24},(_,i)=>{
  const t=i/23
  return {name:'motion-'+String(i).padStart(2,'0'),hour:12,angle:142+88*t,rad:1.8+.6*t,height:-1.65,look:.20+.04*t,wind:6+2.4*t,shot:true}
 }):standard
 // Warm native renderer before receipts. Keep each real scene frame a
 // bounded evaluate, rather than one long screenshot encoding task.
 await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0]);await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0])
 for(const pose of poses){const row=await p.evaluate(pose=>drawWood(pose),pose);if(row.png){writeFileSync(join(out,`${chapter}-${mode}-${pose.name}.png`),Buffer.from(row.png.split(',')[1],'base64'));delete row.png}assert.ok(row.mainCalls>0&&row.unchanged);assert.equal(row.gl,0);frames.push({name:pose.name,...row});console.log('Native row',chapter,mode,pose.name,row.mainCalls,row.mainTriangles,row.ms)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);receipts.push({chapter,mode,loadingMs,setup,frames});writeFileSync(join(out,'proof.json'),JSON.stringify(receipts,null,2));await p.close()
 }
 for(const chapter of chapters){
  const a=(reference??receipts).find(r=>r.chapter===chapter&&r.mode==='A');if(!a)continue
  for(const b of receipts.filter(r=>r.chapter===chapter&&r.mode!=='A')){
   for(const k of ['readyTime','tree','roster','meshes','sectors'])assert.deepEqual(a.setup[k],b.setup[k],k)
   assert.ok(b.setup.bytes<=a.setup.bytes*1.30,'bounded shared geometry arrays')
   assert.ok(b.setup.barkMaps<=9,'bounded shared PBR textures')
   for(const [i,x] of a.frames.entries()){
    const y=b.frames[i]
    for(const k of ['name','hour','camera','windStrength','direct','ambient','geometries'])assert.deepEqual(y[k],x[k],k)
    assert.ok(y.textures<=x.textures+6,'only shared material textures')
    assert.equal(y.mainCalls,x.mainCalls);assert.equal(y.calls,x.calls)
    assert.ok(y.mainTriangles<=x.mainTriangles*1.10);assert.ok(y.triangles<=x.triangles*1.10)
   }
   console.log('Exact paired native bark budget',chapter,b.mode,{loadingMs:[a.loadingMs,b.loadingMs],bytes:[a.setup.bytes,b.setup.bytes],triangles:Math.max(...b.frames.map((r,i)=>r.mainTriangles/a.frames[i].mainTriangles-1)),totalTriangles:Math.max(...b.frames.map((r,i)=>r.triangles/a.frames[i].triangles-1)),textures:b.setup.materialTextures})
  }
 }
 console.log('Native organic bark matched real campaign A/B PASS')
}finally{await browser.close()}
