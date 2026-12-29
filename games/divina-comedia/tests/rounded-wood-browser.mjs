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
const out=resolve(process.env.WOOD_PROOF_DIR??'dist/rounded-wood-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts=[]
try{for(const chapter of [0,5])for(const mode of ['A','B']){
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.woodFrozen){raf(tick);return}fn(t);if(window.woodFreezeOnPlayable&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){window.woodFrozen=true;window.woodReadyTime=window.lab.game.time}});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 const url=new URL(pathToFileURL(resolve('dist/test-index.html')));url.search='proceduralWood='+(mode==='A'?'legacy':'rounded')+'&proceduralBarkMaterial=original';await p.goto(url.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.woodFreezeOnPlayable=true;void lab.begin(data)},{...fresh('Prova tronco',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))})
 try{await p.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden&&window.woodFrozen,chapter,{polling:50})}catch(error){const state=await Promise.race([p.evaluate(()=>({chapter:window.lab?.game?.i,mode:window.lab?.game?.mode,time:window.lab?.game?.time,loading:document.querySelector('#loading')?.hidden,frozen:window.woodFrozen,readyTime:window.woodReadyTime})).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);console.error('Native readiness failure',state,errors);throw error}
 console.log('Native loaded',chapter,mode)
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
  return {readyTime:woodReadyTime,tree:[x,y,z,h,r,tree.spin],roster:original,bytes:[...arrays].reduce((sum,a)=>sum+a.byteLength,0),meshes:meshes.length,sectors:meshes.filter(o=>o.userData.campaignTree.sector!=null).length,props}
 })
 assert.equal(setup.sectors,8);const frames=[]
 // Same under-trunk and branch-level orbit, both real solar endpoints.
 const poses=[{name:'day-trunk',hour:12,angle:142,rad:2.7,height:-1.65,look:.43,wind:6,shot:true},{name:'day-fork',hour:12,angle:142,rad:4.8,height:.42,look:.62,wind:6,shot:true},{name:'day-fork-wind',hour:12,angle:142,rad:4.8,height:.42,look:.62,wind:7.2,shot:true},{name:'night-trunk',hour:0,angle:142,rad:2.7,height:-1.65,look:.43,wind:6,shot:true},{name:'night-fork',hour:0,angle:142,rad:4.8,height:.42,look:.62,wind:7.2,shot:true}]
 for(const angle of [20,80,140,200,260,320])poses.push({name:'orbit-'+angle,hour:12,angle,rad:5.8,height:.38,look:.61,wind:6+angle/100,shot:angle===80||angle===260})
 // Warm native renderer before receipts. Keep each real scene frame a
 // bounded evaluate, rather than one long screenshot encoding task.
 await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0]);await p.evaluate(pose=>drawWood({...pose,shot:false}),poses[0])
 for(const pose of poses){const row=await p.evaluate(pose=>drawWood(pose),pose);if(row.png){writeFileSync(join(out,`${chapter}-${mode}-${pose.name}.png`),Buffer.from(row.png.split(',')[1],'base64'));delete row.png}assert.ok(row.mainCalls>0&&row.unchanged);assert.equal(row.gl,0);frames.push({name:pose.name,...row});console.log('Native row',chapter,mode,pose.name,row.mainCalls,row.mainTriangles,row.ms)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);receipts.push({chapter,mode,setup,frames});writeFileSync(join(out,'proof.json'),JSON.stringify(receipts,null,2));await p.close()
 }
 for(const chapter of [0,5]){const a=receipts.find(r=>r.chapter===chapter&&r.mode==='A'),b=receipts.find(r=>r.chapter===chapter&&r.mode==='B');for(const k of ['readyTime','tree','roster','meshes','sectors'])assert.deepEqual(a.setup[k],b.setup[k],k)
  assert.ok(b.setup.bytes<=a.setup.bytes*1.20,'bounded native geometry arrays')
  for(const [i,x] of a.frames.entries()){const y=b.frames[i];for(const k of ['name','hour','camera','windStrength','direct','ambient','textures','geometries'])assert.deepEqual(y[k],x[k],k);assert.equal(y.mainCalls,x.mainCalls);assert.equal(y.calls,x.calls);assert.ok(y.mainTriangles<=x.mainTriangles*1.10);assert.ok(y.triangles<=x.triangles*1.10)}
  console.log('Exact paired native budget',chapter,{bytes:[a.setup.bytes,b.setup.bytes],triangles:Math.max(...b.frames.map((r,i)=>r.mainTriangles/a.frames[i].mainTriangles-1)),totalTriangles:Math.max(...b.frames.map((r,i)=>r.triangles/a.frames[i].triangles-1))})
 }
 console.log('Native rounded wood matched camera day/night/orbit budget PASS')
}finally{await browser.close()}
