// Actual Selva smoke-only presentation, one load, same authored torch,
// scene and time across baseline/candidate. Existing particle factory
// advances once each optical frame; no fake smoke in captured images.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
const out=resolve(process.env.SMOKE_OUT??'dist/torch-smoke-game');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
let result,stage='load';const errors=[],network=[]
try{
 const page=await browser.newPage({offline:true,viewport:{width:720,height:420},deviceScaleFactor:1})
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await installNativeSilentSink(page)
 await page.addInitScript(()=>{
  const native=window.requestAnimationFrame.bind(window),cancel=window.cancelAnimationFrame.bind(window)
  let state=234890;Math.random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
  let seq=0,clock=performance.now(),lastReal=-1,locked=false
  const pending=new Map(),nativeIds=new Map()
  window.requestAnimationFrame=cb=>{const id=++seq;if(locked){pending.set(id,cb);return id}
    nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}
      if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock)
      if(window.__smokeArm&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden){locked=true;window.__smokeLocked=true}
    }));return id}
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.__smokePending=()=>pending.size
 })
 const url=pathToFileURL(resolve('dist/test-index.html'))
 await page.goto(url.href);await page.waitForFunction(()=>window.lab)
 await page.evaluate(()=>{lab.settings.quality=1;lab.settings.postprocessing=true;lab.settings.third=false;lab.settings.music=0;lab.settings.vol=0;lab.settings.motion=true})
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{window.__smokeArm=true;void lab.begin(data)},{...fresh('Fumaça da tocha',true),chapter:0,seeds:{0:234890}})
 await page.waitForFunction(()=>window.__smokeLocked&&window.__smokePending()>0,null,{polling:100,timeout:95000})
 const setup=await page.evaluate(()=>{
  const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=v.gl,c=gl.getContext(),smoke=v.animateLevel.torchSmoke
  if(!smoke||!d.postprocessing)throw Error('Expected default actual smoke owner')
  const o=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0]
  cam.position.set(o.x-2.6,o.y+2.60,o.z+2.2);cam.lookAt(o.x,o.y+2.75,o.z);cam.fov=52;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  d.adapt=()=>undefined;d.scale=1;d.resize(1);gl.info.autoReset=false
  v.animateLevel(v.age,0,cam)
  // Warm only existing presentation pool, not gameplay. All variants use
  // same exact warmed particle state.
  for(let i=0;i<30;i++)smoke.update(.1,cam,g.climate.state.wind)
  const mesh=smoke.root.children.find(m=>m.name==='VFX · Organic smoke')
  if(!mesh)throw Error('No organic billow mesh')
  const resource={geometry:mesh.geometry,material:mesh.material,atlas:mesh.material.uniforms.atlas.value,array:mesh.geometry.attributes.centerRadius.data.array}
  const fact=()=>JSON.stringify({seed:g.seed,time:g.time,p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],mobs:g.mobs.map(b=>[b.id,b.x,b.z,b.hp]),shots:g.shots.map(b=>[b.x,b.y,b.z,b.life,b.damage]),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],climate:g.climate.state})
  const ext=c.getExtension('EXT_disjoint_timer_query_webgl2'),queries=[],gpu=[];let wispDraws=0,tag=null,active=null
  const before=mesh.onBeforeRender,after=mesh.onAfterRender
  mesh.onBeforeRender=(...args)=>{before?.apply(mesh,args);wispDraws++;if(tag!==null){const q=ext&&c.createQuery();if(q)c.beginQuery(ext.TIME_ELAPSED_EXT,q);active={tag,query:q,start:performance.now()}}}
  mesh.onAfterRender=(...args)=>{after?.apply(mesh,args);if(active){const {tag,query,start}=active;active=null;if(query)c.endQuery(ext.TIME_ELAPSED_EXT);gpu.push({tag,cpuDraw:performance.now()-start});if(query)queries.push({query,index:gpu.length-1})}}
  window.__smokeFrame=(time,frame)=>{
   v.animateLevel(v.age+time,.1,cam)
   const state=fact(),puffs=mesh.geometry.instanceCount
   function draw(on,label){
    smoke.root.visible=on;wispDraws=0;tag=on&&label!==''?label:null;gl.info.reset();d.post.reset()
    const start=performance.now();d.present(v.scene);const cpu=performance.now()-start;tag=null
    const memory={...gl.info.memory},w=gl.domElement.width,h=gl.domElement.height,px=new Uint8Array(w*h*4);c.readPixels(0,0,w,h,c.RGBA,c.UNSIGNED_BYTE,px);const png=gl.domElement.toDataURL('image/png')
    const raw=new Float32Array(w*h*4),depth=new Float32Array(w*h*4)
    gl.setRenderTarget(d.post.world);c.readPixels(0,0,w,h,c.RGBA,c.FLOAT,raw);gl.setRenderTarget(d.post.history[1-d.post.index]);c.readPixels(0,0,w,h,c.RGBA,c.FLOAT,depth);gl.setRenderTarget(null)
    return {w,h,px,raw,depth,cpu,memory,calls:wispDraws,png,error:c.getError()}
   }
   const a=draw(false,''),b=draw(true,frame),a2=draw(false,'')
   // Separate emission from the background blend, with precisely the same
   // flame mesh/time/camera (and lights unchanged). Diagnostic only.
   let pair=null
   if(frame===0||frame===5){
    const flame=v.scene.getObjectByName('Braseiros'),wasVisible=flame?.visible
    if(!wasVisible)throw Error('Expected visible original flame mesh')
    try{flame.visible=false;pair=[draw(false,''),draw(true,'')]}
    finally{flame.visible=wasVisible}
   }
   smoke.root.visible=true
   let changed=0,rawChanged=0,repeatChanged=0,depthChanged=0,bright=0,brightChanged=0,rawBounds=[a.w,a.h,0,0]
   const center=cam.position.clone().set(o.x,o.y+2.7,o.z).project(cam)
   const cx=(center.x*.5+.5)*a.w,cy=(center.y*.5+.5)*a.h
   const fuelCenter=cam.position.clone().set(o.x,o.y+1.94,o.z).project(cam)
   const fuelTop=cam.position.clone().set(o.x,o.y+2.36,o.z).project(cam)
   const fx=(fuelCenter.x*.5+.5)*a.w,fy=(fuelCenter.y*.5+.5)*a.h,ft=(fuelTop.y*.5+.5)*a.h
   let rimChanged=0,rimPixels=0,brightLost=0,brightMaxAbsDecrease=0
   const emission=pair?{samples:0,maxAbsDelta:0,maxRelativeDelta:0,maxAbsLoss:0,lostBeyondFp16:0,errors:pair.map(f=>f.error)}:null
   for(let i=0;i<a.w*a.h;i++){
    const j=i*4,x=i%a.w,y=Math.floor(i/a.w),diff=a.px[j]!==b.px[j]||a.px[j+1]!==b.px[j+1]||a.px[j+2]!==b.px[j+2]
    const rawDiff=a.raw[j]!==b.raw[j]||a.raw[j+1]!==b.raw[j+1]||a.raw[j+2]!==b.raw[j+2]
    if(diff)changed++
    if(Math.abs(x-fx)<42&&y>=Math.min(fy,ft)-4&&y<=Math.max(fy,ft)+4){rimPixels++;if(diff)rimChanged++}
    if(rawDiff){rawChanged++;rawBounds[0]=Math.min(rawBounds[0],x);rawBounds[1]=Math.min(rawBounds[1],y);rawBounds[2]=Math.max(rawBounds[2],x);rawBounds[3]=Math.max(rawBounds[3],y)}
    if(a.px[j]!==a2.px[j]||a.px[j+1]!==a2.px[j+1]||a.px[j+2]!==a2.px[j+2])repeatChanged++
    if(a.depth[j+3]!==b.depth[j+3])depthChanged++
    if(Math.abs(x-cx)<55&&Math.abs(y-cy)<70&&a.px[j]>=245&&a.px[j+1]>=155&&a.px[j+2]<245){bright++;if(rawDiff)brightChanged++;if(b.px[j]<245||b.px[j+1]<155)brightLost++;brightMaxAbsDecrease=Math.max(brightMaxAbsDecrease,a.raw[j]-b.raw[j])
     if(pair)for(let k=0;k<3;k++){
      const off=a.raw[j+k]-pair[0].raw[j+k],on=b.raw[j+k]-pair[1].raw[j+k]
      if(off>.25){const delta=Math.abs(on-off),scale=Math.max(Math.abs(a.raw[j+k]),Math.abs(b.raw[j+k]),Math.abs(pair[0].raw[j+k]),Math.abs(pair[1].raw[j+k]),1)
       emission.samples++;emission.maxAbsDelta=Math.max(emission.maxAbsDelta,delta);emission.maxRelativeDelta=Math.max(emission.maxRelativeDelta,delta/off);emission.maxAbsLoss=Math.max(emission.maxAbsLoss,off-on)
       // Sum of four separately rounded half-float values; conservative
       // 4 ulps of the largest observed intermediate magnitude.
       if(off-on>scale*.00390625)emission.lostBeyondFp16++
      }
     }}
   }
   return {frame,time,puffs,same:fact()===state,changed,rawChanged,repeatChanged,depthChanged,bright,brightChanged,brightLost,brightMaxAbsDecrease,emission,rimPixels,rimChanged,fuelPx:[fx,a.h-fy],rawBounds,sourceCount:smoke.stats.sources,
    calls:[a.calls,b.calls,a2.calls],triangles:2*puffs,memory:[a.memory,b.memory,a2.memory],submit:[a.cpu,b.cpu,a2.cpu],stable:mesh.geometry===resource.geometry&&mesh.material===resource.material&&mesh.material.uniforms.atlas.value===resource.atlas&&mesh.geometry.attributes.centerRadius.data.array===resource.array,
    errors:[a.error,b.error,a2.error],pngs:{off:a.png,on:b.png}}
  }
  window.__smokeTimings=async()=>{
   c.finish()
   for(let i=0;i<80&&queries.length;i++){
    for(let j=queries.length-1;j>=0;j--){const {query,index}=queries[j];if(c.getQueryParameter(query,c.QUERY_RESULT_AVAILABLE)){if(!c.getParameter(ext.GPU_DISJOINT_EXT))gpu[index].gpuDrawMs=c.getQueryParameter(query,c.QUERY_RESULT)/1e6;c.deleteQuery(query);queries.splice(j,1)}}
    if(queries.length)await new Promise(r=>setTimeout(r,20))
   }
   return {gpuTimer:!!ext,gpu,unavailableQueries:queries.length,stats:smoke.stats,error:c.getError()}
  }
  return {seed:g.seed,torch:{x:o.x,y:o.y,z:o.z},camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],wind:g.climate.state.wind,warmed:{...smoke.stats}}
 })
 result={setup,frames:[],errors,network}
 for(let i=0;i<10;i++){
  stage='frame '+i
  const {pngs,...r}=await page.evaluate(({t,i})=>window.__smokeFrame(t,i),{t:i/10,i})
  for(const [mode,png] of Object.entries(pngs)){await mkdir(join(out,mode),{recursive:true});await writeFile(join(out,mode,String(i).padStart(3,'0')+'.png'),Buffer.from(png.split(',')[1],'base64'))}
  result.frames.push(r);await writeFile(join(out,'proof.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(r))
 }
 result.timing=await page.evaluate(()=>window.__smokeTimings())
 assert(result.frames.every(f=>f.same&&f.rawChanged>100&&f.repeatChanged===0&&f.depthChanged===0&&f.calls.join(',')==='0,1,0'&&f.stable&&f.puffs<=90&&f.errors.every(x=>x===0)))
 assert(result.frames.filter(f=>f.emission).length===2);assert(result.frames.filter(f=>f.emission).every(f=>f.emission.samples>100&&f.emission.lostBeyondFp16===0&&f.emission.errors.every(x=>x===0)));
 assert(result.timing.error===0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('Actual native organic torch smoke PASS')
}finally{if(result)await writeFile(join(out,'proof.json'),JSON.stringify({...result,stage,errors,network},null,2));await browser.close()}
