// Same visible LOD1 catalogue mesh and fixed wind snapshot as view.js.
// The cylinder remains the movement proxy; tools exclude it and ask the
// existing native posed surface narrow phase, with terrain/solid ranking.
import * as T from '@travessia/engine/three'
import {canonicalProceduralTree,vegetationParts} from '@travessia/engine/vegetation-catalogue'
import {vegetationVertexArrays,vegetationWindPadding,vegetationPoseSnapshot} from '@travessia/engine/graphics'
import {createPosedVegetationSurface} from '@travessia/engine/posed-vegetation-contact'
import {sweepSolidContact} from '@travessia/engine/character-controller'
const ids=['forest_oak_young','forest_oak_crooked','forest_oak_mature'],cache=new Map(),ports=new WeakMap(),I=Array.from(new T.Matrix4().elements,Math.fround),profile=Object.freeze({...vegetationParts.wood,space:'world'})
export const veredasTreeKey=q=>ids[q.variant]
export const veredasTreeScale=q=>.72+q.variant*.042
export function veredasTreeAxes(q,out){
 const s=veredasTreeScale(q)
 return out.set(s,s*(q.oak?.stretch??1),s)
}
export const veredasTreeBaseY=q=>q.y-.11
export const veredasTreeLod=1
function canonical(q){
 const id=veredasTreeKey(q)
 if(cache.has(id))return cache.get(id)
 const model=canonicalProceduralTree(id),a=vegetationVertexArrays(model.wood[veredasTreeLod],vegetationParts.wood),trunk=model.trunkFaces[veredasTreeLod]
 const surface=createPosedVegetationSurface({...a,faceMaterial:Array(a.indices.length/3).fill('wood'),profile}),box=new T.Box3(),p=new T.Vector3()
 let peak=0
 for(let i=0;i<a.positions.length;i+=3){box.expandByPoint(p.fromArray(a.positions,i));peak=Math.max(peak,a.bend[i/3])}
 const c={surface,trunk,box,pad:vegetationWindPadding(peak,profile)+.001};cache.set(id,c);return c
}
function overlaps(b,from,to,r){for(const k of ['x','y','z'])if(Math.max(from[k],to[k])<b.min[k]-r||Math.min(from[k],to[k])>b.max[k]+r)return false;return true}
export function bindVeredasWoodContact(world,windAtTick){
 if(ports.has(world)||typeof windAtTick!=='function')throw TypeError('Invalid tree contact owner')
 // Build three shared canonical surfaces during game loading, never on first hover.
 ids.forEach((_,variant)=>canonical({variant}))
 let rows=new Map(),exclude=new Set(),revision=-1,tick=-1,sourceTick=-1,snapshot=null,frames=new Map(),lastWitness=null
 function refresh(requestedTick=world.data.tick){
  if(revision!==world.changed){
   rows=new Map();exclude=new Set();revision=world.changed;frames=new Map()
   for(const q of world.entities())if(q.kind==='tree'){
    const c=canonical(q),m=new T.Matrix4().compose(new T.Vector3(q.x,veredasTreeBaseY(q),q.z),new T.Quaternion().setFromEuler(new T.Euler(0,q.yaw,0)),veredasTreeAxes(q,new T.Vector3()))
    const matrix=Array.from(m.elements,Math.fround),box=c.box.clone().applyMatrix4(m).expandByScalar(c.pad)
    rows.set(q.id,{q,c,matrix,box});exclude.add(q.id)
   }
  }
  const current=requestedTick
  if(!Number.isSafeInteger(current)||current<world.data.tick||current>world.data.tick+108)throw Error('Unbounded wood pose prediction')
  if(tick!==current||sourceTick!==world.data.tick){
   // A predicted snapshot is never the authoritative live snapshot,
   // even when the simulation later reaches that exact tick.
   const strength=windAtTick(current)
   if(!Number.isFinite(strength)||strength<0||strength>2.54)throw Error('Invalid wood wind forecast')
   snapshot=vegetationPoseSnapshot({tick:current,time:current/60,strength})
   tick=current;sourceTick=world.data.tick;frames=new Map()
  }
  if(!snapshot)throw Error('Missing committed wood pose')
 }
 function frame(row){let f=frames.get(row.q.id);if(!f){f=row.c.surface.prepare({snapshot,instanceMatrix:I,modelMatrix:row.matrix});frames.set(row.q.id,f)}return f}
 function aim(tree,heightOffset=0,probe=null,requestedTick=world.data.tick){
  refresh(requestedTick);const row=rows.get(tree.id),p=world.player
  if(!row||row.q.x!==tree.x||row.q.y!==tree.y||row.q.z!==tree.z)return null
  const origin=probe??{x:p.x,y:p.y+1.35+heightOffset,z:p.z},hit=frame(row).nearest(origin,4,{faceEnd:row.c.trunk})
  if(!hit)return null
  const target=hit.point,dx=p.x-target.x,dz=p.z-target.z,d=Math.hypot(dx,dz)
  if(d<1e-6)return null
  return {target,normal:{x:dx/d,y:0,z:dz/d},triangle:hit.face,solid:world.obstacles.find(s=>s.id===tree.id)}
 }
 function trace(from,to,radius,requestedTick=world.data.tick){
  refresh(requestedTick);const blocker=world.physics.toolOcclusion(from,to,radius,null,{witness:true,excludeIds:exclude})
  const candidates=[...rows.values()].filter(row=>overlaps(row.box,from,to,radius)).sort((a,b)=>a.q.id.localeCompare(b.q.id))
  const wood=sweepSolidContact(from,to,candidates,radius,(row,q)=>frame(row).describe(q),null,{refineTool:true})
  if(!wood||blocker&&blocker.fraction<=wood.fraction+1e-7)return blocker
  const triangle=wood.surface?.triangle,trunk=Number.isInteger(triangle)&&triangle<wood.body.c.trunk
  if(typeof __TEST__!=='undefined'&&__TEST__&&snapshot.tick===world.data.tick&&trunk&&wood.contactPoint)lastWitness={id:wood.body.q.id,tick:snapshot.tick,time:snapshot.time,strength:snapshot.strength,point:wood.contactPoint,triangle}
  return {id:wood.body.q.id,fraction:wood.fraction,blocking:true,trunk,contactPoint:wood.contactPoint,contactNormal:wood.contactNormal}
 }
 const aims=(tree,probes=[])=>{
  const candidates=[...probes.map(p=>aim(tree,0,p)),...[0,-.09,.09,-.18,.18].map(d=>aim(tree,d))].filter(Boolean),unique=[]
  for(const a of candidates)if(!unique.some(b=>Math.hypot(a.target.x-b.target.x,a.target.y-b.target.y,a.target.z-b.target.z)<.025))unique.push(a)
  return unique.slice(0,9)
 }
 // Search future surface positions only after exhausting the original
 // current-pose candidates. Five poses are supplied by the axe trajectory;
 // the live sweep, reach and anatomy still decide the actual hit.
 const futureAims=(tree,probes,current)=>{
  if(!Array.isArray(probes)||probes.length>5)throw Error('Unbounded wood aim prediction')
  const unique=[...current],future=[]
  for(const {point,tick} of probes){
   const a=aim(tree,0,point,tick)
   if(a&&!unique.some(b=>Math.hypot(a.target.x-b.target.x,a.target.y-b.target.y,a.target.z-b.target.z)<.001)){
    unique.push(a);future.push(a)
   }
  }
  return future
 }
 const port=Object.freeze({aim,aims,futureAims,trace,...(typeof __TEST__!=='undefined'&&__TEST__?{witness:()=>lastWitness}: {})});ports.set(world,port);return port
}
export const veredasWoodContact=world=>ports.get(world)??null
