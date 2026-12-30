import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {climate,waves} from '@travessia/engine'
import {atmosphereDome,volume,weather,daylight,waterSurface,dispose,defineCloudProfile,sampleCloudProfile,defineStormAppearance,sampleStormAppearance,defineRainFogDensity,sampleRainFogDensity} from '@travessia/engine/graphics'
import {divinaCloudProfile,shownDivinaCloudProfile,divinaStormAppearance,divinaRainFogDensity} from '../games/divina-comedia/src/cloud-profile.js'
import {skyDome} from '../games/divina-comedia/src/ceu.js'
const profile=defineCloudProfile(shownDivinaCloudProfile),finalProfile=defineCloudProfile(divinaCloudProfile)
const close=(a,b)=>Math.abs(a-b)<1e-10
const profileKeys=['coverage','densityBias','formationScale']
const modes=['clear','rain','storm','fog']
const shape=(state,name)=>{const value=sampleCloudProfile(profile,state);for(const key of profileKeys)assert(close(value[key],profile[name][key]),key)}
test('bounded declarative profiles are immutable, reject unknown controls and preserve continuous authoritative fronts',()=>{
 assert(Object.isFrozen(profile)&&Object.isFrozen(profile.clear))
 assert.equal(defineCloudProfile(profile),profile)
 assert.throws(()=>defineCloudProfile({...divinaCloudProfile,script:'x'}),/Invalid/)
 for(const bad of [{coverage:1.1},{densityBias:-.26},{formationScale:0},{formationScale:Infinity},{foo:1}]){
  assert.throws(()=>defineCloudProfile({...divinaCloudProfile,clear:{...divinaCloudProfile.clear,...bad}}),/Invalid/)
 }
 const c=climate({seed:234890,hour:11}),out={}
 let last=sampleCloudProfile(profile,c.state)
 for(const mode of ['clear','rain','storm','fog','clear']){
  c.set(mode)
  const at=c.state.time
  for(let i=0;i<=180;i++){
   const state=c.update(at+i/60),snapshot={...state}
   const v=sampleCloudProfile(profile,state,out)
   assert.equal(v,out);assert.deepEqual(state,snapshot)
   for(const key of profileKeys)assert(Math.abs(v[key]-last[key])<.02,'Discontinuous cloud parameter: '+key)
   last={...v}
  }
  shape(c.state,mode)
 }
 const before={...last},at=c.state.time;c.set('rain')
 assert.deepEqual(sampleCloudProfile(profile,c.update(at)),before)
 c.update(at+.9);const interrupted=sampleCloudProfile(profile,c.state);c.set('storm')
 assert.deepEqual(sampleCloudProfile(profile,c.update(c.state.time)),interrupted)
 assert.throws(()=>sampleCloudProfile(profile,{rain:2,fog:0,storm:0}),RangeError)
})
test('existing sky/water share cloud uniforms; native lighting, fog, rain, wind, day and reflection clock are invariant',()=>{
 const setups=[undefined,profile].map(cloudProfile=>{
  const scene=new T.Scene();scene.fog=new T.FogExp2(0x426679,.024)
  const sky=atmosphereDome(scene,{clouds:volume(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],offset:.3,speed:.00092,cover:1,cloudProfile})
  const rig=daylight(scene,{sky:sky.uniforms,quality:0}),apply=weather(scene,{sky,rig,quality:0,nightPalette:true,flashes:false})
  const geometry=new T.PlaneGeometry();geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
  const water=waterSurface(scene,{geometry,field:waves([[1,0,1,.3]]),sky:sky.uniforms,ripples:new T.Texture()})
  for(const name of ['cloudCover','cloudDensityBias','cloudFormationScale','starDir','drift'])assert.equal(water.mesh.material.uniforms[name],sky.uniforms[name])
  return {scene,sky,rig,apply,water}
 })
 const c=climate({seed:234890,hour:11})
 try{
  for(const mode of modes){
   c.set(mode);const s=c.update(c.state.time+3),snapshot={...s}
   for(const {apply,water} of setups){apply(s);water.update(s.time)}
   assert.deepEqual(s,snapshot)
   const [old,next]=setups
   for(const key of ['pole','horizon','glow','cloudDark','cloudLight','starDir'])assert.deepEqual(old.sky.uniforms[key].value.toArray(),next.sky.uniforms[key].value.toArray(),key)
   for(const key of ['overcast','rain','swell','waterLight','night','drift'])assert.equal(old.sky.uniforms[key].value,next.sky.uniforms[key].value,key)
   assert.equal(old.sky.uniforms.cloudCover.value,1)
   assert.equal(old.sky.uniforms.cloudDensityBias.value,0);assert.equal(old.sky.uniforms.cloudFormationScale.value,1)
   const sampled=sampleCloudProfile(profile,s)
   assert.equal(next.sky.uniforms.cloudCover.value,sampled.coverage)
   assert.equal(next.sky.uniforms.cloudDensityBias.value,sampled.densityBias)
   assert.equal(next.sky.uniforms.cloudFormationScale.value,sampled.formationScale)
   assert.deepEqual(old.scene.fog.color.toArray(),next.scene.fog.color.toArray())
   assert.equal(old.scene.fog.density,next.scene.fog.density)
   assert.equal(old.rig.sun.intensity,next.rig.sun.intensity);assert.equal(old.rig.hemisphere.intensity,next.rig.hemisphere.intensity)
   assert.equal(old.scene.getObjectByName('Rain').geometry.drawRange.count,next.scene.getObjectByName('Rain').geometry.drawRange.count)
  }
 }finally{for(const {scene} of setups)dispose(scene)}
})

// CPU oracle for the exact authored 64^3 volume + existing five shader
// samples. This measures opacity contribution, not simulated cloud volume,
// and deliberately does not claim native GPU or final rendered exposure.
function maskOracle(tex,seed,state,values){
 const n=tex.image.width,data=tex.image.data,wrap=x=>((x%n)+n)%n
 function sample(p){
  const q=p.map(x=>x*n-.5),i=q.map(Math.floor),f=q.map((x,k)=>x-i[k]);let a=0
  for(let z=0;z<2;z++)for(let y=0;y<2;y++)for(let x=0;x<2;x++)
   a+=(x?f[0]:1-f[0])*(y?f[1]:1-f[1])*(z?f[2]:1-f[2])*data[wrap(i[0]+x)+n*(wrap(i[1]+y)+n*wrap(i[2]+z))]/255
  return a
 }
 const drift=(seed%4096)/4096+state.windTravel*.00092,overcast=values.skyOvercast??Math.min(1,state.rain*.69+state.fog*.48+state.storm*.15)
 let total=0,count=0
 for(let y=0;y<20;y++){const h=.1+.9*(y+.5)/20,r=Math.sqrt(1-h*h)
  for(let i=0;i<80;i++){const phi=2*Math.PI*(i+.5)/80,d=[r*Math.cos(phi),h,r*Math.sin(phi)]
   const p=d.map((x,k)=>x*[.091,.052,.091][k]*values.formationScale/(h+.27)+[drift,.24,drift*.4][k])
   const layer=[1,2.13,4.5,9.8,21].reduce((sum,f,j)=>sum+sample(p.map(v=>v*f))*[.52,.255,.13,.065,.03][j],0)
   const t=Math.max(0,Math.min(1,(layer+values.densityBias+.23*overcast-.37)/.30))
   total+=values.coverage*t*t*(3-2*t)*.95;count++
  }
 }
 return total/count
}
test('actual volume coverage separates clear, rain and storm without more samples or flattening fog',()=>{
 const tex=volume(),reports=[]
 try{
  for(const seed of [234890,42,918721]){
   const report={}
   for(const mode of modes){
    const c=climate({seed,hour:11});c.set(mode);const s=c.update(4.5)
    report[mode]={legacy:maskOracle(tex,seed,s,{coverage:1,densityBias:0,formationScale:1}),profile:maskOracle(tex,seed,s,sampleCloudProfile(profile,s))}
   }
   assert(report.clear.profile<report.clear.legacy*.65&&report.clear.profile>.10)
   assert(report.rain.profile>.60&&report.storm.profile>.85&&report.storm.profile>report.rain.profile+.1)
   assert(Math.abs(report.fog.profile-report.fog.legacy)<.09)
   reports.push({seed,...report})
  }
 }finally{tex.dispose()}
 console.log('actual volume analytic cloud-mask samples',JSON.stringify(reports))
})

test('actual Divina sky builder declares the authored profile by default; generic dome remains optional',()=>{
 const scene=new T.Scene(),tex=volume()
 const sky=skyDome(scene,tex,{region:{sky:0},i:0,seed:234890},0x071321,0x223e49)
 try{
  assert.deepEqual(sky.cloudProfile,finalProfile);assert.deepEqual(sky.stormAppearance,divinaStormAppearance);assert.equal(sky.rainFogDensity,.83)
  assert.equal(sky.uniforms.cloudCover.value,.78)
  assert.equal(sky.uniforms.cloudDensityBias.value,-.045)
  assert.equal(sky.uniforms.cloudFormationScale.value,1.12)
 }finally{sky.dispose();dispose(scene);tex.dispose()}
})

test('authored rain inherits shown storm sky; darker storm optics are independently bounded and preserve physical weather/flash',()=>{
 const storm=defineStormAppearance(divinaStormAppearance)
 assert.throws(()=>defineStormAppearance({...divinaStormAppearance,skyLight:.1}),RangeError)
 assert.throws(()=>defineStormAppearance({...divinaStormAppearance,fogDensity:.3}),RangeError)
 assert.throws(()=>defineCloudProfile({...divinaCloudProfile,clear:shownDivinaCloudProfile.clear}),RangeError)
 assert.throws(()=>sampleStormAppearance(storm,NaN),RangeError)
 assert.deepEqual(sampleStormAppearance(storm,0),{skyLight:1,fogLight:1,fogDensity:1,ambientLight:1})
 assert.deepEqual(sampleStormAppearance(storm,1),storm)
 const make=(cloudProfile,stormAppearance,rainFogDensity)=>{
  const scene=new T.Scene();scene.fog=new T.FogExp2(0x426679,.024)
  const sky=atmosphereDome(scene,{clouds:volume(),pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],offset:.3,speed:.00092,cloudProfile,stormAppearance,rainFogDensity})
  const rig=daylight(scene,{sky:sky.uniforms,quality:0}),apply=weather(scene,{sky,rig,quality:0,nightPalette:true})
  return {scene,sky,rig,apply}
 }
 const shown=make(profile),revised=make(finalProfile,storm,divinaRainFogDensity),palette=make(finalProfile,defineStormAppearance({...storm,fogDensity:1,ambientLight:1}),divinaRainFogDensity)
 const all=[shown,revised,palette]
 const snapshot=v=>({fog:v.scene.fog.color.toArray(),density:v.scene.fog.density,hemi:v.rig.hemisphere.intensity,sun:v.rig.sun.intensity,
  horizon:v.sky.uniforms.horizon.value.toArray(),cloudDark:v.sky.uniforms.cloudDark.value.toArray(),cloudLight:v.sky.uniforms.cloudLight.value.toArray(),
  rain:v.sky.uniforms.rain.value,swell:v.sky.uniforms.swell.value,water:v.sky.uniforms.waterLight.value,drift:v.sky.uniforms.drift.value,
  shape:[v.sky.uniforms.cloudCover.value,v.sky.uniforms.cloudDensityBias.value,v.sky.uniforms.cloudFormationScale.value,v.sky.uniforms.overcast.value],
  drops:v.scene.getObjectByName('Rain').geometry.drawRange.count})
 const c=climate({seed:234890,hour:11})
 try{
  for(const mode of ['clear','rain','fog','storm']){
   c.set(mode);const s={...c.update(c.state.time+3),flash:0}
   all.forEach(v=>v.apply(s));const [a,b,p]=all.map(snapshot)
   for(const key of ['rain','swell','water','drift','sun','drops'])assert.equal(a[key],b[key],key)
   if(mode==='clear'||mode==='fog')assert.deepEqual(a,b)
   if(mode==='rain'){
    assert.deepEqual(b.shape,[1,.045,.74,1]);assert.deepEqual(a.fog,b.fog)
    assert(close(b.density/a.density,.83));assert.equal(a.hemi,b.hemi)
    assert.notDeepEqual(a.cloudDark,b.cloudDark)
   }
   if(mode==='storm'){
    assert.deepEqual(b.shape,a.shape)
    assert(close(b.density/a.density,.82)&&close(b.hemi/a.hemi,.72))
    assert(b.fog.every((v,i)=>close(v/a.fog[i],.46)))
    assert.deepEqual(p.fog,b.fog);assert.equal(p.density,a.density);assert.equal(p.hemi,a.hemi)
    assert(b.horizon.every((v,i)=>v<a.horizon[i]))
    assert(b.cloudDark.every((v,i)=>v<a.cloudDark[i]))
    all.forEach(v=>v.apply({...s,flash:.8}));const [af,bf]=all.map(snapshot)
    for(const key of ['fog','horizon','cloudDark','cloudLight'])assert(af[key].every((v,i)=>close(v-a[key][i],bf[key][i]-b[key][i])),key+' flash')
    assert(close(af.hemi-a.hemi,bf.hemi-b.hemi))
    assert.equal(af.sun,bf.sun)
    console.log('storm optical causal states',{shown:a,palette:p,full:b,flashDelta:b.fog.map((v,i)=>bf.fog[i]-v)})
   }
  }
 }finally{for(const v of all)dispose(v.scene)}
})

test('rain density adjustment is opt-in, bounded and yields continuously to severe storm',()=>{
 assert.equal(defineRainFogDensity(.83),.83)
 for(const value of [.59,1.21,NaN,null])assert.throws(()=>defineRainFogDensity(value),RangeError)
 for(const s of [{rain:0,storm:0},{rain:1,storm:1},{rain:0,storm:.4}])assert.equal(sampleRainFogDensity(.83,s),1)
 assert.equal(sampleRainFogDensity(.83,{rain:.58,storm:0}),.83)
 assert.equal(sampleRainFogDensity(undefined,{rain:.58,storm:0}),1)
 let last=sampleRainFogDensity(.83,{rain:.58,storm:0})
 for(let i=1;i<=180;i++){const v=sampleRainFogDensity(.83,{rain:.58+.42*i/180,storm:i/180});assert(v>=last&&v-last<.01);last=v}
 assert.equal(last,1)
})

test('authored elevated Divina sky defaults off while retaining regional weather and the same water projection',async()=>{
 const {Game}=await import('../games/divina-comedia/src/jogo.js'),{fresh}=await import('../games/divina-comedia/src/memoria.js')
 const {projectCloudRay}=await import('../engine/src/spatial-sky.js'),{campaignWaterBedOptics}=await import('../games/divina-comedia/src/water-presentation.js')
 const g=new Game({...fresh('Céu elevado'),origin:'fire',seeds:{0:42,1:43}})
 const scene=new T.Scene(),tex=volume()
 g.time=100;g.climate.update(100,g.p.x,g.p.z,100)
 const field=g.climate.skyField().field,ground=[g.climate.sampleAt(g.p.x,g.p.z),g.climate.sampleAt(0,-43)],bytes=field.skyImage.slice(),sky=skyDome(scene,tex,g,0x071321,0x223e49)
 try{
  sky.updateSpatialWeather(g.climate.skyField())
  assert.deepEqual(sky.uniforms.spatialSkyHeights.value.toArray(),[70,116])
  assert.deepEqual(sky.uniforms.spatialSkySpeeds.value.toArray(),[1,.55]);assert.equal(sky.uniforms.spatialSkyCumulusDetail.value,0);assert.equal(sky.uniforms.spatialSkyComposition.value,0);assert.equal(sky.uniforms.spatialSkyEnabled.value,1)
  const geo=new T.PlaneGeometry(30,30).rotateX(-Math.PI/2);geo.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
  const water=waterSurface(scene,{geometry:geo,field:waves([[1,0,2,.25]]),sky:sky.uniforms,ripples:new T.Texture(),bedOptics:campaignWaterBedOptics(0)})
  assert.equal(water.mesh.material.uniforms.spatialSkyHeights,sky.uniforms.spatialSkyHeights)
  assert.equal(water.mesh.material.uniforms.spatialSkyField,sky.uniforms.spatialSkyField)
  assert.equal(water.mesh.material.defines.WATER_DEPTH_OPTICS,1)
  const skyMaterial=scene.children.find(o=>o.material?.userData.sky).material
  assert.equal(skyMaterial.defines.SPATIAL_SKY,1);assert.equal(skyMaterial.defines.SPATIAL_SKY_CUMULUS,undefined)
  assert.equal(water.mesh.material.defines.SPATIAL_SKY,1);assert.equal(water.mesh.material.defines.SPATIAL_SKY_CUMULUS_REFLECT,undefined)
  assert.equal(water.mesh.material.uniforms.spatialSkyCumulusDetail,sky.uniforms.spatialSkyCumulusDetail)
  const eye=[g.p.x,g.p.y+1.6,g.p.z],sample=[]
  for(const dy of [.45,.55,.65,.75])for(let i=0;i<120;i++){
   const a=i*2*Math.PI/120,d=[Math.cos(a)*Math.sqrt(1-dy*dy),dy,Math.sin(a)*Math.sqrt(1-dy*dy)]
   const p=projectCloudRay(eye,d,70,field,2)
   if(p.weight>.5)sample.push(g.climate.sampleAt(...p.position).rain)
  }
  assert.ok(sample.some(r=>r>=.25)&&sample.some(r=>r<=.05),'simultaneous real directional wet/clear at raised altitude')
  assert.equal(g.climate.skyField().field,field);assert.deepEqual(field.skyImage,bytes)
  assert.deepEqual([g.climate.sampleAt(g.p.x,g.p.z),g.climate.sampleAt(0,-43)],ground)
 }finally{sky.dispose();dispose(scene);tex.dispose();g.disposeMotion()}
})
