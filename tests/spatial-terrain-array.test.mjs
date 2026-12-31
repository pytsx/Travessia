import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {meteorology} from '../engine/src/spatial-climate.js'
import {proceduralTerrainMaterial} from '../engine/src/terrain-procedural.js'
import {terrainMoistureProjection} from '../engine/src/terrain-moisture-projection.js'
import {forestMaterialProfile,forestMaterialFormation} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {soilSteps,regionalTerrainMoistureBinding,continuationFor} from '../games/divina-comedia/src/paisagem.js'
import {extent} from '../games/divina-comedia/src/relevo.js'
import {finishSteps} from '../engine/src/preparation.js'
import {dispose} from '../engine/src/meshes.js'
const seed=234890,f=meteorology({seed,cell:26,frontProfile:'air-mass-v2'}),formation=forestMaterialFormation({climate:{field:f}})
const bounds={minX:-20,maxX:20,minZ:-20,maxZ:20}
const compile=(m,cap=16)=>{const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};m.onBeforeCompile(shader,{capabilities:{maxTextures:cap}});return shader}

test('legacy terrain and baked v2/deposit shader plus maps are byte-identical',()=>{
 const recipe={seed,...forestMaterialProfile({climate:{field:f}})}
 for(const [options,expected] of [
  [{recipe:{seed},quality:0},'5a8fa459b0a05e1472210f6915c93a2440d5e178ef9c4d41efe8ad10fdb25d6e'],
  [{recipe,quality:0,regionalWetness:{bounds}},'12d48a0987dcc16e2d840c19f21ae6003be17443181cb752dcf367cb1aa59aa4'],
  [{recipe,quality:0,regionalWetness:{bounds},depositMaterial:'river-sand'},'0c8e2071a960886e24968cc6502ffb02a52c7a88ef050e0441ec2a9e7dc851a7']
 ]){
  const m=proceduralTerrainMaterial(options)
  try{const shader=compile(m.material),h=createHash('sha256')
   for(const map of m.maps)h.update(map.image.data)
   h.update(shader.vertexShader).update(shader.fragmentShader);assert.equal(h.digest('hex'),expected)
   assert(!m.material.userData.spatialTerrain)
  }finally{m.release()}
 }
})

test('one RG8 projection retains immutable habitat while existing R8 physical receipts update or disable',()=>{
 const projection=terrainMoistureProjection({bounds,formationAt:(x,z)=>x<0?0:1})
 const original=terrainMoistureProjection({bounds})
 try{
  const cuts=()=>Array.from(projection.texture.image.data).filter((_,i)=>i%2===1)
  const staticBefore=cuts(),source={tick:15,sampleAt(x,z){return {ix:Math.floor(x/10),iz:Math.floor(z/10),tick:15,moisture:x<0?.2:.8}}}
  assert.equal(projection.texture.format,T.RGFormat);assert.equal(original.texture.format,T.RedFormat)
  assert.equal(projection.bytes,original.bytes*2)
  assert(projection.update(source));assert(original.update(source))
  assert.deepEqual(Array.from(projection.texture.image.data).filter((_,i)=>i%2===0),Array.from(original.texture.image.data))
  assert.deepEqual(cuts(),staticBefore)
  assert.equal(projection.sampleFormationAtGlobal(-5,5),0);assert.equal(projection.sampleFormationAtGlobal(5,5),1)
  assert.equal(projection.sampleFormationAtGlobal(0,5),.5)
  assert.equal(projection.sampleFormationAtGlobal(9999,0),0)
  assert.equal(projection.sampleAtGlobal(5,5),original.sampleAtGlobal(5,5))
  const prev=projection.texture.image.data.slice()
  assert.equal(projection.update(null),false);assert.deepEqual(projection.texture.image.data,prev)
  assert.equal(projection.sampleFormationAtGlobal(5,5),1)
 }finally{projection.dispose();original.dispose()}
})

test('two separate sRGB/linear arrays replace all layered lookups while preserving packed deposit and leases',()=>{
 const m=proceduralTerrainMaterial({recipe:{seed,...forestMaterialProfile({climate:{field:f}},{spatial:true})},quality:0,
  regionalWetness:{bounds,formationAt:formation},depositMaterial:'river-sand'})
 const disposed=new Map(m.maps.map(t=>[t,0]))
 for(const t of disposed.keys())t.addEventListener('dispose',()=>disposed.set(t,disposed.get(t)+1))
 try{
  const a=compile(m.material),u=a.uniforms,colors=u.terrainMaterialColors.value,linear=u.spatialMossSignals.value
  assert.equal(colors.colorSpace,T.SRGBColorSpace);assert.equal(linear.colorSpace,T.NoColorSpace)
  assert.equal(colors.image.depth,3);assert.equal(linear.image.depth,6)
  assert(colors.generateMipmaps&&linear.generateMipmaps)
  const bytes=128*128*4
  for(let i=0;i<3;i++){
   assert.deepEqual(colors.image.data.subarray(i*bytes,(i+1)*bytes),m.maps[i*3].image.data)
   assert.deepEqual(linear.image.data.subarray(i*bytes,(i+1)*bytes),m.maps[i*3+1].image.data)
  }
  for(const name of ['terrainTrailColor','terrainRockColor','terrainTrailNormal','terrainRockNormal','terrainTrailRoughness','terrainRockRoughness'])assert(!Object.hasOwn(u,name))
  assert.doesNotMatch(a.fragmentShader,/texture2D\(\s*(?:normalMap|map|terrainTrailColor|terrainRockColor|terrainTrailNormal|terrainRockNormal),/)
  assert.match(a.fragmentShader,/spatialMoss\(texture\(spatialMossSignals,vec3\(tsUV,3\./)
  assert.match(a.fragmentShader,/spatialCoatHeight\*=1\.-terrainDepositBlend/)
  assert.match(a.fragmentShader,/textureGrad\(terrainDepositNormal,/)
  assert(u.terrainDepositColor.value===m.maps[9]);assert(u.terrainDepositNormal.value===m.maps[10])
  assert(!m.material.userData.terrainDepositUnavailable)
  assert.equal(m.material.userData.spatialTerrain.textureBytes,786420)
  // The old capability-deficient path still disables only the already
  // unsupported deposit. New arrays do not require another sampler.
  const fallback=compile(m.material,15)
  assert(!fallback.uniforms.terrainDepositColor)
  assert(fallback.uniforms.spatialMossSignals)
  assert.equal(m.material.userData.terrainDepositUnavailable.required,16)
 }finally{m.release();m.release()}
 assert([...disposed.values()].every(n=>n===1),'each owned resource retired exactly once')
})

const data=()=>({...fresh('Materiais espaciais'),origin:'fire',seeds:{0:seed,1:234891}})
function renderSoil(g){
 const scene=new T.Scene(),placeholder=new T.Texture(),
  a={tex:{tiles:Array(7).fill(placeholder)},mesh(s,geo,material){const m=new T.Mesh(geo,material);s.add(m);return m}}
 const draw=finishSteps(soilSteps(scene,a,g,{intersectsBox:()=>false},0))
 const native=scene.children[0],cam=new T.PerspectiveCamera(64,1.6,.05,280);cam.position.set(0,8,12);cam.lookAt(0,0,0);cam.updateMatrixWorld()
 const lit=compile(native.material[0]),outside=compile(native.material[1]),continuations=scene.children.filter(o=>o.name==='Visual river bank continuation')
 assert.equal(continuations.length,2)
 const u=lit.uniforms,grid=u.terrainMoistureGrid.value,tr=u.terrainMoistureTransform.value
 for(const variant of [outside,...continuations.map(m=>compile(m.material))]){
  assert.equal(variant.uniforms.terrainMoistureGrid.value,grid)
  assert.equal(variant.uniforms.terrainMaterialColors.value,u.terrainMaterialColors.value)
  assert.equal(variant.uniforms.spatialMossSignals.value,u.spatialMossSignals.value)
 }
 const cell=(x,z,k)=>{const px=Math.floor((x/5*tr.x+tr.z)*grid.image.width),pz=Math.floor((z/5*tr.y+tr.w)*grid.image.height);return grid.image.data[(pz*grid.image.width+px)*2+k]/255}
 return {view:()=>draw(cam),grid,tr,cell,dispose(){dispose(scene,new Set([placeholder]));placeholder.dispose()}}
}
test('real Selva owner carries spatial habitat, physical soil and exact save/reopen across native bridge bindings',()=>{
 const prior=globalThis.location
 globalThis.location={search:'?matter=2'}
 let g,copy,next,v,other
 try{
  g=new Game(data());g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205)
  for(let i=0;i<120;i++)g.tick(1/60)
  const region=g.materialRegion,source=region.coordinator.moisture,authority=forestMaterialFormation(region)
  v=renderSoil(g);v.view()
  const points=[[-45,45],[-15,-15]],staticBefore=Array.from(v.grid.image.data).filter((_,i)=>i%2===1),physical=source.checkpoint()
  for(const [x,z] of points){
   assert(Math.abs(v.cell(x,z,1)-authority(x,z))<=.5/255+1e-8)
   assert(Math.abs(v.cell(x,z,0)-source.moistureAt(x,z))<=.5/255+1e-8)
  }
  assert(v.cell(...points[1],1)>v.cell(...points[0],1)+.12)
  assert.deepEqual(source.checkpoint(),physical)
  g.save();copy=new Game(structuredClone(g.data));other=renderSoil(copy);other.view()
  assert.deepEqual(other.grid.image.data,v.grid.image.data)
  next=prepareCampaignLink(g).next
  const nextAuthority=forestMaterialFormation(next.materialRegion)
  // The shared weather continuum has the same global habit at overlapping
  // field coordinates, even as scene origins move by 260m.
  assert(Math.abs(authority(5,-75)-nextAuthority(5,-75))<1e-12)
  next.climate.update(0,0,0,g.climate.fieldTime)
  g.materialState.activate([region,next.materialRegion],[{minX:-30,maxX:30,minZ:-188,maxZ:-72}])
  const t=g.climate.fieldTime+.25
  g.climate.update(t,0,0,t);next.climate.update(.25,0,0,t);g.materialState.step()
  v.view()
  assert.deepEqual(Array.from(v.grid.image.data).filter((_,i)=>i%2===1),staticBefore)
  assert(Math.abs(v.cell(5,-75,0)-source.moistureAt(5,-75))<=.5/255+1e-8)
  g.materialRegion=next.materialRegion;g.materialState.activate([next.materialRegion])
  next.climate.update(.5,0,0,t+.25);g.materialState.step();v.view()
  assert.deepEqual(Array.from(v.grid.image.data).filter((_,i)=>i%2===1),staticBefore)
  assert(Math.abs(v.cell(-15,-15,0)-.12)<=.5/255+1e-8)
 }finally{
  other?.dispose();copy?.disposeMotion();v?.dispose();next?.disposeMotion();g?.disposeMotion()
  if(prior===undefined)delete globalThis.location;else globalThis.location=prior
 }
})
