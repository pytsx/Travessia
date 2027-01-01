// Neutral authoring contract for a diagnostic on one existing Studio world.
// The Lab host supplies its own field, collider snapshot and live sight query;
// this adapter never creates a physics world or advances an actor.
import { navigationGeometry, createNavigationMesh, createTiledNavigationMesh, navigationTileGeometry } from '@travessia/engine/navigation'
import { createAgentBrain } from '@travessia/engine'
import { sweepSolidContact } from '@travessia/engine/character-controller'

const bounded = (n,min,max) => Number.isFinite(n)&&n>=min&&n<=max
const fields = (value,allowed) => value && typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k))
const point = (value,extent) => fields(value,['x','z'])&&bounded(value.x,-extent+1,extent-1)&&bounded(value.z,-extent+1,extent-1)
export function validateNavigationProbe(value,extent=32){
  if(!(bounded(extent,8,56)||extent===128)||!fields(value,['version','start','end','observer'])||value.version!==1||
     !point(value.start,extent)||!point(value.end,extent)||
     !fields(value.observer,['yaw','range','halfAngle','memory'])||
     !bounded(value.observer.yaw,-Math.PI,Math.PI)||!bounded(value.observer.range,1,32)||
     !bounded(value.observer.halfAngle,.1,Math.PI)||!bounded(value.observer.memory,0,10))
    throw new RangeError('Diagnóstico de navegação inválido.')
  return value
}

// The source is the Studio simulation's real authored collision snapshot
// (not geometry from a second editor engine). Boxes use the conservative
// world-axis bounding box; raised/overhanging obstacles remain conservative.
// Moving bodies and humanoids are deliberately not baked; LOS remains live.
export function staticNavigationSolids(entities,colliders){
  const byID=new Map(entities.map(e=>[e.id,e]))
  return colliders.flatMap(o=>{
    const entity=byID.get(o.id)
    if(!entity?.solid||entity.kind==='actor'||entity.kind==='ball'||entity.dynamic===true)return []
    const c=Math.abs(Math.cos(o.yaw??0)),s=Math.abs(Math.sin(o.yaw??0))
    const hx=o.halfX??o.r,hz=o.halfZ??o.r
    const halfX=c*hx+s*hz,halfZ=s*hx+c*hz
    if(![o.x,o.z,halfX,halfZ].every(Number.isFinite)||halfX<=0||halfZ<=0)throw new RangeError('Colisor de navegação inválido.')
    return [{x:o.x,z:o.z,halfX,halfZ}]
  })
}

// Both editor and published Lab use the existing simulation port. Ecology
// supplies its own physical shapes, not authored IDs or a second physics world.
// Architecture's descriptor namespace is intentionally outside editable
// entity IDs (constructionPlan). Require its actual static box metadata,
// not merely an unknown numeric ID. Retain the native snapshot row itself.
const constructionRow=o=>Number.isSafeInteger(o?.id)&&o.id>0x7fffffff&&
  typeof o.element==='string'&&o.element.length>0&&o.shape==='box'&&o.walkable===true&&
  [o.x,o.z,o.halfX,o.halfZ,o.bottom,o.top,o.height,o.yaw].every(Number.isFinite)&&
  o.halfX>0&&o.halfZ>0&&o.top>o.bottom&&o.height>0&&Math.abs(o.top-o.bottom-o.height)<1e-8&&o.yaw===0
const constructionOwners=new WeakMap()
const nativeArchitecture=o=>Number.isSafeInteger(o?.id)&&o.id>0x7fffffff&&Object.hasOwn(o,'element')
const structureSnapshot=o=>[o.id,o.element,o.x,o.z,o.halfX,o.halfZ,o.bottom,o.top,o.height,o.yaw]
export function createStudioNavigationPorts({field,entities,sim,extent}){
  const ecologyObstacleSource=field?.ecology?.navigationObstacleSource?.()
  const colliders=sim.colliders(),construction=colliders.filter(nativeArchitecture)
  if(construction.some(o=>!constructionRow(o))||new Set(construction.map(o=>o.id)).size!==construction.length)
    throw RangeError('Colisor estrutural de navegação inválido.')
  if(construction.length)constructionOwners.set(colliders,construction.map(row=>({row,values:structureSnapshot(row)})))
  return {field,entities,colliders,clearSegment:sim.clearSegment,extent,
    ...(ecologyObstacleSource?{ecologyObstacleSource}:{})}
}
function constructionNavigation(colliders){
  const parts=constructionOwners.get(colliders)??[],current=colliders.filter(nativeArchitecture)
  if(current.length!==parts.length)throw RangeError('Construção requer o instantâneo nativo de navegação.')
  return parts.map(({row:o,values})=>{
    if(!current.includes(o)||!constructionRow(o)||structureSnapshot(o).some((v,i)=>v!==values[i]))
      throw RangeError('Colisor estrutural de navegação inválido.')
    return {x:o.x,z:o.z,halfX:o.halfX,halfZ:o.halfZ,
      // The native KCC step width is .15m. A too-thin edge is not a
      // certified broad step; tall geometry and low ceiling remain obstacles.
      terrainVertical:{bottom:o.bottom,top:o.top,stepable:Math.min(o.halfX,o.halfZ)*2>=.15}}
  })
}

// A caller may opt in only to the current field's own canonical ecology
// source, never arbitrary IDs, authored stand-ins, or a second obstacle roster.
function ecologyNavigation(field,source,entities,colliders,extent,height){
  if(source==null)return {solids:[],current:()=>true,ensure(){},clearSegment:()=>true}
  const current=()=>field.ecology?.navigationObstacleSource?.()
  if(source!==current()||typeof source.identity!=='string'||!source.identity||typeof source.queryBounds!=='function'||
     !Number.isSafeInteger(source.geometryRevision)||source.geometryRevision<0)
    throw new TypeError('Fonte ecológica de navegação inválida.')
  const revision=source.geometryRevision
  const isCurrent=()=>source===current()&&source.geometryRevision===revision
  function ensure(){
    if(!isCurrent())throw new Error('Geometria ecológica de navegação desatualizada.')
  }
  const rows=source.queryBounds({minX:-extent,minZ:-extent,maxX:extent,maxZ:extent})
  ensure()
  if(!Array.isArray(rows)||rows.length>20000)throw new RangeError('Colisores ecológicos de navegação inválidos.')
  const seen=new Set([...entities,...colliders].map(o=>o.id)),solids=[]
  for(const o of rows){
    if(!o||!Number.isSafeInteger(o.id)||seen.has(o.id)||o.walkable!==false||
       ![o.x,o.z,o.r,o.bottom,o.top].every(Number.isFinite)||o.r<=0||o.top<=o.bottom||
       Math.abs(o.x)>extent+o.r||Math.abs(o.z)>extent+o.r)
      throw new RangeError('Colisor ecológico de navegação inválido.')
    seen.add(o.id)
    const ground=field.height(o.x,o.z)
    if(!Number.isFinite(ground))throw new RangeError('Altura ecológica de navegação inválida.')
    // The existing diagnostic navigates the exposed heightfield. A native
    // obstacle entirely above/below a standing body cannot close its floor.
    if(o.top>ground&&o.bottom<ground+height)solids.push({x:o.x,z:o.z,halfX:o.r,halfZ:o.r})
  }
  ensure()
  function clearSegment(from,to){
    ensure()
    if(![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z].every(Number.isFinite))return false
    if(Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z)<1e-8)return true
    // Existing native shape ray (the same cylinder/pose builder used by KCC)
    // against bounded canonical descriptors. No extra collider registrations,
    // physics world, approximate optical occlusion, or hidden simulation tick.
    const rows=source.queryBounds({minX:Math.min(from.x,to.x)-.001,maxX:Math.max(from.x,to.x)+.001,
      minZ:Math.min(from.z,to.z)-.001,maxZ:Math.max(from.z,to.z)+.001})
    const visible=!sweepSolidContact(from,to,rows,0,o=>o)
    ensure()
    return visible
  }
  return {solids,current:isCurrent,ensure,clearSegment}
}

export async function createStudioNavigationProbe(config,{field,entities,colliders,clearSegment,ecologyObstacleSource,extent=32,radius=.36,height=1.8}){
  const authored=structuredClone(validateNavigationProbe(config,extent))
  if(typeof field?.height!=='function'||typeof clearSegment!=='function'||!Array.isArray(entities)||!Array.isArray(colliders))
    throw new TypeError('O diagnóstico requer os ports reais do mundo.')
  const ecology=ecologyNavigation(field,ecologyObstacleSource,entities,colliders,extent,height)
  const solids=staticNavigationSolids(entities,colliders).concat(constructionNavigation(colliders),ecology.solids)
  const spacing=.5
  let mesh,triangles=0
  try{
  ecology.ensure()
  if(extent===128){
    let minY=Infinity,maxY=-Infinity
    for(const h of field.heights){minY=Math.min(minY,h);maxY=Math.max(maxY,h)}
    const cfg={originX:-extent,originZ:-extent,minY:minY-2,maxY:maxY+3,columns:4,rows:4,tileSize:64,radius,height,maxStep:.28}
    mesh=await createTiledNavigationMesh(cfg)
    for(let z=0;z<4;z++)for(let x=0;x<4;x++){
      ecology.ensure()
      const geometry=navigationTileGeometry(field,solids,{...cfg,tileX:x,tileZ:z,spacing,border:2})
      triangles+=geometry.indices.length/3;mesh.add(x,z,geometry)
      // Keep the author UI responsive between indivisible native tile builds.
      await new Promise(resolve=>setTimeout(resolve,0))
    }
  }else{
    const geometry=navigationGeometry(field,solids,{extent,spacing,height,maxStep:.28})
    triangles=geometry.indices.length/3
    mesh=geometry.indices.length?await createNavigationMesh({...geometry,cellSize:.25,cellHeight:.15,radius,height,maxStep:.28,maxSlope:45}):null
  }
  // Reject and dispose a stale prepare after the asynchronous native build.
  ecology.ensure()
  }catch(error){mesh?.dispose();throw error}
  const brain=createAgentBrain(authored.observer)
  let disposed=false,queries=0
  const ensure=()=>{if(disposed)throw new Error('Diagnóstico encerrado.');ecology.ensure()}
  const sight=(from,to)=>clearSegment(from,to)&&ecology.clearSegment(from,to)
  const at=(p,eye=0)=>({x:p.x,y:field.height(p.x,p.z)+eye,z:p.z})
  function route(start=authored.start,end=authored.end){
    ensure()
    if(!point(start,extent)||!point(end,extent))throw new RangeError('Ponto de navegação inválido.')
    queries++
    const points=mesh?.path(at(start),at(end))??null
    const direct=Math.hypot(start.x-end.x,start.z-end.z)
    const distance=points?points.slice(1).reduce((distance,p,i)=>distance+Math.hypot(p.x-points[i].x,p.y-points[i].y,p.z-points[i].z),0):null
    const blocked=!sight(at(start,height*.85),at(end,height*.85))
    ecology.ensure()
    return {points,direct,distance,blocked,queries}
  }
  function observe(time,self=authored.start,target=authored.end){
    ensure()
    if(!point(self,extent)||!point(target,extent))throw new RangeError('Observação inválida.')
    const result=brain.observe(time,{...self,yaw:authored.observer.yaw},target,{sourceId:'probe-target',
      clear:(a,b)=>sight(at(a,height*.85),at(b,height*.85))})
    ecology.ensure()
    return result
  }
  return {route,observe,current:()=>!disposed&&ecology.current(),memory(time){ensure();return brain.snapshot(time)},stats(){return {queries,staticSolids:solids.length,triangles}},
    dispose(){if(disposed)return;disposed=true;mesh?.dispose()}}
}
