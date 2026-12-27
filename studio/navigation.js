// Neutral authoring contract for a diagnostic on one existing Studio world.
// The Lab host supplies its own field, collider snapshot and live sight query;
// this adapter never creates a physics world or advances an actor.
import { navigationGeometry, createNavigationMesh, createTiledNavigationMesh, navigationTileGeometry } from '@travessia/engine/navigation'
import { createAgentBrain } from '@travessia/engine'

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

export async function createStudioNavigationProbe(config,{field,entities,colliders,clearSegment,extent=32,radius=.36,height=1.8}){
  const authored=structuredClone(validateNavigationProbe(config,extent))
  if(typeof field?.height!=='function'||typeof clearSegment!=='function'||!Array.isArray(entities)||!Array.isArray(colliders))
    throw new TypeError('O diagnóstico requer os ports reais do mundo.')
  const solids=staticNavigationSolids(entities,colliders)
  const spacing=.5
  let mesh,triangles=0
  if(extent===128){
    let minY=Infinity,maxY=-Infinity
    for(const h of field.heights){minY=Math.min(minY,h);maxY=Math.max(maxY,h)}
    const cfg={originX:-extent,originZ:-extent,minY:minY-2,maxY:maxY+3,columns:4,rows:4,tileSize:64,radius,height}
    mesh=await createTiledNavigationMesh(cfg)
    try{for(let z=0;z<4;z++)for(let x=0;x<4;x++){
      const geometry=navigationTileGeometry(field,solids,{...cfg,tileX:x,tileZ:z,spacing,border:2})
      triangles+=geometry.indices.length/3;mesh.add(x,z,geometry)
      // Keep the author UI responsive between indivisible native tile builds.
      await new Promise(resolve=>setTimeout(resolve,0))
    }}catch(error){mesh.dispose();throw error}
  }else{
    const geometry=navigationGeometry(field,solids,{extent,spacing})
    triangles=geometry.indices.length/3
    mesh=geometry.indices.length?await createNavigationMesh({...geometry,cellSize:.25,cellHeight:.15,radius,height,maxStep:.28,maxSlope:45}):null
  }
  const brain=createAgentBrain(authored.observer)
  let disposed=false,queries=0
  const ensure=()=>{if(disposed)throw new Error('Diagnóstico encerrado.')}
  const at=(p,eye=0)=>({x:p.x,y:field.height(p.x,p.z)+eye,z:p.z})
  function route(start=authored.start,end=authored.end){
    ensure()
    if(!point(start,extent)||!point(end,extent))throw new RangeError('Ponto de navegação inválido.')
    queries++
    const points=mesh?.path(at(start),at(end))??null
    const direct=Math.hypot(start.x-end.x,start.z-end.z)
    const distance=points?points.slice(1).reduce((distance,p,i)=>distance+Math.hypot(p.x-points[i].x,p.y-points[i].y,p.z-points[i].z),0):null
    return {points,direct,distance,blocked:!clearSegment(at(start,height*.85),at(end,height*.85)),queries}
  }
  function observe(time,self=authored.start,target=authored.end){
    ensure()
    if(!point(self,extent)||!point(target,extent))throw new RangeError('Observação inválida.')
    return brain.observe(time,{...self,yaw:authored.observer.yaw},target,{sourceId:'probe-target',
      clear:(a,b)=>clearSegment(at(a,height*.85),at(b,height*.85))})
  }
  return {route,observe,memory(time){ensure();return brain.snapshot(time)},stats(){return {queries,staticSolids:solids.length,triangles}},
    dispose(){if(disposed)return;disposed=true;mesh?.dispose()}}
}
