// Isolated research expedition. Selection never consumes world RNG or
// mutates the shared level descriptors. No bridge, checkpoint or saved slot.
import {mergeGeometries} from '@travessia/engine/three'
import {blocked} from '@travessia/engine'
import {ownSceneLease} from '@travessia/engine/graphics'
import {surfaceBakeCache} from '@travessia/engine/pbr-surfaces'
import {rockHistoryAt,rockFormation} from '@travessia/engine/rock-formation'
import {rockSurfaceSteps} from '@travessia/engine/rock-surface'
import {materialSiteAt} from '@travessia/engine/material-relations'
import {forestMaterialFormation} from './terrain-regional-profiles.js'

let cache
function inspection(game,sites){
 // Use an unoccupied approach on the native floor for both sides of A/B.
 for(const o of sites)for(let i=0;i<12;i++){
  const yaw=i*Math.PI/6,x=o.x-Math.sin(yaw)*(o.r+3.2),z=o.z+Math.cos(yaw)*(o.r+3.2)
  if(Math.max(Math.abs(x),Math.abs(z))>49||Math.abs(game.field.height(x,z)-o.y)>.68||
     game.field.bank(x,z)<1.5||blocked(game.obstacles,{x,z},{x,z},.75))continue
  Object.assign(game.p,{x,z,yaw,pitch:-.11})
  return o
 }
 return sites[0]
}

export function rockSites(game){
 return game.obstacles.filter(o=>o.kind==='rock'&&o.h>1.45&&o.r>1.22)
   .sort((a,b)=>b.h*b.r-a.h*a.r).slice(0,10)
}

// Optional portable observations from an independently generated world.
// Exact coordinates only. A live Genesis always wins.
export function readRockHistory(doc){
 const {version,seed,chapter,age,sites}=doc
 if(version!==1||!Number.isInteger(seed)||seed<0||seed>0xffffffff||chapter!==0||
    !Number.isInteger(age)||age<0||age>200000||!Array.isArray(sites)||sites.length>10||!sites.length)
   throw RangeError('Histórico incompatível')
 const rows=new Map()
 for(const row of sites){
  const {x,z}=row,key=x+','+z
  if(rows.has(key)||!Number.isFinite(x)||!Number.isFinite(z))throw RangeError('Amostra inválida')
  for(const k of ['rock','water','exposure','weathering','moisture','reserve','moss']){
   if(!Number.isFinite(row[k])||row[k]<0||row[k]>1)throw RangeError('Índice geológico inválido')
  }
  for(const k of ['wear','rainWear','riverWear','windWear','sediment','windLoadX','windLoadZ']){
   if(!Number.isFinite(row[k])||Math.abs(row[k])>1000||(!k.startsWith('windLoad')&&row[k]<0))
    throw RangeError('Medida geológica inválida')
  }
  rows.set(key,Object.freeze({...row}))
 }
 return {age,sampleAt:(x,z)=>rows.get(x+','+z)}
}

export function prepareOutcrops(game){
 const study=game.data.rockStudy
 if(!study||game.voxelMode||game.data.free||game.i!==study.chapter)return null
 const sites=rockSites(game)
 let field=game.field
 if(study.history&&!field.genesis){
  const history=readRockHistory(study.history)
  if(study.history.seed!==game.seed||sites.length!==study.history.sites.length||
    !sites.every(o=>history.sampleAt(o.x,o.z)))throw RangeError('Histórico de outro terreno')
  field=Object.assign(Object.create(field),{genesis:history})
 }
 game.inspection=inspection(game,sites)
 if(study.weather)game.climate.set(study.weather)
 if(study.type==='reference'||!sites.length)return null
 const rocks=new Map(),start=performance.now()
 function model(o,k,far){
  const observed=rockHistoryAt(far?game.field:field,o.x,o.z)
  const history=study.erosion===false?
   {...observed,wear:0,rainWear:0,riverWear:0,windWear:0,weathering:0}:observed
  const seed=(game.seed^Math.imul(k+1,0x9e3779b9))>>>0
  const type=study.type==='mixed'?(history.rock<.5||history.rock===.5&&k%2?'tuff':'shale'):study.type
  const yaw=far?0:o.spin
  return rockFormation({type,history,seed,yaw,radius:far?6.5:o.r,height:far?1.96*o.h+o.foot:1.08*o.h,resolution:far?13:30})
 }
 for(const o of sites){
  const formation=model(o,game.scenery.indexOf(o),false)
  const solid=formation.solid(o.x,o.y+.32*o.h,o.z)
  solid.id=o
  rocks.set(o,{formation,solid})
 }
 const stats={structuralMs:performance.now()-start,count:rocks.size}
 return {rocks,stats,*mount(scene,flanks,quality,workerFactory){
  const items=[...rocks].map(([o,{formation,solid}])=>({o,formation,solid}))
  const before=performance.now()
  for(const [k,o] of flanks.entries()){
   // The native bed can rise by many metres between a massif centre
   // and its inner face. Seat the decorative base into the same bed.
   const foot=Math.max(0,o.y-game.field.bed(o.x-Math.sign(o.x)*5,o.z)-o.h*.44)
   const rooted={...o,foot,y:o.y-.5*foot}
   items.push({o:rooted,formation:model(rooted,k+game.scenery.length,true)})
   yield
  }
  stats.backgroundMs=performance.now()-before
  cache??=surfaceBakeCache({budgetBytes:8*1024*1024})
  const t=performance.now()
  const palette=yield* rockSurfaceSteps({types:items.map(i=>i.formation.type),quality,workerFactory,bakeCache:cache})
  try{ownSceneLease(scene,palette.resources,palette.dispose)}
  catch(error){palette.dispose();throw error}
  Object.assign(stats,{paletteMs:performance.now()-t,palette:palette.stats,cache:cache.stats,
   meshBytes:0,triangles:0,scenicTriangles:0})
  const region=game.materialRegion,opportunity=forestMaterialFormation(region)
  const subscribers=[]
  function site(o){
   const {x,z}=o
   const hasHistory=!!field.genesis
   return materialSiteAt(field,x,z,{
    moisture:game.environment.moistureAt(o),
    rain:region?.port.rainAt(o)??game.climate.state.rain,
    moss:study.moss===false?0:field.ecology||hasHistory?undefined:opportunity?.(x+(region?.originX??0),z+(region?.originZ??0))
   })
  }
  // Background only. Keep every triangle and cull in flank sectors.
  // Moving both position.y and bedding preserves the geological frame.
  const sectors=new Map()
  for(const {o,formation,solid} of items){
   const state=solid?site(o):{}
   const {mesh,update}=palette.create(formation,state)
   mesh.name=(solid?'Afloramento / ':'Horizonte / ')+formation.type
   mesh.position.set(o.x,solid?(solid.bottom+solid.top)/2:o.y+formation.center,o.z)
   mesh.rotation.y=solid?.yaw??0
   mesh.castShadow=!!solid
   mesh.userData.staticShadow=true
   if(solid){
    scene.add(mesh)
    subscribers.push({o,update})
   }else{
    const key=[Math.sign(o.x),Math.floor(o.z/44),formation.type].join('/')
    if(!sectors.has(key))sectors.set(key,[])
    sectors.get(key).push(mesh)
   }
   stats.meshBytes+=formation.bytes
   stats[solid?'triangles':'scenicTriangles']+=formation.indices.length/3
  }
  for(const group of sectors.values()){
   const anchor=group[0],base=anchor.position
   const parts=group.map(mesh=>{
    const offset=mesh.position.clone().sub(base)
    const part=mesh.geometry.clone().translate(...offset)
    const bedding=part.attributes.bedding
    for(let k=0;k<bedding.count;k++)bedding.setX(k,bedding.getX(k)+offset.y)
    mesh.geometry.dispose()
    if(mesh!==anchor)mesh.material.dispose()
    return part
   })
   anchor.geometry=mergeGeometries(parts)
   for(const part of parts)part.dispose()
   scene.add(anchor)
  }
  stats.sectors=sectors.size
  let last=-Infinity
  return t=>{
   if(t>=last&&t-last<.25)return
   last=t
   for(const {o,update} of subscribers)update(site(o))
  }
 }}
}
