import {cumulusGLSL} from '../engine/src/cumulus-glsl.js'
import {spatialSkyGLSL} from '../engine/src/spatial-sky-glsl.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {meteorology,climate,spatialClimate} from '@travessia/engine'
import {defineSpatialSky,resolveCloudDetail,DEFAULT_CLOUD_PREFERENCE,setSceneCloudDetail,stellarCloudTransmission,sampleCloudComposition,sampleDirectionalWeather,projectCloudRay,blendSkyFields,createSpatialSkyMap} from '../engine/src/spatial-sky.js'
const profile={version:1,layers:[{height:34,speed:1},{height:64,speed:.55}],edgeCells:2}
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`)
const channels=['rain','fog','storm','cloud']
const mix=(a,b,t)=>a+(b-a)*t
function decode(f,x,z){
 const gx=Math.max(0,Math.min(f.size-1,(x-f.min)/f.cell)),gz=Math.max(0,Math.min(f.size-1,(z-f.min)/f.cell)),ix=Math.min(f.size-2,Math.floor(gx)),iz=Math.min(f.size-2,Math.floor(gz)),u=gx-ix,v=gz-iz
 const a=(iz*f.size+ix)*4,b=a+f.size*4,image=f.skyImage,n=k=>mix(mix(image[a+k],image[a+4+k],u),mix(image[b+k],image[b+4+k],u),v)/255
 return {humidity:mix(n(0),n(2),f.blend),cloud:mix(n(1),n(3),f.blend)}
}
test('two cloud layers are bounded world-space projections with actual parallax, not screen-space masks',()=>{
 const p=defineSpatialSky(profile),f=meteorology({seed:42,sky:true});assert.deepEqual(p,profile);assert.deepEqual(defineSpatialSky({...profile,cumulus:true}),{...profile,cumulus:true});assert.deepEqual(defineSpatialSky({...profile,cumulus:true,composition:true}),{...profile,cumulus:true,composition:true});assert.throws(()=>defineSpatialSky({...profile,cumulus:1}));assert.throws(()=>defineSpatialSky({...profile,composition:true}))
 for(const invalid of [{...profile,extra:true},{...profile,layers:[{height:10,speed:1},{height:60,speed:.5}]},{...profile,layers:[{height:40,speed:1},{height:44,speed:.5}]},{...profile,edgeCells:0}])assert.throws(()=>defineSpatialSky(invalid))
 const d=[.6,.8,0],a=projectCloudRay([0,2,0],d,p.layers[0].height,f,p.edgeCells),b=projectCloudRay([0,2,0],d,p.layers[1].height,f,p.edgeCells)
 assert.equal(a.weight,1);assert.equal(b.weight,1);assert.ok(b.position[0]>a.position[0]+20)
 const moved=projectCloudRay([3,2,0],d,p.layers[0].height,f,p.edgeCells);near(moved.position[0]-a.position[0],3)
 assert.equal(projectCloudRay([0,2,0],[1,0,0],34,f,2).weight,0);assert.equal(projectCloudRay([0,2,0],[.999,.01,0],34,f,2).weight,0)
})
test('optional sky image packs the existing exact two humidity/cloud snapshots with bounded quantization and no legacy overhead',()=>{
 const legacy=meteorology({seed:234890}),f=meteorology({seed:234890,sky:true}),image=f.skyImage
 assert.equal(legacy.bytes,61440);assert.equal(legacy.skyImage,undefined);assert.equal(f.bytes,65536);assert.equal(image.byteLength,4096)
 for(const t of [0,.13,.249999,.25,45.12]){f.update(t);legacy.update(t);assert.equal(f.skyImage,image);assert.deepEqual(f.windImage,legacy.windImage);assert.equal(f.fieldTime,t)
  for(const [x,z] of [[0,43],[0,5],[21,-43],[-143,-147],[125,114]]){const native=f.sample(x,z),gpu=decode(f,x,z);near(native.humidity,gpu.humidity,.5/255+1e-6);near(native.cloud,gpu.cloud,.5/255+1e-6);assert.deepEqual(native,legacy.sample(x,z))}
 }
 const adjacent=meteorology({seed:234890,originZ:-260,sky:true});adjacent.update(45.12);const a=decode(f,0,-143),b=decode(adjacent,0,117);near(a.humidity,b.humidity);near(a.cloud,b.cloud)
 assert.ok(Math.abs(Math.hypot(...f.advection)-.9)<1e-8)
})
test('directional sky consumes the real local rain envelope, forced modes neutral, no observe-time advances',()=>{
 const c=spatialClimate(climate({seed:234890}),{seed:234890,z:43,sky:true});for(let i=0;i<=45*60;i++)c.update(i/60)
 const port=c.skyField(),f=port.field,rev=f.revision,clock=c.state.time
 const dry=c.sampleAt(0,5),wet=c.sampleAt(0,43);assert.ok(dry.rain<.005&&wet.rain>.4)
 for(const [x,z] of [[0,5],[0,43],[-21,20],[14,-30]]){const raw=f.sample(x,z),local=c.sampleAt(x,z),exact=sampleDirectionalWeather(raw.humidity,raw.cloud,port),packed=decode(f,x,z),gpu=sampleDirectionalWeather(packed.humidity,packed.cloud,port)
  for(const k of channels){near(exact[k],local[k]);near(gpu[k],local[k],.012)}
 }
 assert.equal(f.revision,rev);assert.equal(c.state.time,clock);assert.equal(c.skyField(),port)
 const map=createSpatialSkyMap(),tex=map.uniforms.spatialSkyField.value;let dropped=0;tex.addEventListener('dispose',()=>dropped++)
 map.update(port);const version=tex.version;assert.equal(map.uniforms.spatialSkyEnabled.value,1);assert.equal(map.uniforms.spatialSkyTime.value,f.fieldTime)
 c.update(45.1);map.update(c.skyField());assert.equal(tex.version,version);assert.equal(map.uniforms.spatialSkyField.value,tex)
 c.update(45.25);map.update(c.skyField());assert.equal(tex.version,version+1)
 c.set('rain');c.update(48);map.update(c.skyField());assert.equal(map.uniforms.spatialSkyEnabled.value,1);assert.equal(map.uniforms.spatialSkyEnvelopeA.value.w,0);near(c.state.rain,.58);const a=c.sampleAt(0,5),b=c.sampleAt(0,43);for(const k of channels)near(a[k],b[k])
 map.dispose();map.dispose();assert.equal(dropped,1)
})
test('two adjacent authored clocks blend the actual shared field before directional sky and never snap at rebase',()=>{
 const a=spatialClimate(climate({seed:234890,hour:23}),{seed:234890,sky:true}),b=spatialClimate(climate({seed:234890,hour:17}),{seed:234890,originZ:-260,sky:true})
 a.update(45,0,-143,45);b.update(15,0,117,45)
 const aa=a.skyField(),bb=b.skyField(),first=blendSkyFields(aa,bb,aa.field,.37),second=blendSkyFields(aa,bb,bb.field,.37)
 const p=aa.field.sample(0,-143),q=bb.field.sample(0,117),x=sampleDirectionalWeather(p.humidity,p.cloud,first),y=sampleDirectionalWeather(q.humidity,q.cloud,second),pa=a.sampleAt(0,-143),pb=b.sampleAt(0,117)
 for(const k of channels){near(x[k],y[k]);near(x[k],mix(pa[k],pb[k],.37))}
 assert.equal(blendSkyFields(null,bb,bb.field,.5),null)
})

test('actual sky and water share one scene-owned texture, opt-in shader only, legacy and local light untouched',async()=>{
 const {atmosphereDome,sceneLighting,waterSurface,dispose}=await import('@travessia/engine/graphics'),{waves}=await import('@travessia/engine')
 const skyOptions={clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1]}
 const scene=new T.Scene(),legacyScene=new T.Scene()
 const sky=atmosphereDome(scene,{...skyOptions,spatialWeather:profile}),legacy=atmosphereDome(legacyScene,skyOptions)
 const opts={quality:1,fog:{color:0x223e49,density:.024},sunlight:{intensity:3.12,ambient:1.12,strength:.145,color:0xa2dafa,fill:0xc8e5ff,ground:0x2c211b},rim:{color:0xffca9d,intensity:.55,position:[5,4,16]},nightPalette:true}
 const rig=sceneLighting(scene,opts,{sky}),oldRig=sceneLighting(legacyScene,opts,{sky:legacy})
 const makeWater=(s,k,bedOptics)=>{const geometry=new T.PlaneGeometry(30,30).rotateX(-Math.PI/2);geometry.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1));return waterSurface(s,{geometry,field:waves([[1,0,2,.25]]),sky:k.uniforms,ripples:new T.Texture(),bedOptics})}
 const water=makeWater(scene,sky),oldWater=makeWater(legacyScene,legacy)
 const optical=makeWater(scene,sky,{version:1,clarity:.84,absorption:.32,rainTurbidity:1.2,caustics:.3,causticScale:.16})
 const c=spatialClimate(climate({seed:234890}),{seed:234890,z:43,sky:true});c.update(45)
 try{
  const skyMesh=scene.children.find(o=>o.material?.userData.sky),oldSky=legacyScene.children.find(o=>o.material?.userData.sky)
  assert.equal(skyMesh.material.defines.SPATIAL_SKY,1);assert.equal(water.mesh.material.defines.SPATIAL_SKY,1)
  // Composition with native bed optics, not a replacement water renderer.
  const om=optical.mesh.material
  assert.equal(om.defines.SPATIAL_SKY,1);assert.equal(om.defines.WATER_BED_OPTICS,1)
  assert.ok(om.transparent&&om.depthWrite&&om.depthTest)
  assert.equal(om.uniforms.spatialSkyField,sky.uniforms.spatialSkyField)
  assert.match(om.fragmentShader,/heavens\(r,world\)/);assert.match(om.fragmentShader,/causticGate\*causticShadow/)
  assert.equal(om.uniforms.waterLight,sky.uniforms.waterLight);assert.equal(om.uniforms.rain,sky.uniforms.rain)
  assert.equal(oldSky.material.defines?.SPATIAL_SKY,undefined);assert.equal(oldWater.mesh.material.defines.SPATIAL_SKY,undefined)
  const texture=sky.uniforms.spatialSkyField.value;assert.equal(water.mesh.material.uniforms.spatialSkyField,sky.uniforms.spatialSkyField)
  rig.applyWeather(c.state,c.skyField());oldRig.applyWeather(c.state)
  assert.equal(rig.rig.sun.intensity,oldRig.rig.sun.intensity);assert.equal(rig.rig.hemisphere.intensity,oldRig.rig.hemisphere.intensity);assert.deepEqual(scene.fog.color.toArray(),legacyScene.fog.color.toArray());assert.equal(sky.uniforms.rain.value,legacy.uniforms.rain.value)
  assert.equal(sky.uniforms.spatialSkyEnabled.value,1);assert.deepEqual(sky.uniforms.spatialSkyHeights.value.toArray(),[34,64]);assert.deepEqual(sky.uniforms.spatialSkySpeeds.value.toArray(),[1,.55])
  assert.equal(sky.uniforms.spatialSkyTime.value,c.field.fieldTime);assert.equal(sky.uniforms.spatialSkyNoiseOffset.value,c.field.skyNoiseOffset)
  assert.match(water.mesh.material.fragmentShader,/heavens\(r,world\)/);assert.match(skyMesh.material.fragmentShader,/heavens\(normalize\(ray\),cameraPosition\)/)
  assert.equal((skyMesh.material.fragmentShader.split('vec4 cumulusClimate')[0].match(/texture2D\(spatialSkyField,uv\)/g)??[]).length,1)
  assert.match(skyMesh.material.fragmentShader,/spatialColor\(0,overcast,storm,rain\)/)
  assert.deepEqual(sky.uniforms.spatialSkyPrecipitationRain.value.toArray(),[1,1])
  assert.deepEqual(sky.uniforms.spatialSkyPrecipitationStorm.value.toArray(),[1,1])
  // Geometry must never snap to a fixed radius or rescale world phase
  // by the sampled local weather; grazing detail fades into actual haze.
  assert.match(skyMesh.material.fragmentShader,/vec2 world=hit\+spatialSkyOrigin/)
  assert.match(skyMesh.material.fragmentShader,/visibility=smoothstep\(\.16,\.34,ray.y\)/)
  assert.doesNotMatch(skyMesh.material.fragmentShader,/min\(distance,300\.\)|detail\*low\.shape\.z|detail\*high\.shape\.z/)
  const shader=skyMesh.material.fragmentShader,body=shader.split('float lowBody=')[1].split('float lowDensity=')[0],high=shader.split('float highBody=')[1].split('float highDensity=')[0];assert.equal((body.match(/mistNoise\(/g)??[]).length+(high.match(/mistNoise\(/g)??[]).length,5)
  assert.match(skyMesh.material.fragmentShader,/depthStep=cloudCoordinates\(ray\*\(halfThickness\/max/)
  assert.match(skyMesh.material.fragmentShader,/lowCover=1\.-exp\(-lowDensity/)
  assert.match(skyMesh.material.fragmentShader,/highCover=1\.-exp\(-highDensity/)
  let removed=0;texture.addEventListener('dispose',()=>removed++);sky.dispose();dispose(scene);assert.equal(removed,1)
 }finally{dispose(legacyScene)}
})

test('directional day/night precipitation grades are mixed by solar time only, not by local rain',async()=>{
 const {atmosphereDome,sceneLighting,dispose}=await import('@travessia/engine/graphics')
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],spatialWeather:profile})
 const grade={version:1,rain:{direct:.72,ambient:.46,fill:.60,sky:.64,fog:.62,water:.75,fogDensity:1.18},storm:{direct:.45,ambient:.31,fill:.36,sky:.45,fog:.42,water:.62,fogDensity:1.28},night:{rain:{direct:.20,ambient:.30,fill:.30,sky:.45,fog:.40,water:.40},storm:{direct:.05,ambient:.10,fill:.10,sky:.20,fog:.18,water:.20}}}
 const opts={quality:1,fog:{color:0x223e49,density:.024},sunlight:{intensity:3.12,ambient:1.12,strength:.145,color:0xa2dafa,fill:0xc8e5ff,ground:0x2c211b},rim:{color:0xffca9d,intensity:.55,position:[5,4,16]},nightPalette:true,precipitationLighting:grade}
 const rig=sceneLighting(scene,opts,{sky})
 try{
  const c=spatialClimate(climate({seed:234890,hour:23}),{seed:234890,z:43,sky:true,frontProfile:'coherent-v1'})
  for(const time of [1,45,975])for(const mode of ['clear','rain','storm']){
   c.set(mode);c.update(time,c.state.x??0,43,time)
   rig.applyWeather(c.state,c.skyField())
   for(const kind of ['rain','storm']){
    const u=kind==='rain'?sky.uniforms.spatialSkyPrecipitationRain:sky.uniforms.spatialSkyPrecipitationStorm
    for(const [i,k] of ['sky','direct'].entries())near(u.value.getComponent(i),mix(grade.night[kind][k],grade[kind][k],c.state.day))
   }
  }
  const mat=scene.children.find(o=>o.material?.userData.sky).material
  assert.match(mat.fragmentShader,/color\*=index==4\?grade\.y:grade\.x;/)
  assert.doesNotMatch(mat.fragmentShader,/color\*=mix\(1\.,index==4/)
 }finally{sky.dispose();dispose(scene)}
})

test('bounded cumulus lobes remain in the authored world cell and optical ray interval is finite',()=>{
 const intersect=(origin,ray,center,radii)=>{
  const p=origin.map((x,i)=>(x-center[i])/radii[i]),d=ray.map((x,i)=>x/radii[i])
  const a=d.reduce((s,x)=>s+x*x,0),b=d.reduce((s,x,i)=>s+x*p[i],0),c=p.reduce((s,x)=>s+x*x,0)-1
  const delta=b*b-a*c
  if(delta<0)return null
  return [(-b-Math.sqrt(delta))/a,(-b+Math.sqrt(delta))/a]
 }
 assert.deepEqual(intersect([0,-10,0],[0,1,0],[0,0,0],[3,4,5]),[6,14])
 assert.equal(intersect([4,-10,0],[0,1,0],[0,0,0],[3,4,5]),null)
 for(const storm of [0,.5,1])for(let j=0;j<=100;j++){
  const v=j/100,r=[12+(15.7-12)*storm,7.1+(8.4-7.1)*storm,10.5+(15.5-10.5)*storm].map(x=>x*((.75+.25*v)*(1-storm)+(.91+.09*v)*storm))
  const [x,y,z]=r,c=Math.cos(v*Math.PI*2),s=Math.sin(v*Math.PI*2)
  const lobes=[[[0,-.18*y,0],[x,.8*y,(.92+.08*storm)*z]],[[-.36*x,.62*y,.12*z],[.62*x,.83*y,.68*z]],[[.37*x,.25*y,-.23*z],[.61*x,.77*y,.63*z]],[[.11*x,.72*y,.37*z],[.54*x,.74*y,.57*z]],[[-.11*x,-.37*y,-.45*z],[.53*x,.53*y,.51*z]],[[.49*x,-.13*y,.25*z],[.45*x,.58*y,.47*z]],[[-.29*x,.99*y,-.19*z],[.36*x,.48*y,.39*z]]]
  for(const [i,[[baseX,oy,baseZ],[sx,sy,sz]]] of lobes.entries()){
   const cornerX=(i===1||i===4||i===6)?-1:1,cornerZ=(i===1||i===3||i===5)?1:-1,w=i>0?storm*.85:0,ox=baseX*(1-w)+cornerX*x*.32*w,oz=baseZ*(1-w)+cornerZ*z*.32*w
   const rx=Math.abs(c*ox+s*oz),rz=Math.abs(-s*ox+c*oz);const sxBound=Math.min(sx,(16.4-rx)/1.04),szBound=Math.min(sz,(16.4-rz)/1.04);assert.ok(rx+sxBound*1.04+.45<17)
   assert.ok(rz+szBound*1.04+.45<17)
   assert.ok(Math.abs(oy*(.85+.24*v))+sy*1.04+1.8<16)
  }
 }
})

test('ordered cumulus transmission stays continuous at a tangent and shares one density sample budget',()=>{
 const over=(front,back)=>front+(1-front)*back
 for(const a of [0,.001,.25,.5,.98,1])for(const b of [0,.1,.8,1]){
  near(over(a,b),1-(1-a)*(1-b))
  assert.ok(over(a,b)>=a&&over(a,b)>=b&&over(a,b)<=1)
  assert.ok(Math.abs(over(a,b)-over(0,b))<=a+1e-6)
 }
 assert.match(cumulusGLSL,/inout int budget/)
 assert.match(cumulusGLSL,/if\(distance.a>=1.\)continue;[\s\S]*?mistNoise\(cloudCoordinates\(p\)\*\.024\);budget--/)
 assert.match(spatialSkyGLSL,/int budget=steps/)
 assert.match(spatialSkyGLSL,/cumulusRender\(hit.back,d,starDir,budget,steps\)/)

})

test('cloud detail is an authored graphics preference independent of climate and supports legacy off',()=>{
 assert.equal(DEFAULT_CLOUD_PREFERENCE,0)
 for(let quality=0;quality<=2;quality++){
  assert.equal(resolveCloudDetail(quality),0)
  assert.equal(resolveCloudDetail(quality,0),0);assert.equal(resolveCloudDetail(quality,1),1)
  assert.equal(resolveCloudDetail(quality,2),quality+1);assert.equal(resolveCloudDetail(quality,3),3)
 }
 for(const bad of [-1,4,.5,'auto'])assert.throws(()=>resolveCloudDetail(1,bad))
})
test('missing cloud preference defaults off without overwriting any valid stored choice',async()=>{
 const {validatedPreferences,preferenceRecord}=await import('@travessia/engine')
 const defaults={quality:1,cloudDetail:DEFAULT_CLOUD_PREFERENCE},ranges={quality:{min:0,max:2,integer:true},cloudDetail:{min:0,max:3,integer:true}}
 for(const saved of [null,undefined,{}, {quality:2},{cloudDetail:null},{cloudDetail:'1'},{cloudDetail:1.5},{cloudDetail:-1},{cloudDetail:4}]){
  const resolved=validatedPreferences(defaults,saved,ranges);assert.equal(resolved.cloudDetail,0)
  assert.equal(preferenceRecord(saved,resolved).cloudDetail,0)
 }
 // A persisted economical value may have been implicit or an explicit
 // choice: no historical marker can distinguish them. Preserve it exactly.
 for(const choice of [0,1,2,3])for(const quality of [0,1,2]){
  const saved={quality,cloudDetail:choice,otherFuturePreference:true},resolved=validatedPreferences(defaults,saved,ranges)
  assert.equal(resolved.cloudDetail,choice);assert.equal(resolved.quality,quality)
  const persisted=preferenceRecord(saved,resolved);assert.deepEqual(persisted,saved)
  assert.equal(validatedPreferences(defaults,JSON.parse(JSON.stringify(persisted)),ranges).cloudDetail,choice)
  assert.equal(resolveCloudDetail(quality,resolved.cloudDetail),choice===2?quality+1:choice)
 }
})

test('composition is continuous in real region humidity/cloud/rain, preserves stratus in storm and admits scattered cumulus',()=>{
 const dry={rain:0,storm:0},wet={rain:1,storm:1}
 const a=sampleCloudComposition(.1,.1,dry),b=sampleCloudComposition(.9,.9,dry),c=sampleCloudComposition(.9,.9,wet)
 assert.ok(a.stratus>b.stratus&&a.convection<b.convection);assert.ok(c.stratus>.70&&c.convection>b.convection)
 let previous
 for(let i=0;i<=1000;i++){
  const t=i/1000,r=sampleCloudComposition(t,t,{rain:t,storm:t},1)
  assert.ok(r.stratus>=0&&r.stratus<=1&&r.convectiveOccupancy>=0&&r.convectiveOccupancy<=1)
  if(previous)assert.ok(Object.keys(r).every(k=>Math.abs(r[k]-previous[k])<.01))
  previous=r
 }
 assert.deepEqual(sampleCloudComposition(.1,.9,dry,0),sampleCloudComposition(.9,.1,dry,0))
 assert.match(spatialSkyGLSL,/float weight=\(1\.-lowCover\)\*stratus.a\*stratusWeight/)
 assert.match(cumulusGLSL,/presence=smoothstep\(choice-\.12,choice\+\.12,occupancy\)/)
})

test('all cloud tiers share composition/quality with water while explicit off compiles only original spatial sky',async()=>{
 const {atmosphereDome,waterSurface,dispose}=await import('@travessia/engine/graphics'),{waves}=await import('@travessia/engine')
 const opts={clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],spatialWeather:{...profile,cumulus:true,composition:true}}
 for(let detail=0;detail<=3;detail++){
  const scene=new T.Scene(),sky=atmosphereDome(scene,{...opts,cloudDetail:detail})
  try{
   const geo=new T.PlaneGeometry(30,30).rotateX(-Math.PI/2);geo.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
   const water=waterSurface(scene,{geometry:geo,field:waves([[1,0,2,.25]]),sky:sky.uniforms,ripples:new T.Texture(),bedOptics:{version:1,clarity:.8,absorption:.5,rainTurbidity:.3,caustics:.3,causticScale:.16}})
   const m=scene.children.find(o=>o.material?.userData.sky).material,w=water.mesh.material
   assert.equal(m.defines.SPATIAL_SKY,1);assert.equal(w.defines.SPATIAL_SKY,1)
   assert.equal(m.defines.SPATIAL_SKY_CUMULUS,detail?1:undefined);assert.equal(w.defines.SPATIAL_SKY_CUMULUS_REFLECT,detail?1:undefined)
   assert.equal(m.defines.SPATIAL_SKY_COMPOSITION,detail?1:undefined);assert.equal(w.defines.SPATIAL_SKY_COMPOSITION,detail?1:undefined)
   for(const key of ['spatialSkyField','spatialSkyCumulus','spatialSkyComposition','spatialSkyCumulusDetail'])assert.equal(w.uniforms[key],sky.uniforms[key])
   assert.equal(sky.uniforms.spatialSkyCumulusDetail.value,detail)
   assert.equal(sky.uniforms.spatialSkyCumulus.value,detail?1:0)
   assert.equal(sky.uniforms.spatialSkyComposition.value,detail?1:0)
  }finally{sky.dispose();dispose(scene)}
 }
})

test('safe scene cloud tier changes shared sky and V2 water without reconstruction, recompiles only crossing OFF',async()=>{
 const {atmosphereDome,waterSurface,dispose}=await import('@travessia/engine/graphics'),{waves}=await import('@travessia/engine')
 const {campaignWaterBedOptics}=await import('../games/divina-comedia/src/water-presentation.js')
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],spatialWeather:{...profile,cumulus:true,composition:true},cloudDetail:0})
 try{
  const geo=new T.PlaneGeometry(30,30).rotateX(-Math.PI/2);geo.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
  const water=waterSurface(scene,{geometry:geo,field:waves([[1,0,2,.25]]),sky:sky.uniforms,ripples:new T.Texture(),bedOptics:campaignWaterBedOptics(0)}),m=scene.children.find(o=>o.material?.userData.sky).material,w=water.mesh.material
  const versions=()=>[m.version,w.version],start=versions(),children=scene.children.slice(),texture=sky.uniforms.spatialSkyField.value,material=w,geometry=water.mesh.geometry
  let disposed=0;for(const owner of [m,w,geometry,texture])owner.addEventListener('dispose',()=>disposed++)
  assert.equal(setSceneCloudDetail(scene,0),false);assert.deepEqual(versions(),start)
  assert.equal(setSceneCloudDetail(scene,1),true);assert.deepEqual(versions(),start.map(x=>x+1))
  for(const tier of [2,3,1]){assert.equal(setSceneCloudDetail(scene,tier),true);assert.deepEqual(versions(),start.map(x=>x+1));assert.equal(m.uniforms.spatialSkyCumulusDetail.value,tier);assert.equal(w.uniforms.spatialSkyCumulusDetail,m.uniforms.spatialSkyCumulusDetail)}
  assert.equal(setSceneCloudDetail(scene,1),false)
  assert.equal(setSceneCloudDetail(scene,0),true);assert.deepEqual(versions(),start.map(x=>x+2))
  assert.equal(setSceneCloudDetail(scene,0),false);assert.deepEqual(versions(),start.map(x=>x+2))
  assert.deepEqual(scene.children,children);assert.equal(water.mesh.geometry,geometry);assert.equal(water.mesh.material,material);assert.equal(sky.uniforms.spatialSkyField.value,texture);assert.equal(disposed,0)
  assert.equal(w.defines.WATER_BED_OPTICS,1);assert.equal(w.defines.WATER_DEPTH_OPTICS,1);assert.equal(w.uniforms.bodyExtinction.value,2.15);assert.ok(w.transparent&&w.depthWrite&&w.depthTest)
  for(const key of ['SPATIAL_SKY_CUMULUS','SPATIAL_SKY_CUMULUS_REFLECT','SPATIAL_SKY_COMPOSITION'])assert.equal(w.defines[key],undefined)
  assert.throws(()=>setSceneCloudDetail(scene,4),RangeError)
 }finally{sky.dispose();dispose(scene)}
})

test('stars use direct transmission through both optical cloud columns, not diffuse color blend',async()=>{
 const {atmosphere}=await import('../engine/src/sky.js')
 assert.equal(stellarCloudTransmission(0,0),1)
 assert.equal(stellarCloudTransmission(1,0),0);assert.equal(stellarCloudTransmission(0,1),0)
 assert.ok(stellarCloudTransmission(.03)>.78)
 assert.ok(stellarCloudTransmission(.5)<.004)
 assert.ok(stellarCloudTransmission(.3,.4)<.001)
 for(let i=1;i<=100;i++){const a=i/100,b=(i-1)/100;assert.ok(stellarCloudTransmission(a)<=stellarCloudTransmission(b));assert.ok(stellarCloudTransmission(a,.2)<=stellarCloudTransmission(a))}
 assert.throws(()=>stellarCloudTransmission(-.1),RangeError)
 assert.match(spatialSkyGLSL,/stellarCloudTransmission\(lowCoverage\*lowCover\*low.visibility,high.shape.x\*highCover\*high.visibility\)/)
 assert.match(spatialSkyGLSL,/sky=mix\(sky,lowLight,[^;]+;[\s\S]*?float stars=.*starTransmission;[\s\S]*?mistNoise\(d\*3\.7\)/)
 assert.match(atmosphere,/sky=mix\(sky,color,cloudCover\*cover\*\(\.95-\.38\*disk\)\);\s*float stars=night\*stellarCloudTransmission\(cloudCover\*cover,0\.\)/)
 assert.match(atmosphere,/t\*=t;t\*=t;return t\*t;/)
})
