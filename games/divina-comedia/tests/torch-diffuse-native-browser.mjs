// Actual normal-campaign native A/B, C causal control, same existing renderer.
// No added lights/geometry, no changed gameplay. Restore legacy authored
// display values only during the diagnostic captures, never in product.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.TORCH_DIFFUSE_PROOF_DIR??'dist/torch-diffuse-proof');mkdirSync(out,{recursive:true})
const quick=process.env.TORCH_QUICK==='1',chapters=process.env.TORCH_CHAPTERS?process.env.TORCH_CHAPTERS.split(',').map(Number):quick?[0]:[0,1],results=[]
assert(chapters.length&&chapters.every(x=>x===0||x===1),'Only actual Selva/Aqueronte fixtures')
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{for(const chapter of chapters){
 const seed=234890+chapter,data={...fresh('Luz difusa real '+chapter),chapter,origin:'fire',difficulty:.57,seeds:{0:234890,1:234891,[chapter]:seed}},fixture=new Game(data)
 fixture.mode='play';fixture.time=75;fixture.climate.update(75,fixture.p.x,fixture.p.z,75);fixture.save();fixture.disposeMotion();fixture.disposeForestVisit()
 const p=await newNativeAudioPage(browser,{viewport:{width:780,height:500},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false}));const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.torchDiffuseFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})},{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href,{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:/Continuar ·/}).click();await p.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:50})
 // Trusted skip edge; some intro films take a frame to acquire their mode.
 for(let i=0;i<5;i++){if(await p.evaluate(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden))break;await p.keyboard.press('Space');await p.waitForTimeout(600)}
 try{await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden,null,{polling:50,timeout:30000})}catch(e){writeFileSync(join(out,'load-'+chapter+'.json'),JSON.stringify(await p.evaluate(()=>({mode:lab.game?.mode,chapter:lab.game?.i,loading:document.querySelector('#loading').hidden,hud:document.querySelector('#hud').hidden,body:document.body.innerText.slice(0,800)}))));throw e}
 console.log('Torch native loaded chapter',chapter)
 let proof
 try{proof=await p.evaluate(({quick,chapter})=>{
  window.torchDiffuseFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,ctx=gl.getContext(),cam=v.cam,animate=v.animateLevel,rig=animate.daylight
  if(g.i!==chapter||g.data.free||location.search||!d.post)throw Error('Expected ordinary campaign no query')
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const torches=g.scenery.filter(o=>o.kind==='torch'),torch=torches.find(o=>o.x===4.6&&o.z===38)??torches.sort((a,b)=>b.z-a.z||b.x-a.x)[0],halos=[],lights=[],allPoints=[]
  s.traverse(o=>{if(o.isPointLight){allPoints.push(o);if(o.distance===10&&o.decay===1.7)lights.push(o)}if(o.isSprite&&torches.some(t=>Math.abs(o.position.x-t.x)<.01&&Math.abs(o.position.z-t.z)<.01&&Math.abs(o.position.y-t.y-2.34)<.01)&&Math.abs(o.scale.x-4.2)<.01)halos.push(o)})
  if(!torch||halos.length!==torches.length||lights.length!==2||halos.some(h=>h.material.visible||!h.visible||!h.parent))throw Error('Expected actual default diffuse authored props '+JSON.stringify({torch,halos:halos.length,torches:torches.length,lights:lights.length}))
  const sourceHalo=halos.find(h=>Math.hypot(h.position.x-torch.x,h.position.z-torch.z)<.01),flame=s.getObjectByName('Braseiros'),smoke=animate.torchSmoke
  if(!sourceHalo||!flame||!smoke)throw Error('Expected real unchanged flame/smoke')
  const flameMatrices=Array.from(flame.instanceMatrix.array),assets=[flame.geometry,flame.material],startLights=allPoints.length,oldFov=cam.fov
  const data={chapter,seed:g.seed,torch:[torch.x,torch.y,torch.z],frames:[],cadence:[],pool:lights.length,actualPointLights:startLights,haloCount:halos.length}
  const facts=()=>JSON.stringify({time:g.time,seed:g.seed,player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],scenery:g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h]),weather:g.climate.state,mission:g.mission.finished})
  const vector=(x,y,z)=>new cam.position.constructor(x,y,z),ground=(x,z)=>vector(x,g.field.height(x,z)+.055,z),at=(x,z,y)=>vector(x,g.field.height(x,z)+y,z)
  const angle=Math.sign(torch.x||1),points=[]
  for(const distance of [2,4,6,8])for(const a of [-.55,-.25,0,.25,.55]){const x=torch.x-angle*Math.cos(a)*distance,z=torch.z+Math.sin(a)*distance;const near=g.obstacles.some(o=>o!==torch&&Math.hypot(o.x-x,o.z-z)<(o.r??.5)+.35);if(!near)points.push({distance,pos:ground(x,z)})}
  if(points.length<6)throw Error('No actual path probes')
  function place(kind){cam.fov=kind==='close'?62:67;cam.updateProjectionMatrix();if(kind==='close'){cam.position.copy(at(torch.x-angle*2.8,torch.z+2.7,1.57));cam.lookAt(torch.x,torch.y+2.0,torch.z)}else{cam.position.copy(at(torch.x-angle*4.1,torch.z+6.9,7.5));cam.lookAt(torch.x-angle*4.2,g.field.height(torch.x-angle*4.2,torch.z),torch.z)}cam.updateMatrixWorld(true)}
  const viewTargets=new Set(),setTarget=gl.setRenderTarget.bind(gl),draws={halo:0,flame:0},oldR=gl.render.bind(gl);let passRows=null
  gl.setRenderTarget=function(t,...args){if(t?.texture?.name)viewTargets.add(t.texture.name);return setTarget(t,...args)}
  gl.render=function(root,c){const name=gl.getRenderTarget()?.texture?.name??'screen',start=performance.now(),r=oldR(root,c);if(passRows){ctx.finish();passRows.push({name,ms:performance.now()-start,calls:gl.info.render.calls,triangles:gl.info.render.triangles})}return r}
  const oldHaloHook=sourceHalo.onAfterRender,oldFlameHook=flame.onAfterRender;sourceHalo.onAfterRender=function(...x){draws.halo++;return oldHaloHook?.apply(this,x)};flame.onAfterRender=function(...x){draws.flame++;return oldFlameHook?.apply(this,x)}
  function selected(){return lights.find(l=>Math.hypot(l.position.x-torch.x,l.position.z-torch.z)<.025)}
  function mode(m){for(const h of halos)h.material.visible=m==='A';for(const l of lights)l.distance=m==='B'?10:8;animate(5.1,0,cam);if(m!=='B')for(const l of lights)l.intensity/=.92}
  function establishWeather(name,start){
   g.climate.set(name==='clear'?'clear':'storm');let c
   for(let k=0;k<800;k++){const t=start+k*.025;c=g.climate.update(t,torch.x,torch.z,t);if(k>=120&&c.day===0&&(name==='clear'?c.rain<.001:c.rain>.65&&c.flash<.001))break}
   if(c.day!==0||(name==='clear'?c.rain>=.001:c.rain<=.65||c.flash>=.001))throw Error('Actual nocturnal weather not settled '+JSON.stringify({name,day:c.day,rain:c.rain,flash:c.flash,hour:c.hour}))
   g.environment.update(60,c.rain);return c
  }
  function sample(){
   const W=gl.domElement.width,H=gl.domElement.height,read=document.createElement('canvas');read.width=W;read.height=H;const c=read.getContext('2d');c.drawImage(gl.domElement,0,0)
   return points.flatMap(({distance,pos},index)=>{const proj=pos.clone().project(cam),x=Math.round((proj.x+1)*W*.5),y=Math.round((1-proj.y)*H*.5);if(x<5||y<5||x>=W-5||y>=H-5||proj.z>1||proj.z< -1)return [];const pixels=c.getImageData(x-2,y-2,5,5).data;let l=0;for(let j=0;j<pixels.length;j+=4)l+=.2126*pixels[j]+.7152*pixels[j+1]+.0722*pixels[j+2];return [{index,distance,world:pos.toArray(),pixel:[x,y],luma:l/25}]})
  }
  // Same existing reflection owner, never disable water. The native
  // registry explicitly recognizes mirrorActive=0 from streaming hosts
  // as invalidation (reflection-budget.plan), then captures normally.
  // Optional test-only direct reset covers zero-confidence cached groups.
  function resetMirrors(){let cleared=0;if(typeof lab.invalidateTorchReflection==='function'){lab.invalidateTorchReflection();return {kind:'native reset',cleared:null}}s.traverse(o=>{for(const material of [o.material].flat()){const u=material?.uniforms?.mirrorActive;if(u){if(u.value>0)cleared++;u.value=0}}});return {kind:'native uniform invalidation',cleared}}
  function mirrorStats(){const rows=[];s.traverse(o=>{const a=o.userData?.reflectionStats;if(a)rows.push({name:o.name,visible:a.visible,state:a.state,reason:a.reason,age:a.age,period:a.period,calls:a.calls,triangles:a.triangles,confidence:a.confidence})});return rows}
  function renderFrames(n){const frames=[],union=new Set();for(let j=0;j<n;j++){viewTargets.clear();const passes=[];passRows=passes;const t=performance.now();d.render(s,cam);ctx.finish();passRows=null;const targets=[...viewTargets];for(const name of targets)union.add(name);frames.push({targets,passes,mirrors:mirrorStats(),ms:performance.now()-t,gl:ctx.getError()})}return {frames,targets:[...union]}}
  function cadence(weather,m,before){if(!d.postprocessing)d.setPostprocessing(true);d.resize(1);place('path');mode(m);const reset=resetMirrors();rig.invalidate();d.post?.reset();const r=renderFrames(8);data.cadence.push({weather,m,reset,world:before===facts(),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],...r,reflectionCaptures:r.frames.reduce((n,f)=>n+f.passes.filter(p=>p.name==='Water reflection').length,0)})}
  function capture(weather,kind,hdr,m,off,before){
   if(d.postprocessing!==hdr)d.setPostprocessing(hdr);d.resize(1);place(kind);mode(m);const target=selected();if(!target)throw Error('Actual point pool did not select authored source')
   const intensity=target.intensity,physical=lights.map(l=>({position:l.position.toArray(),range:l.distance,decay:l.decay,intensity:l.intensity,color:l.color.getHex()}))
   if(off)target.intensity=0;const reset=resetMirrors();rig.invalidate();d.post?.reset();draws.halo=draws.flame=0;const t0=performance.now()
   try{const receipt=renderFrames(hdr?3:2),passes=receipt.frames.at(-1).passes
    const row={weather,kind,hdr,m,off,world:before===facts(),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],light:physical,selected:target.position.toArray(),selectedIntensity:target.intensity,actualPointLights:startLights,haloVisible:sourceHalo.visible,haloMaterial:sourceHalo.material.visible,haloParent:!!sourceHalo.parent,draws:{...draws},flameUnchanged:assets[0]===flame.geometry&&assets[1]===flame.material&&flameMatrices.every((x,i)=>flame.instanceMatrix.array[i]===x),smoke:{...smoke.stats},climate:[g.climate.state.day,g.climate.state.rain,g.climate.state.flash],ambient:rig.hemisphere.intensity,direct:rig.sun.intensity,targets:receipt.targets,passFrames:receipt.frames,reset,passes,ms:performance.now()-t0,pixels:kind==='path'?sample():[],gl:ctx.getError(),png:gl.domElement.toDataURL('image/png')};data.frames.push(row)
   }finally{target.intensity=intensity;passRows=null}
  }
  try{for(const [index,weather] of (quick?['clear']:['clear','storm']).entries()){
   const c=establishWeather(weather,75+index*23);place('close');for(let i=0;i<90;i++)animate(3.6+i/60,1/60,cam);animate(5.1,0,cam)
   const before=facts(),modes=chapter===0&&weather==='clear'?['A','C','B']:['A','B']
   for(const m of modes)capture(weather,'close',true,m,false,before)
   // Both native raw and HDR screen outputs; projected actual terrain vicinity.
   for(const hdr of [false,true])for(const m of ['A','B'])for(const off of [false,true])capture(weather,'path',hdr,m,off,before)
   // Independently prove the unchanged native scheduling cadence, without
   // invalidating between samples. ABBA after identical start invalidation.
   if(chapter===0&&weather==='clear'||chapter===1&&weather==='storm')for(const m of ['A','B','B','A'])cadence(weather,m,before)
   console.log('Torch diffuse real chapter',chapter,weather,'complete')
  }}finally{mode('B');d.setPostprocessing(true);cam.fov=oldFov;cam.updateProjectionMatrix();gl.setRenderTarget=setTarget;gl.render=oldR;sourceHalo.onAfterRender=oldHaloHook;flame.onAfterRender=oldFlameHook}
  return data
 },{quick,chapter})}catch(e){writeFileSync(join(out,'failure-'+chapter+'.json'),JSON.stringify({message:e.message,errors,network},null,2));throw e}
 for(const f of proof.frames){writeFileSync(join(out,[chapter,f.weather,f.kind,f.hdr?'hdr':'raw',f.m,f.off?'off':'on'].join('-')+'.png'),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
 // Retain full native receipts even if the subsequent strict gate fails.
 writeFileSync(join(out,'chapter-'+chapter+'-raw.json'),JSON.stringify({proof,errors,network},null,2))
 for(const f of proof.frames){assert.equal(f.gl,0);assert(f.passFrames.every(r=>r.gl===0));assert(f.world&&f.flameUnchanged&&f.haloVisible&&f.haloParent);assert.equal(f.actualPointLights,proof.actualPointLights);assert.equal(f.light.length,2);assert(f.light.every(l=>l.range===(f.m==='B'?10:8)&&l.decay===1.7));assert.equal(f.haloMaterial,f.m==='A');if(f.m!=='A')assert.equal(f.draws.halo,0);assert(f.smoke.sources<=3&&f.smoke.drawCalls<=1);if(f.kind==='close'){assert(f.smoke.sources>0&&f.smoke.particles>0);if(f.m==='A')assert(f.draws.halo>0,'actual legacy optical sprite draw expected')}}
 // Native post.reset() invalidates prior scene and sample counter, but keeps
 // the physical ping-pong index. Both Exposure and History target the same
 // index, then post.present toggles 1-index. Validate that recurrence first,
 // normalize ONLY the two explicitly paired native resources per frame.
 function phaseSchedule(frames,hdr){let previous=null;return frames.map(f=>{const e=f.targets.filter(n=>/^Exposure [AB]$/.test(n)),h=f.targets.filter(n=>/^History [AB]$/.test(n));if(hdr){assert.equal(e.length,1);assert.equal(h.length,1);const phase=e[0].at(-1);assert.equal(h[0].at(-1),phase);if(previous!==null)assert.notEqual(phase,previous);previous=phase}else{assert.equal(e.length,0);assert.equal(h.length,0)}const norm=n=>n==='Exposure A'||n==='Exposure B'?'Exposure':n==='History A'||n==='History B'?'History':n;return {targets:f.targets.map(norm).sort(),passes:f.passes.map(p=>norm(p.name))}})}
 function matched(a,b){assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.climate,b.climate);assert.equal(a.ambient,b.ambient);assert.equal(a.direct,b.direct);assert.deepEqual(a.light.map(l=>l.position),b.light.map(l=>l.position));assert.equal(a.actualPointLights,b.actualPointLights);assert.deepEqual([...a.targets].sort(),[...b.targets].sort(),JSON.stringify({a:[a.weather,a.kind,a.hdr,a.m,a.off,a.reset,a.passFrames.map(x=>x.mirrors)],b:[b.weather,b.kind,b.hdr,b.m,b.off,b.reset,b.passFrames.map(x=>x.mirrors)]}));assert.deepEqual(phaseSchedule(a.passFrames,a.hdr),phaseSchedule(b.passFrames,b.hdr))}
 const deltas=[],cadenceSummary=[]
 for(const weather of new Set(proof.frames.map(f=>f.weather))){
  const close=proof.frames.filter(f=>f.weather===weather&&f.kind==='close');matched(close.find(f=>f.m==='A'),close.find(f=>f.m==='B'))
  const rows=proof.cadence.filter(f=>f.weather===weather);if(rows.length){
   assert.deepEqual(rows.map(r=>r.m),['A','B','B','A']);assert(rows.every(r=>r.world&&r.frames.length===8&&r.frames.every(f=>f.gl===0)))
   const compare=(a,b)=>{assert.deepEqual(a.camera,b.camera);assert.deepEqual([...a.targets].sort(),[...b.targets].sort());assert.equal(a.reflectionCaptures,b.reflectionCaptures,JSON.stringify({a:a.frames.map(f=>f.mirrors),b:b.frames.map(f=>f.mirrors)}));assert.deepEqual(phaseSchedule(a.frames,true),phaseSchedule(b.frames,true))}
   compare(rows[0],rows[1]);compare(rows[3],rows[2])
   cadenceSummary.push({weather,rows:rows.map(r=>({m:r.m,reflectionCaptures:r.reflectionCaptures,targets:r.targets,frameMs:r.frames.map(f=>f.ms),calls:r.frames.map(f=>f.passes.reduce((n,p)=>n+p.calls,0)),triangles:r.frames.map(f=>f.passes.reduce((n,p)=>n+p.triangles,0))}))})
  }
 }
 for(const weather of new Set(proof.frames.map(f=>f.weather)))for(const hdr of [false,true]){
  const rows=proof.frames.filter(f=>f.weather===weather&&f.kind==='path'&&f.hdr===hdr),a=rows.find(f=>f.m==='A'&&!f.off),ao=rows.find(f=>f.m==='A'&&f.off),b=rows.find(f=>f.m==='B'&&!f.off),bo=rows.find(f=>f.m==='B'&&f.off)
  matched(a,b);matched(a,ao);matched(b,bo);assert.equal(ao.selectedIntensity,0);assert.equal(bo.selectedIntensity,0)
  assert.ok(b.light.every((l,i)=>Math.abs(l.intensity-a.light[i].intensity*.92)<1e-8))
  const values=[2,4,6,8].map(distance=>{const x=a.pixels.filter(p=>p.distance===distance),measure=(on,off)=>x.map(q=>on.pixels.find(p=>p.index===q.index).luma-off.pixels.find(p=>p.index===q.index).luma);const A=measure(a,ao),B=measure(b,bo);return {distance,count:x.length,A,B,maxA:A.length?Math.max(...A):null,maxB:B.length?Math.max(...B):null}})
  deltas.push({weather,hdr,values})
 }
 // Low threshold only for confirmation that native selected light really
 // contributes to actual scene pixels. Stronger distance gain is reported for
 // visual/perf review; never claim unsampled/occluded ground as proof.
 assert(deltas.some(r=>r.values.some(x=>x.maxB!==null&&x.maxB>1)),'native source-off no actual light signal')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({proof,deltas,cadenceSummary,errors,network});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));console.log('Torch diffuse matched source-off chapter',chapter,JSON.stringify(deltas));await p.close()
}}
finally{await browser.close()}
