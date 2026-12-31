// Matched native A/B of actual campaign terrain, not a procedural swatch
// or a replaced scene. Both versions use the approved matter=2 setting;
// cameras are intentionally controlled, and simulation is frozen only for
// comparison. The CPU companion proves actual live soil/bridge authority.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {Game} from '../src/jogo.js'
const out=resolve(process.env.SNAP_DIR??'dist/spatial-terrain-proof/native');mkdirSync(out,{recursive:true})
const data={...fresh('Terreno espacial'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}}
const fixture=new Game(data);fixture.mode='play';fixture.time=205;fixture.climate.update(205,fixture.p.x,fixture.p.z,205)
for(let i=0;i<120;i++)fixture.tick(1/60)
fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 for(const [id,html] of [['baseline',process.argv[2]],['candidate',process.argv[3]]].filter(([,html])=>html&&html!=='-')){
  const quality=Number(process.env.SPATIAL_QUALITY??'1'),p=await newNativeAudioPage(browser,{viewport:{width:940,height:620},offline:true}),errors=[],network=[]
  p.setDefaultTimeout(180000)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.addInitScript(({data,k,quality})=>{
   Element.prototype.requestPointerLock=undefined
   localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
   localStorage.setItem('comedia.settings',JSON.stringify({quality,vol:0,music:0,voices:false,third:false,postprocessing:true}))
   const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){
    if(window.fixtureFrozen)raf(tick)
    else if(window.fixtureArmed&&window.lab?.game?.mode==='play'&&!window.lab.film&&document.querySelector('#loading').hidden){window.fixtureFrozen=true;raf(tick)}
    else fn(t)
   })
  },{data,k:key(data.name,false),quality})
  const url=pathToFileURL(resolve(html));url.searchParams.set('matter','2')
  await p.goto(url.href)
  await p.getByRole('button',{name:'Campanha',exact:true}).click()
  await p.evaluate(()=>{window.fixtureArmed=true})
  await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
  await p.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:150})
  if(await p.evaluate(()=>!!lab.film))await p.keyboard.press('Space')
  await p.waitForFunction(()=>lab.game.mode==='play'&&window.fixtureFrozen)
  const row=await p.evaluate(({id,quality})=>{
   window.fixtureFrozen=true
   const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,ctx=gl.getContext(),cam=v.cam,rig=v.animateLevel.daylight
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   // Match the existing authored camera, not the wall-time-dependent
   // opening film FOV. Keep its real aspect/near/far and reset projection.
   const enteringCamera={fov:cam.fov,zoom:cam.zoom,projection:cam.projectionMatrix.toArray()}
   cam.fov=v.settings.fov;cam.zoom=1;cam.updateProjectionMatrix()
   const state=()=>JSON.stringify({material:g.materialState.checkpoint(),props:g.environment.snapshot(),p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],time:g.time})
   const before=state(),initialWeather={hour:g.climate.state.hour,rain:g.climate.state.rain,day:g.climate.state.day}
   // Real climate transition API. advance() alone only schedules the solar
   // interpolation; settle it on the clock without ticking/rewriting soil.
   g.climate.set('clear')
   const n=Math.round(((12-g.climate.state.hour+24)%24)/6)%4
   for(let i=0;i<n;i++)g.climate.advance()
   const weather=g.climate.update(g.time-g.arrival+3.2,g.p.x,g.p.z,g.climate.fieldTime+3.2)
   if(!(weather.day>.75&&weather.rain<.02&&state()===before))throw Error('Actual clear daytime/unchanged soil required '+JSON.stringify({initialWeather,hour:weather.hour,day:weather.day,rain:weather.rain,physicalUnchanged:state()===before}))
   // Existing visual clock, fixed only for this frozen A/B comparison.
   const visualAge=3.1
   const terrain=new Set(),materials=new Set()
   s.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m?.name==='Procedural terrain · mineral layers')){
    terrain.add(o);for(const m of [o.material].flat())materials.add(m)
   }})
   // Attribute bytes are immutable and independent of temporary sector
   // compaction. Index receipts below refer only to the actual drawn range,
   // never to stale capacity bytes beyond it or process-specific geometry IDs.
   const hash=a=>{let h=2166136261;const b=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);for(const x of b)h=Math.imul(h^x,16777619);return h>>>0}
   const meshOrder=[...terrain]
   const geometry=meshOrder.map((o,i)=>({i,name:o.name,geometryId:o.geometry.id,geometryUUID:o.geometry.uuid,
    indexCapacity:o.geometry.index.count,matrix:o.matrixWorld.toArray(),attributes:Object.entries(o.geometry.attributes).map(([name,a])=>({name,count:a.count,itemSize:a.itemSize,normalized:a.normalized,type:a.array.constructor.name,hash:hash(a.array)}))}))
   const sectorReceipt=()=>meshOrder.map((o,i)=>{
    const q=o.geometry,start=q.drawRange.start,count=Math.min(q.index.count-start,q.drawRange.count)
    return {i,start,count,groups:q.groups.map(g=>[g.start,g.count,g.materialIndex]),activeHash:hash(q.index.array.subarray(start,start+count))}
   })
   const targets=new Set(),raw=gl.renderBufferDirect,setTarget=gl.setRenderTarget.bind(gl);let counts,drawDetails
   gl.setRenderTarget=(t,...args)=>{if(t?.texture?.name)targets.add(t.texture.name);return setTarget(t,...args)}
   gl.renderBufferDirect=function(camera,scene,geometry,material,object,group){
    const a=gl.info.render.calls,b=gl.info.render.triangles,res=raw.apply(this,arguments)
    if(counts&&terrain.has(object)){const k=gl.getRenderTarget()?.texture?.name??'screen',r=counts[k]??={calls:0,triangles:0},n=gl.info.render.triangles-b;r.calls+=gl.info.render.calls-a;r.triangles+=n
     const start=Math.max(geometry.drawRange.start,group?.start??0),end=Math.min(geometry.index.count,geometry.drawRange.start+geometry.drawRange.count,group?group.start+group.count:Infinity)
     drawDetails.push({pass:k,mesh:meshOrder.indexOf(object),first:start,count:Math.max(0,end-start),triangles:n,materialIndex:group?.materialIndex??null,hash:hash(geometry.index.array.subarray(start,end))})
    }
    return res
   }
   const frames=[]
   try{for(const [label,x,z,y,tx,tz] of [['dry-region',-45,47,2.2,-45,45],['wet-region',-15,-13,2.2,-15,-15],['sand-deposit',17,21.8,2.1,17,18.5]]){
    cam.position.set(x,g.field.height(x,z)+y,z);cam.lookAt(tx,g.field.height(tx,tz)+.08,tz);cam.updateMatrixWorld(true)
    // Settle actual scene visibility and the selected camera before measuring.
    // No geometry or material flags are written by the fixture.
    v.animateLevel(visualAge,0,cam);v.animateLevel(visualAge,0,cam)
    rig.invalidate();d.post?.reset();targets.clear()
    const settled=sectorReceipt(),timings=[],draw=[],detail=[],postSectors=[]
    for(let i=0;i<4;i++){counts={};drawDetails=[];const t=performance.now();d.render(s,cam);ctx.finish();timings.push(performance.now()-t);draw.push(counts);detail.push(drawDetails);postSectors.push(sectorReceipt());counts=null;drawDetails=null}
    const w=gl.domElement.width,h=gl.domElement.height,x0=Math.floor(w*.2),y0=Math.floor(h*.1),rw=Math.floor(w*.6),rh=Math.floor(h*.6),pixels=new Uint8Array(rw*rh*4)
    ctx.readPixels(x0,y0,rw,rh,ctx.RGBA,ctx.UNSIGNED_BYTE,pixels)
    const histogram=new Uint32Array(256);let sum=0,sqr=0,total=0
    for(let i=0;i<pixels.length;i+=16){const l=Math.round(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]);histogram[l]++;sum+=l;sqr+=l*l;total++}
    const mean=sum/total,std=Math.sqrt(Math.max(0,sqr/total-mean*mean));let accum=0,p90=0
    for(;p90<255;p90++){accum+=histogram[p90];if(accum>=.9*total)break}
    frames.push({label,camera:[...cam.position.toArray(),...cam.quaternion.toArray()],projection:cam.projectionMatrix.toArray(),inverse:cam.matrixWorldInverse.toArray(),fov:cam.fov,near:cam.near,far:cam.far,draw,drawDetails:detail,settled,postSectors,brightness:{mean,std,p90,samples:total},lights:{sun:rig.sun.intensity,ambient:rig.hemisphere.intensity,exposure:gl.toneMappingExposure},targets:[...targets],timings,glError:ctx.getError(),png:gl.domElement.toDataURL('image/png')})
   }}finally{gl.renderBufferDirect=raw;gl.setRenderTarget=setTarget}
   const samplerTypes=new Set([ctx.SAMPLER_2D,ctx.SAMPLER_CUBE,ctx.SAMPLER_3D,ctx.SAMPLER_2D_SHADOW,ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_2D_ARRAY_SHADOW,ctx.SAMPLER_CUBE_SHADOW,ctx.INT_SAMPLER_2D,ctx.UNSIGNED_INT_SAMPLER_2D])
   const programs=[]
   for(const entry of gl.info.programs){
    const p=entry.program;if(!p||!ctx.getProgramParameter(p,ctx.LINK_STATUS))throw Error('Shader link failed')
    const samplers=[]
    for(let i=0,n=ctx.getProgramParameter(p,ctx.ACTIVE_UNIFORMS);i<n;i++){
     const u=ctx.getActiveUniform(p,i);if(samplerTypes.has(u.type))samplers.push({name:u.name,size:u.size})
    }
    if(samplers.some(u=>['terrainMaterialColors','terrainTrailColor'].includes(u.name)))
     programs.push({outside:entry.cacheKey.includes('outside-point-lights'),samplers,count:samplers.reduce((sum,u)=>sum+u.size,0),deposit:samplers.some(u=>u.name==='terrainDepositColor')})
   }
   const mat=[...materials].find(m=>m.userData.spatialTerrain),uploaded=t=>!!gl.properties.get(t).__webglTexture
   // Actual shader uniforms are available after onBeforeCompile again;
   // obtain the same borrowed textures without issuing another draw.
   let residency=null
   if(mat){
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <worldpos_vertex>',fragmentShader:'#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <aomap_fragment>\n#include <clearcoat_normal_fragment_begin>\n#include <lights_fragment_begin>\n#include <opaque_fragment>'}
    mat.onBeforeCompile(shader,gl)
    const u=shader.uniforms
    const grid=u.terrainMoistureGrid.value,tr=u.terrainMoistureTransform.value
    const cells=[[-45,45],[-15,-15]].map(([x,z])=>{
     const ix=Math.floor((x/5*tr.x+tr.z)*grid.image.width),iz=Math.floor((z/5*tr.y+tr.w)*grid.image.height),at=(iz*grid.image.width+ix)*2
     return {x,z,moisture:grid.image.data[at]/255,formation:grid.image.data[at+1]/255,
       actual:g.materialState.moisture.moistureAt(x,z)}
    })
    residency={colorArray:uploaded(u.terrainMaterialColors.value),normalSignalArray:uploaded(u.spatialMossSignals.value),moistureGrid:uploaded(grid),
      originalColor:uploaded(mat.map),originalNormal:uploaded(mat.normalMap),cells,declared:mat.userData.spatialTerrain}
   }
   return {id,quality,mode:g.mode,chapter:g.i,seed:g.seed,physicalUnchanged:before===state(),max:ctx.getParameter(ctx.MAX_TEXTURE_IMAGE_UNITS),
    renderer:ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
    clock:g.climate.fieldTime,weather:[g.climate.state.hour,g.climate.state.rain,g.climate.state.cloud,g.climate.state.day],initialWeather,enteringCamera,geometry,player:[g.p.x,g.p.y,g.p.z],
    programs,residency,terrainMeshes:terrain.size,textureCount:gl.info.memory.textures,frames,deposit:g.field.terrainDeposit?.weightAt(17,18.5)??0}
  },{id,quality})
  for(const f of row.frames){writeFileSync(join(out,id+'-q'+quality+'-'+f.label+'.png'),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.glError,0)}
  row.errors=errors;row.network=network;results.push(row);writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2))
  assert(row.physicalUnchanged);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  for(const f of row.frames){assert(f.brightness.std>=4&&f.brightness.p90>=20,'Unreadable ground capture '+JSON.stringify({id,label:f.label,brightness:f.brightness,weather:row.weather,lights:f.lights}));for(const post of f.postSectors)assert.deepEqual(post,f.settled,'reflection restores exact main sectors')}
  assert(row.programs.length>=2&&row.programs.every(p=>p.count<=row.max&&p.deposit))
  if(id==='candidate'){
   assert(row.residency?.colorArray&&row.residency.normalSignalArray&&row.residency.moistureGrid)
   assert(row.residency.cells[1].formation>row.residency.cells[0].formation+.12)
   for(const c of row.residency.cells)assert(Math.abs(c.moisture-c.actual)<=.5/255+1e-8)
   for(const program of row.programs){
    const n=program.samplers.map(s=>s.name)
    assert(n.includes('terrainMaterialColors')&&n.includes('spatialMossSignals')&&n.includes('terrainMoistureGrid'))
    assert(n.includes('terrainDepositColor')&&n.includes('terrainDepositNormal'))
    for(const old of ['map','normalMap','roughnessMap','terrainTrailColor','terrainRockColor','terrainTrailNormal','terrainRockNormal','terrainDepositRoughness'])assert(!n.includes(old),old)
   }
   const a=results.find(r=>r.id==='baseline')
   if(a){
    assert.equal(a.seed,row.seed);assert.equal(a.deposit,row.deposit);assert.equal(a.terrainMeshes,row.terrainMeshes)
    assert.equal(a.clock,row.clock);assert.deepEqual(a.weather,row.weather);assert.deepEqual(a.player,row.player)
    assert.deepEqual(a.frames.map(f=>f.camera),row.frames.map(f=>f.camera))
    const immutable=r=>r.geometry.map(({geometryId,geometryUUID,...g})=>g)
    assert.deepEqual(immutable(a),immutable(row),'actual terrain immutable geometry bytes')
    for(let i=0;i<a.frames.length;i++){const x=a.frames[i],y=row.frames[i];for(const k of ['projection','inverse','fov','near','far','settled'])assert.deepEqual(x[k],y[k],x.label+' '+k)
     assert.deepEqual(x.drawDetails.map(d=>d.filter(q=>q.pass==='Linear HDR')),y.drawDetails.map(d=>d.filter(q=>q.pass==='Linear HDR')),x.label+' exact drawn indices/groups')
    }
    for(const program of row.programs)assert(program.count<=a.programs.find(x=>x.outside===program.outside).count-4)
    for(let i=0;i<a.frames.length;i++)assert.deepEqual(a.frames[i].draw.map(d=>d['Linear HDR']),row.frames[i].draw.map(d=>d['Linear HDR']))
   }
  }
  console.log('Spatial native terrain',id,quality,row.programs.map(p=>({count:p.count,outside:p.outside,deposit:p.deposit})),row.residency,errors)
  await p.close()
 }
}finally{await browser.close()}
