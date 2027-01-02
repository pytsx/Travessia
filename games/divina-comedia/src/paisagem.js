import {divinaMaterialPresentation} from './material-presentation.js'
import {observeBridgePreparation} from './bridge-preparation-probe.js'
import { wetFinish, sectors, terrainHorizon, terrainSurfaceSteps, stageTerrainSurfaceEdit, terrainBlendMaterial, ownSceneLease } from '@travessia/engine/graphics'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '@travessia/engine/procedural-terrain'
import { waterSurface } from '@travessia/engine/graphics'
import {riverContinuation,riverContinuationLand,riverContinuationNativeWater} from '@travessia/engine/river-continuation'
import * as T from '@travessia/engine/three'
import { extent, resolution } from './relevo.js'
import {tileSize} from './open-field.js'
import {finishSteps,cacheRiverBankColumns} from '@travessia/engine'
import { clamp } from './mundo.js'
import { terrainPresentation } from './terrain-presentation.js'
import {regionalTerrainProfile,forestMaterialProfile,forestMaterialFormation} from './terrain-regional-profiles.js'
import { riverMode } from './river-loop.js'
import {waterBedDepthAttribute,waterBedLight} from '@travessia/engine/water-bed-light'
import {campaignWaterBedOptics} from './water-presentation.js'

// The native authored river presentation shares the loop mode; legacy
// opt-out disables both. These strips never enter physical collision/bridge.
export const continuationFor=game=>riverMode(game)!=='legacy'?riverContinuation(game.field,{version:1,length:60,columns:24,waterColumns:30,bend:[-22,22]}):null
// Native terrain UVs are region-local x/z divided by this exact scale; river
// continuations inherit that UV basis. A scene captures its own world region
// descriptor, not the mutable player's current region during bridge rebases.
const soilUvMeters=5
export function regionalTerrainMoistureBinding(game,{extent,continuation}={}){
  const region=game.materialRegion,source=region?.coordinator?.moisture
  if(game.voxelMode||game.data.free||!game.climate.state.spatial||!region||typeof source?.sampleAt!=='function')return null
  const x=Math.max(extent,continuation?.limit??0),z=extent
  const {originX,originZ}=region
  return {projection:{bounds:{minX:originX-x,maxX:originX+x,minZ:originZ-z,maxZ:originZ+z},
    originX,originZ,uvMeters:soilUvMeters,baseline:.12},
    source:()=>region.coordinator?.moisture}
}
export function* soilSteps(scene, a, game, lights, quality=1,bedLight=null,preparation=null,pbrWorkerFactory=null) {
  const { field: f, i } = game,
    n = resolution
  // Same native bank at every vertex. The immutable x-only river/radius
  // samples are reused within this grid and its existing bed receiver.
  const sampleBank=cacheRiverBankColumns(f.bank,n+1)
  const maskAt=(x,z,normalY,sample,bank=sampleBank(x,z))=>{
      const path = Math.abs(x - f.path(z))
      const trail = 1 - clamp((path - 1.14 + 0.23 * Math.sin(x * 4.2 + z * 1.6)) * 0.83, 0, 1)
      const cliff = clamp((0.977 - normalY) * 3.5, 0, 1)
      sample[0]=Math.max(cliff, 1 - clamp((bank - 0.5) / 2.8, 0, 1), trail * 0.76)
      sample[1]=clamp((bank + 0.3) * 0.85, 0, 1)
      sample[2]=0.86 + 0.25 * trail + 0.1 * Math.cos(z * 0.41 + x * 0.38)
    }
  preparation?.mark('terrain-inputs')
  const geo=game.open?null:yield* observeBridgePreparation(terrainSurfaceSteps({field:f,extent,resolution:n,uvScale:soilUvMeters,obstacles:game.obstacles,maskAt:(x,z,normalY,sample)=>maskAt(x,z,normalY,sample)}),preparation,'terrain-grid')
  let mounted=false,owned=false,procedural=null,material=null,coverStrips=null
  const cover=f.geologyCover,pendingCoverStrips=cover===undefined?null:new Set()
  try{
  const tile = a.tex.tiles[[6, 4, 4, 1, 4, 6, 3, 3][i]]
  const params=new URLSearchParams(globalThis.location?.search)
  const {generated,detail}=terrainPresentation(i,{procedural:params.get('proceduralTerrain'),
    photoDiagnostic:typeof __TEST__!=='undefined'&&__TEST__?params.get('terrainFinish'):null})
  const continuation=continuationFor(game)
  const binding=generated?regionalTerrainMoistureBinding(game,{extent,continuation}):null
  if(cover!==undefined&&!generated)throw RangeError('Geology cover requires the native generated terrain material')
  preparation?.mark('terrain-inputs')
  if(generated){
    const options={...regionalTerrainProfile(i,game.seed>>>0),quality,
      ...(preparation?{preparationMark:preparation.mark}:{}),
      ...(binding?{regionalWetness:binding.projection}:{}),
      ...(f.terrainDeposit?{depositMaterial:f.terrainDeposit.material}:{})}
    const {structural,relations}=divinaMaterialPresentation(game,params)
    if(structural){
      const formationAt=binding&&forestMaterialFormation(game.materialRegion)
      Object.assign(options.recipe,forestMaterialProfile(game,{spatial:!!formationAt}))
      if(formationAt)options.regionalWetness={...binding.projection,formationAt,relations}
    }
    if(cover!==undefined)options.geologyCover={field:f,token:cover}
    // Only progressive next-link pixel production is off-thread.
    // Initial loading, Studio and other callers retain the synchronous API.
    procedural=pbrWorkerFactory?(yield* proceduralTerrainMaterialSteps({...options,workerFactory:pbrWorkerFactory,cooperativeFallback:true,...(preparation?{onTextureUpload:preparation.upload}:{})})):proceduralTerrainMaterial(options)
  }
  if(cover!==undefined){
    // The research field owns one immutable scalar over the native grid.
    // Check every actual receiver before mounting or leasing anything. The
    // analytic continuation does not claim the formation's history.
    procedural.validateGeologyCoverGeometry(geo)
    if(continuation){
      const weights=geo.attributes.geologyCoverWeight.array
      for(let j=0;j<=n;j++)if(weights[j*(n+1)]||weights[j*(n+1)+n])throw RangeError('Geology cover crosses native continuation boundary')
      coverStrips=riverContinuationLand(geo,continuation,(x,z,normalY,sample)=>maskAt(x,z,normalY,sample,Math.abs(z-continuation.river(x))-f.radius(x)))
      for(const strip of coverStrips)pendingCoverStrips.add(strip)
      for(const strip of coverStrips){
        strip.setAttribute('geologyCoverWeight',new T.BufferAttribute(new Uint8Array(strip.attributes.position.count),1,true))
        strip.userData.geologyCover=cover.metadata
        procedural.validateGeologyCoverGeometry(strip)
      }
    }
  }
  if(procedural){
    try{ownSceneLease(scene,()=>procedural.ownedResources,procedural.release);owned=true}
    catch(error){procedural.release();throw error}
  }
  material=procedural?.material??terrainBlendMaterial({detail,tile,rock:a.tex.tiles[i === 3 ? 1 : 5],trail:a.tex.tiles[i >= 6 ? 3 : 4],
    bumpScale:i === 3 ? 0.055 : 0.19,
    color:[0xe6c2a8, 0xfba887, 0xe5a49a, 0x9ccaea, 0xffe0bf, 0xfffacc, 0x8f9ad8, 0xfff4e7][i],
    shininess:i === 3 ? 75 : 10,specular:i === 3 ? 0x44729b : 0x191914})
  preparation?.mark('terrain-material')
  if(game.open){
    bedLight?.attach(material)
    const wet=procedural?value=>procedural.setWetness(value):wetFinish(material)
    mounted=true
    return streamSoil(scene,game,material,maskAt,bedLight,wet)
  }
  if(bedLight){waterBedDepthAttribute(geo,{surface:f.surface,bank:sampleBank});bedLight.attach(material);preparation?.mark('terrain-bed-depth')}
  const surface = a.mesh(scene, geo, material, 0, 0, 0)
  mounted=true;surface.castShadow = false
  preparation?.mark('terrain-material')
  yield
  const horizon = terrainHorizon(surface, n)
  const cull = sectors(surface, n, n, 4, 4, false, .06, lights)
  surface.userData.mirrorSectors = cull.reflected
  if(game.heightfieldVisit?.field===f){cull.enableGridPositionEdits();geo.computeBoundingBox();geo.computeBoundingSphere();const obstacles=game.obstacles;game.heightfieldVisit.attachVisual({stage:field=>stageTerrainSurfaceEdit({mesh:surface,field,extent,resolution:n,uvScale:soilUvMeters,obstacles,maskAt:(x,z,ny,sample)=>maskAt(x,z,ny,sample),sector:cull,horizon})})}
  preparation?.mark('terrain-sectors')
  const extraCulls=[]
  if(continuation){
    const strips=coverStrips??riverContinuationLand(geo,continuation,(x,z,normalY,sample)=>maskAt(x,z,normalY,sample,Math.abs(z-continuation.river(x))-f.radius(x)))
    preparation?.mark('terrain-continuation')
    for(const strip of strips){
      if(bedLight){waterBedDepthAttribute(strip,{surface:f.surface,bank:(x,z)=>Math.abs(z-continuation.river(x))-f.radius(x)});preparation?.mark('terrain-bed-depth')}
      // Same existing daylight/fog and terrain layer material; distant strip
      // needs no extra point-light shader or shadow caster.
      const mesh=a.mesh(scene,strip,Array.isArray(surface.material)?surface.material[1]:surface.material,0,0,0)
      pendingCoverStrips?.delete(strip)
      mesh.castShadow=false;mesh.name='Visual river bank continuation'
      const select = sectors(mesh,continuation.recipe.columns,n,6,12)
      mesh.userData.mirrorSectors = select.reflected
      extraCulls.push(select)
      preparation?.mark('terrain-sectors')
      yield
    }
  }
  yield
  const wet = procedural ? value=>procedural.setWetness(value) : wetFinish(...[surface.material].flat())
  return camera => {
    // No scalar camera/local-player rain enters the enabled regional path.
    // A missing/invalid port uses the old exact scalar material response.
    if(!binding||!procedural.setRegionalMoisture(binding.source()))wet(game.environment.wet)
    const hidden = horizon(camera)
    cull(camera, null, hidden)
    for (const update of extraCulls) update(camera, null, hidden)
  }
  }finally{
    if(pendingCoverStrips)for(const strip of pendingCoverStrips)strip.dispose()
    // Before the terrain mesh is attached the private geometry has no scene
    // owner. Cancellation while painting must not leak it or the leases.
    if(!mounted){geo?.dispose();if(procedural&&!owned)procedural.release();else if(!procedural)material?.dispose()}
  }
}
// All sectors use the campaign material, masks and contact shadows. The
// extra sample ring gives boundary vertices the same triangle normals on
// both sides. Only the interior triangles are submitted to the GPU.
function streamSoil(scene,game,material,maskAt,bedLight,wet){
  const f=game.field,ground=new Map(),half=tileSize/2
  const preparing=new Map()
  function* make({cx,cz,grid,props}){
    const step=grid.step,n=grid.resolution+2,extent=half+step
    const heights=new Float32Array((n+1)**2)
    const base=f.base,indices=new Int32Array(heights.length).fill(-1)
    for(let j=0,k=0;j<=n;j++)for(let i=0;i<=n;i++,k++){
      const x=cx-extent+i*step,z=cz-extent+j*step
      heights[k]=i&&i<n&&j&&j<n?grid.heights[(j-1)*(n-1)+i-1]:f.sample(x,z)
      if(Math.max(Math.abs(x),Math.abs(z))<49)
        indices[k]=Math.round(z/base.step+resolution/2)*(resolution+1)+Math.round(x/base.step+resolution/2)
    }
    const field={heights,resolution:n,
      materialBlendAtVertex:k=>indices[k]<0?-1:base.materialBlendAtVertex?.(indices[k]),
      terrainDeposit:base.terrainDeposit&&{byteAtVertex:k=>indices[k]<0?0:base.terrainDeposit.byteAtVertex(indices[k])}}
    const obstacles=[...game.open.baseObstacles,...props].filter(o=>game.open.available(o)&&Math.abs(o.x-cx)<extent+3&&Math.abs(o.z-cz)<extent+3)
      .map(o=>({...o,x:o.x-cx,z:o.z-cz}))
    const geo=yield* terrainSurfaceSteps({field,extent,uvScale:soilUvMeters,obstacles,
      maskAt:(x,z,ny,sample)=>maskAt(cx+x,cz+z,ny,sample)})
    const {position,uv}=geo.attributes
    geo.translate(cx,0,cz)
    for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)/soilUvMeters,position.getZ(i)/soilUvMeters)
    const index=geo.index.array
    let count=0
    for(let j=1;j<n-1;j++){
      const start=(j*n+1)*6
      index.copyWithin(count,start,start+(n-2)*6)
      count+=(n-2)*6
    }
    geo.setDrawRange(0,count)
    if(bedLight)waterBedDepthAttribute(geo,f)
    const mesh=new T.Mesh(geo,material)
    mesh.receiveShadow=true
    scene.add(mesh)
    return mesh
  }
  return ()=>{
    wet(game.environment.wet)
    for(const [id,m] of ground){
      m.visible=f.tiles.has(id)
      if(!m.visible&&!f.queued.has(id)){
        m.removeFromParent();m.geometry.dispose();ground.delete(id)
      }
    }
    for(const [id,steps] of preparing)if(!f.queued.has(id)&&!f.tiles.has(id)){
      steps.return();preparing.delete(id)
    }
    for(const [id,t] of f.tiles)if(!ground.has(id)){
      ground.set(id,finishSteps(preparing.get(id)??make(t)))
      preparing.delete(id)
    }
    const job=f.next
    if(job&&!job.soilReady){
      if(!preparing.has(job.id))preparing.set(job.id,make(job.tile))
      const end=performance.now()+3
      do{
        const step=preparing.get(job.id).next()
        if(step.done){
          step.value.visible=false
          ground.set(job.id,step.value)
          preparing.delete(job.id)
          job.soilReady=true
          break
        }
      }while(performance.now()<end)
      f.next=null
    }
  }
}

// The normal continued campaign uses a single expanded grid. The explicit
// legacy opt-out retains the original native PlaneGeometry sampling path.
export function campaignWaterGeometry(game){
  const f=game.field,columns=396,rows=48,continuation=continuationFor(game)
  if(continuation)return riverContinuationNativeWater(f,continuation,{columns,rows,span:138})
  const geo=new T.PlaneGeometry(1,1,columns,rows),p=geo.attributes.position,depth=[]
  for(let j=0;j<p.count;j++){
    const x=p.getX(j)*138,z=f.river(x)-p.getY(j)*(f.radius(x)+1.9)*2
    p.setXYZ(j,x,f.surface(x),z)
    depth.push(Math.max(0,f.surface(x)-f.bed(x,z)))
  }
  geo.setAttribute('depth',new T.Float32BufferAttribute(depth,1))
  return {geometry:geo,grid:{columns,rows,padding:.25}}
}
function current(scene, a, game, sky) {
  const {field:f,i}=game,{geometry,grid}=campaignWaterGeometry(game)
  const plane=new T.Plane(new T.Vector3(0.012,1,0).normalize(),0)
  const surface = waterSurface(scene, {
    geometry,grid:game.open?undefined:grid,
    sky,
    ripples: a.tex.water,
    plane,
    current: f.current,
    frozen: f.frozen,
    roughness: f.frozen ? 0.18 : 0.31,
    field: f.swell,
    bedOptics: campaignWaterBedOptics(i),
    deep: [0x08373d, 0x530f09, 0x45132a, 0x6198bb, 0x185958, 0x087679, 0x283998, 0x65a6b7][i],
    shallow: [0x61948e, 0xf45b15, 0xc96a48, 0xd1f3ff, 0x8ac6ac, 0x65d9bc, 0x81bbeb, 0xf2edd0][i],
  })
  surface.mesh.renderOrder = -1
  let cx,cz
  return (t, camera) => {
    if(game.open){
      const x0=Math.round(game.p.x/40)*40,z0=f.row(game.p.z)
      if(cx!==x0||cz!==z0){
        cx=x0;cz=z0
        const {position,depth}=geometry.attributes
        for(let j=0,k=0;j<=grid.rows;j++)for(let i=0;i<=grid.columns;i++,k++){
          const x=cx+(i/grid.columns-.5)*240,z=cz+f.river(x,cz)+(j/grid.rows-.5)*(f.radius(x)+1.9)*2
          position.setXYZ(k,x,f.surface(x),z)
          depth.setX(k,Math.max(0,f.surface(x)-f.bed(x,z)))
        }
        position.needsUpdate=depth.needsUpdate=true
        geometry.computeBoundingSphere();geometry.computeBoundingBox()
        plane.normal.set((f.surface(cx-1)-f.surface(cx+1))*.5,1,0).normalize()
        plane.constant=-plane.normal.dot(new T.Vector3(cx,f.surface(cx),cz))
      }
    }
    surface.cull(camera)
    const contacts = []
    for (const m of [game.p, ...game.friends, ...game.mobs]) {
      const depth = f.submerged(m, t, game.climate.state.swell)
      if (depth > 0.01 && m.hp > 0)
        contacts.push({
          x: m.x,
          z: m.z,
          strength: Math.min(1.42, 0.18 + m.moving * 0.27 + Math.abs(m.vy) * 0.14),
        })
    }
    surface.update(t, null, contacts)
  }
}
function crossing(env, a, game) {
  const f = game.field,
    stone = a.mat(game.i >= 4 ? '#aa9b7a' : '#534646'),
    gold = '@#ba8951'
  for (const x of [-1.78, 1.78]) {
    const at = (z) => [x, f.deck(z) - 0.27, z]
    for (let k = -6; k < 6; k += 3) {
      a.beam(env, [x, -0.34, f.crossing + k], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
      a.beam(env, [x, -0.34, f.crossing + k + 3], at(f.crossing + k + 1.5), 0.112, stone, 'rod')
    }
  }
  for (let j = 0; j < 32; j++) {
    const z = f.crossing - 7.75 + j * 0.5
    for (let k = 0; k < 8; k++) {
      const cap = f.deck(z) - (1.99 * (k + 0.5)) / 8
      if (cap < -0.19) continue
      const sideBlock = a.mesh(
        env,
        'box',
        k % 2 ? stone : '#665847',
        0,
        cap - 0.21,
        z,
        4.1 + 0.7 * (k + 1),
        0.42,
        0.497,
      )
      sideBlock.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    }
    const block = a.mesh(
      env,
      'box',
      j % 3 ? stone : '#635345',
      0,
      f.deck(z) - 0.19,
      z,
      4.15,
      0.38,
      0.493,
    )
    block.rotation.x = Math.atan((f.deck(z - 0.25) - f.deck(z + 0.25)) * 2)
    for (const side of [-1, 1]) {
      const x = side * 2
      const cap = a.mesh(env, 'box', '#38251f', x, f.deck(z) + 0.065, z, 0.18, 0.16, 0.51)
      cap.rotation.x = block.rotation.x
      if (j % 6 === 0) {
        a.mesh(env, 'rod', stone, x, f.deck(z) - 1.02, z, 0.19, 3.33, 0.19)
        a.mesh(env, 'rod', gold, x, f.deck(z) + 0.59, z, 0.22, 0.079, 0.22)
      }
    }
  }
}
export function landscape(scene,env,a,game,sky,lights,quality=1){return finishSteps(landscapeSteps(scene,env,a,game,sky,lights,quality))}
export function* landscapeSteps(scene, env, a, game, sky, lights,quality=1,preparation=null,pbrWorkerFactory=null) {
  const bedLight=waterBedLight(campaignWaterBedOptics(game.i),sky)
  preparation?.mark('terrain-inputs')
  const cull = yield* soilSteps(scene, a, game, lights,quality,bedLight,preparation,pbrWorkerFactory)
  crossing(env, a, game);preparation?.mark('crossing');yield
  const water = current(scene, a, game, sky);preparation?.mark('water');yield
  return (t, camera) => {
    bedLight?.update(game.time)
    water(game.time, camera)
    cull(camera)
  }
}
