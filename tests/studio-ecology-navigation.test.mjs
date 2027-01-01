import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,studioSpec,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '@travessia/engine/living-environment'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {advanceAgent} from '@travessia/engine/navigation'
import {createStudioNavigationProbe,createStudioNavigationPorts} from '../studio/navigation.js'
import {navigationPanel} from '../studio/navigation-panel.js'

const dt=1/60,extent=32
const radius=studioSpec.character.radius
const segmentDistance=(p,a,b)=>{
 const dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz
 const t=den?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/den)):0
 return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz)
}
const eye=(field,p)=>({x:p.x,y:field.height(p.x,p.z)+studioSpec.character.height*.85,z:p.z})
function selectFixture(){
 for(const seed of [42,43,44,234890]){
  const doc={...blank(),seed,relief:'flat',entities:[],
   environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
   ecology:{...territory(seed),strokes:[{kind:'forest',points:[[0,0]],radius:20,strength:1,softness:.4,erase:false}]}}
  const terrain=makeWorld(validate(doc)),field=terrain.field
  // One bounded test query covers the 64m fixture. Product tiles use local bounds.
  const solids=field.ecology.colliders(0,0,Math.SQRT2*extent)
  for(const tree of solids){
   if(tree.top-tree.bottom<2.5||tree.r>.36)continue
   for(const [dx,dz] of [[1,0],[0,1],[Math.SQRT1_2,Math.SQRT1_2]]){
    const a={x:tree.x-dx*3,z:tree.z-dz*3},b={x:tree.x+dx*3,z:tree.z+dz*3}
    if([a.x,a.z,b.x,b.z].some(v=>Math.abs(v)>extent-4))continue
    if(solids.some(o=>o.id!==tree.id&&segmentDistance(o,a,b)<o.r+radius+.4))continue
    if(Math.abs(field.height(a.x,a.z)-field.height(b.x,b.z))>.03)continue
    return {doc,terrain,field,solids,tree,start:a,end:b}
   }
  }
 }
 assert.fail('the bounded native fixture did not provide an isolated tree; do not skip this witness')
}
function actorAt(p){
 const actor=spawnCharacter(studioSpec,p)
 actor.y=0;actor.grounded=true
 return actor
}
function walk(motion,start,points,tree){
 const actor=actorAt(start);let i=0,minimum=Infinity
 for(let tick=0;tick<1200&&i<points.length;tick++){
  advanceAgent(motion,actor,points[i],dt,{speed:2.35,range:0,index:0,urgent:true})
  minimum=Math.min(minimum,Math.hypot(actor.x-tree.x,actor.z-tree.z))
  if(Math.hypot(actor.x-points[i].x,actor.z-points[i].z)<.09)i++
 }
 return {x:actor.x,z:actor.z,arrived:i===points.length,minimum}
}
test('native ecology tree admitted to navigation matches Rapier wall and route instead of a phantom direct corridor',async()=>{
 const {doc,terrain,field,solids,tree,start,end}=selectFixture(),original=structuredClone(doc)
 const sim=simulate(doc,terrain),motion=characterController(studioSpec,field,{splitSupport:false})
 let probe
 try{
  const authored=sim.colliders()
  assert.equal(authored.length,0,'fixture must have no authored obstacle')
  motion.sync([...authored,...solids])
  motion.step(actorAt(start),dt,{dx:0,dz:0})
  const a=eye(field,start),b=eye(field,end)
  assert.equal(motion.clearSegment(a,b),false,'actual native ecology solid blocks this segment')
  assert.equal(motion.toolOcclusion(a,b,.02)?.id,tree.id,'same native collider identifies the target')
  const direct=walk(motion,start,[end],tree)
  // The controller may eventually slide around an isolated trunk. Its
  // native LOS and closest approach, not arrival alone, prove obstruction.
  assert.ok(direct.minimum>=tree.r+radius-.08,'native body does not penetrate the trunk')
  const config={version:1,start,end,observer:{yaw:Math.atan2(end.x-start.x,start.z-end.z),range:24,halfAngle:1.35,memory:3}}
  // Same port used by editor and published Lab. Authored physics sees no
  // blocker, native ecology shape query must close this LOS without creating
  // a second world, and navigation must admit the canonical descriptor.
  const ports=createStudioNavigationPorts({field,entities:doc.entities,sim,extent})
  assert.equal(ports.ecologyObstacleSource,field.ecology.navigationObstacleSource())
  assert.equal(sim.clearSegment(a,b),true)
  probe=await createStudioNavigationProbe(config,ports)
  const route=probe.route()
  assert.ok(route.points?.length>=2,'route must exist around isolated tree')
  const clearance=Math.min(...route.points.slice(1).map((p,i)=>segmentDistance(tree,route.points[i],p)))
  const followed=walk(motion,start,route.points.slice(1),tree)
  console.log('native ecology navigation witness',JSON.stringify({
   seed:doc.seed,tree:tree.id,radius:tree.r,start,end,ecological:solids.length,
   legacySimLOS:sim.clearSegment(a,b),nativeLOS:motion.clearSegment(a,b),
   direct,route:route.points,clearance,followed,stats:probe.stats()}))
  assert.equal(route.blocked,true)
  assert.ok(probe.stats().staticSolids>=1,'native ecology obstacle is not an authored entity but must be registered')
  assert.ok(clearance>=tree.r+radius-.05,'planned route must clear canonical trunk and capsule')
  assert.ok(followed.arrived,'actual native KCC must be able to follow the planned detour')
  assert.ok(Math.hypot(followed.x-end.x,followed.z-end.z)<.15)
  assert.deepEqual(probe.route().points,route.points)
  assert.deepEqual(doc,original)
 }finally{probe?.dispose();motion.dispose();sim.dispose()}
})

function sorted(rows){return rows.slice().sort((a,b)=>a.id-b.id)}
const allBounds={minX:-extent,minZ:-extent,maxX:extent,maxZ:extent}
const allColliders=e=>sorted(e.colliders(0,0,Math.SQRT2*extent))
function isolatedBoulder(e){
 const rows=allColliders(e)
 for(const point of e.points){
  if(point.kind!=='boulder')continue
  // Match geometry, not the synthetic ID convention, for this witness.
  const collider=rows.find(o=>o.x===point.x&&o.z===point.z)
  if(!collider||collider.top-collider.bottom<.18)continue
  const a={x:point.x-1.5,z:point.z},b={x:point.x+1.5,z:point.z}
  if([a.x,b.x,a.z].some(v=>Math.abs(v)>extent-3))continue
  if(rows.some(o=>o.id!==collider.id&&segmentDistance(o,a,b)<o.r+.05))continue
  return {point,collider,a,b}
 }
 assert.fail('bounded forest fixture has no isolated boulder')
}
function placeInFreeSite(e,former){
 for(let z=-extent+4;z<=extent-4;z+=2)for(let x=-extent+4;x<=extent-4;x+=2){
  if(Math.hypot(x-former.x,z-former.z)<4)continue
  const a={x:x-1.5,z},b={x:x+1.5,z},r=former.r
  if(allColliders(e).some(o=>segmentDistance(o,a,b)<o.r+r+.08))continue
  const before=e.navigationObstacleSource().geometryRevision
  if(e.interact({x,z:z+1.9,yaw:0},'place'))return {x,z}
  assert.equal(e.navigationObstacleSource().geometryRevision,before,'denied placement must not dirty geometry')
 }
 assert.fail('bounded fixture has no admitted free deposit')
}
test('same native obstacle source survives climate update, pickup/deposit and save; stale navigation never reports a route',async()=>{
 const {doc,terrain,field,tree,start,end}=selectFixture(),e=field.ecology,source=e.navigationObstacleSource()
 const sim=simulate(doc,terrain),motion=characterController(studioSpec,field,{splitSupport:false})
 const config={version:1,start,end,observer:{yaw:0,range:24,halfAngle:1.35,memory:3}}
 let probe,next,reopenedMotion
 const build=(override={})=>createStudioNavigationProbe(config,{
  ...createStudioNavigationPorts({field,entities:doc.entities,sim,extent}),...override})
 function sync(){motion.sync([...sim.colliders(),...allColliders(e)]);motion.step(actorAt(start),dt,{dx:0,dz:0})}
 function hit(a,b,h){return motion.toolOcclusion({...a,y:h},{...b,y:h},.02)?.id??null}
 try{
  assert.ok(Object.isFrozen(source));assert.equal(source,e.navigationObstacleSource())
  assert.equal(source.geometryRevision,0)
  const before=allColliders(e)
  assert.deepEqual(sorted(source.queryBounds(allBounds)),before)
  const edge={minX:tree.x+tree.r*.5,maxX:tree.x+tree.r+.03,minZ:tree.z-.02,maxZ:tree.z+.02}
  assert.ok(source.queryBounds(edge).some(o=>o.id===tree.id),'overlapping shape just outside query center must be included')
  for(const malformed of [{...allBounds,minX:NaN},{...allBounds,maxX:allBounds.minX},{...allBounds,maxX:extent+1e6}])
   assert.throws(()=>source.queryBounds(malformed),/Invalid ecology obstacle bounds/)
  sync();probe=await build()
  const route=probe.route().points,revision=source.geometryRevision,environmentRevision=e.revision
  e.advanceDays(1,'rain')
  assert.ok(e.revision>environmentRevision)
  assert.equal(source.geometryRevision,revision,'wetness/canopy tint is not a geometry revision')
  assert.deepEqual(sorted(source.queryBounds(allBounds)),before)
  assert.deepEqual(probe.route().points,route)
  const {point,collider,a,b}=isolatedBoulder(e),h=(collider.bottom+collider.top)*.5
  assert.equal(hit(a,b,h),collider.id)
  assert.ok(e.interact(point,'take'))
  assert.equal(source.geometryRevision,revision+1)
  assert.equal(e.carried,1)
  assert.ok(!source.queryBounds(allBounds).some(o=>o.id===collider.id))
  assert.throws(()=>probe.route(),/desatualizada/)
  assert.throws(()=>probe.observe(0),/desatualizada/)
  assert.throws(()=>probe.memory(0),/desatualizada/)
  sync();assert.equal(hit(a,b,h),null)
  const deniedBefore=source.geometryRevision
  assert.equal(e.interact({x:extent,z:0,yaw:Math.PI/2},'place'),false)
  assert.equal(source.geometryRevision,deniedBefore)
  assert.equal(e.carried,1)
  const pending=build()
  const at=placeInFreeSite(e,collider)
  assert.equal(e.carried,0)
  assert.equal(source.geometryRevision,revision+2)
  await assert.rejects(pending,/desatualizada/,'geometry changed during native async build')
  const placed=source.queryBounds(allBounds).find(o=>o.id===collider.id)
  assert.ok(placed);assert.ok(Math.hypot(placed.x-at.x,placed.z-at.z)<1e-9)
  assert.equal(placed.r,collider.r)
  sync()
  assert.equal(hit({x:placed.x-1.5,z:placed.z},{x:placed.x+1.5,z:placed.z},(placed.bottom+placed.top)*.5),collider.id)
  next=await build()
  assert.ok(next.route().points)
  assert.equal(next.stats().staticSolids,probe.stats().staticSolids)
  const checkpoint=e.checkpoint(),restored=makeWorld(doc,checkpoint),restoredSource=restored.field.ecology.navigationObstacleSource()
  assert.notEqual(restoredSource,source,'reopening owns a fresh runtime geometry lifetime')
  assert.equal(restoredSource.identity,source.identity)
  assert.equal(restoredSource.geometryRevision,0)
  assert.deepEqual(restored.field.ecology.checkpoint(),checkpoint)
  assert.deepEqual(sorted(restoredSource.queryBounds(allBounds)),sorted(source.queryBounds(allBounds)))
  reopenedMotion=characterController(studioSpec,restored.field,{splitSupport:false})
  reopenedMotion.sync(allColliders(restored.field.ecology));reopenedMotion.step(actorAt(start),dt,{dx:0,dz:0})
  assert.equal(reopenedMotion.toolOcclusion({x:placed.x-1.5,y:(placed.bottom+placed.top)*.5,z:placed.z},
   {x:placed.x+1.5,y:(placed.bottom+placed.top)*.5,z:placed.z},.02)?.id,collider.id)
  await assert.rejects(build({ecologyObstacleSource:restoredSource}),/inválida/)
  await assert.rejects(build({colliders:[collider]}),/inválido/)
  await assert.rejects(build({ecologyObstacleSource:{...source}}),/inválida/)
  console.log('native ecology geometry revision',JSON.stringify({previous:revision,wetness:e.revision,geometry:source.geometryRevision,id:collider.id,placed,oldNativeRay:hit(a,b,h),reopened:restoredSource.geometryRevision}))
 }finally{next?.dispose();probe?.dispose();reopenedMotion?.dispose();motion.dispose();sim.dispose()}
})
test('explicit absent ecology source retains the same authored diagnostic route',async()=>{
 const {doc,terrain,field,start,end}=selectFixture(),sim=simulate(doc,terrain)
 let a,b
 try{
  const config={version:1,start,end,observer:{yaw:0,range:24,halfAngle:1.35,memory:3}}
  const ports={field,entities:doc.entities,colliders:sim.colliders(),clearSegment:sim.clearSegment,extent}
  a=await createStudioNavigationProbe(config,ports)
  b=await createStudioNavigationProbe(config,{...ports,ecologyObstacleSource:undefined})
  assert.deepEqual(a.route(),b.route());assert.deepEqual(a.stats(),b.stats())
  assert.equal(a.stats().staticSolids,0)
 }finally{b?.dispose();a?.dispose();sim.dispose()}
})

test('editor/published navigation panel retains climate-only route, retires stale geometry, and rebuilds from actual host ports',async()=>{
 const {doc,terrain,field,tree,start,end}=selectFixture(),e=field.ecology,sim=simulate(doc,terrain)
 const config={version:1,start,end,observer:{yaw:0,range:24,halfAngle:1.35,memory:3}}
 const source=e.navigationObstacleSource(),reports=[],routes=[]
 let clears=0
 const panel=navigationPanel({read:()=>({config,ports:createStudioNavigationPorts({field,entities:doc.entities,sim,extent})}),
  show:route=>routes.push(route),clear:()=>clears++,report:r=>reports.push(r)})
 try{
  assert.equal(await panel.calculate(),true);assert.ok(panel.ready)
  assert.equal(reports.at(-1).state,'ready');assert.equal(routes.at(-1).blocked,true)
  const solids=reports.at(-1).stats.staticSolids,oldRoute=routes.at(-1).points,before=e.revision
  e.advanceDays(1,'dry')
  assert.ok(e.revision>before);assert.equal(source.geometryRevision,0)
  assert.ok(panel.sample(0,start,end));assert.ok(panel.ready);assert.equal(routes.length,1)
  const {point,collider}=isolatedBoulder(e)
  const previousClears=clears
  assert.ok(e.interact(point,'take'))
  assert.equal(panel.sample(.2,start,end),null)
  assert.equal(panel.ready,false);assert.equal(reports.at(-1).state,'invalidated');assert.equal(clears,previousClears+1)
  assert.equal(await panel.calculate(),true);assert.equal(reports.at(-1).stats.staticSolids,solids-1)
  assert.equal(routes.at(-1).blocked,true)
  placeInFreeSite(e,collider)
  assert.equal(panel.sample(.4,start,end),null);assert.equal(panel.ready,false)
  assert.equal(await panel.calculate(),true);assert.equal(reports.at(-1).stats.staticSolids,solids)
  assert.equal(routes.at(-1).blocked,true)
  assert.ok(oldRoute)
 }finally{panel.dispose();sim.dispose()}
})
