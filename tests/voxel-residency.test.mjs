import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe,voxelResidencyBudget} from '../engine/src/voxel-world.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
const recipe={version:1,seed:14527,chunks:[4,3,4],cellSize:1,ground:7,relief:0,cave:null,
 materials:['dry-loam','fractured-scree'],residency:{version:1,mode:'streamed'}}
const datum={step:1,resolution:32,height:()=>0}
const turn=()=>new Promise(setImmediate)
const initialPins=['0,0,0','0,1,0']
const seamPins=['0,0,0','0,1,0','1,0,0','1,1,0']
const far=['3,0,3','3,1,3','3,2,3']
function bounds(p,dx=0,jump=false){
 // This is an explicit host guard for this native test, not an engine
 // simulation: conservative swept capsule footprint incl descent margin.
 return {min:[Math.min(p.x,p.x+dx)-p.r,p.y-.25,p.z-p.r],
   max:[Math.max(p.x,p.x+dx)+p.r,p.y+1.8+(jump?1.5:.25),p.z+p.r]}
}
function overlaps(a,b){return a.min.every((v,i)=>v<=b.max[i]&&b.min[i]<=a.max[i])}
await prepareCharacters()
function fixture(snapshot=null){
 const scene=new T.Scene(),kcc=characterWorld(datum,{extent:16,streamedTerrain:true,terrainOcclusion:true}),
       rigid=rigidWorld(datum,{extent:16,streamedTerrain:true,terrainOcclusion:true}),ports=createTerrainPortGroup([kcc,rigid])
 const active=new Map(),created=[],removed=[]
 let actor=null,nativeSteps=0,deniedSteps=0
 const physics={addTerrain(...args){
   const [id,v,i]=args;assert.ok(!active.has(id));ports.addTerrain(...args);active.set(id,{id,v,i});created.push(id)
 },removeTerrain(id){assert.ok(active.has(id));ports.removeTerrain(id);active.delete(id);removed.push(id);return true}}
 const world=createVoxelScene({recipe,snapshot,scene,physics,admitEdit:({bounds:b})=>!rigid.occupiesBounds(b)&&(!actor||!overlaps(bounds(actor),b))})
 const start={x:-11,y:7.1,z:-12,r:.36,vx:0,vy:0,vz:0,grounded:false}
 function step(p,dx=0,jump=false){
   actor=p
   if(!world.ready(bounds(p,dx,jump))){deniedSteps++;return false}
   kcc.step(p,1/60,{dx,dz:0,jump});nativeSteps++;return true
 }
 async function load(pins,at={x:-11,y:7,z:-12}){
   for(let i=0;i<20;i++){
     const old=world.stats.residency.loads
     world.updateResidency(at,pins);await turn()
     assert.ok(world.stats.residency.loads-old<=2);assert.ok(world.stats.residency.attached<=12)
     assert.equal(ports.terrainCount,active.size);assert.equal(ports.terrainCount,scene.children[0].children.length)
     if(!world.stats.residency.backlog)break
   }
   assert.equal(world.stats.residency.ready,pins.length)
   assert.equal(world.stats.residency.backlog,0)
 }
 const receipt=()=>Object.fromEntries([...active].map(([id,v])=>[id.split(':')[1],{id,v:v.v.slice(),i:v.i.slice()}]))
 function dispose(){
   world.dispose();assert.equal(active.size,0);assert.equal(ports.terrainCount,0)
   assert.equal(created.length,removed.length);assert.equal(new Set(removed).size,removed.length)
   ports.dispose();kcc.dispose();rigid.dispose()
 }
 return {world,kcc,rigid,scene,ports,step,load,receipt,start,dispose,get steps(){return nativeSteps},get denied(){return deniedSteps}}
}
test('global streamed recipe stays sparse, bounded axes and no resident allocation at creation',()=>{
 const f=createVoxelField(recipe);assert.equal(f.keys.length,48);assert.equal(f.snapshot().deltas.length,0)
 assert.throws(()=>voxelRecipe({...recipe,chunks:[9,1,1]}))
 const {residency,...legacy}=recipe;assert.throws(()=>voxelRecipe(legacy))
 assert.throws(()=>voxelRecipe({...recipe,residency:{version:1,mode:'unknown'}}))
 const g=fixture()
 try{
   assert.equal(g.world.stats.residency.worldChunks,48);assert.equal(g.world.stats.residency.attached,0);assert.equal(g.ports.terrainCount,0)
   assert.deepEqual(g.world.keysForBounds({min:[-8,8,-12],max:[-8,8,-12]}),['0,0,0','1,0,0','0,1,0','1,1,0'])
   assert.equal(g.world.ready({min:[-17,0,0],max:[-15,1,1]}),false)
   assert.throws(()=>g.world.updateResidency({x:0,y:0,z:0},f.keys.slice(0,13)),/pins/)
   assert.equal(g.world.stats.residency.attached,0)
 }finally{g.dispose()}
})
test('actual native KCC horizontal and vertical trajectory is guarded by resident swept data; no step while missing',async()=>{
 const f=fixture()
 try{
   const actor={...f.start},before={...actor}
   assert.equal(f.step(actor),false);assert.deepEqual(actor,before);assert.equal(f.steps,0)
   await f.load(['0,0,0'])
   assert.equal(f.ports.terrainCount,1) // actual ground collider loaded; upper data absent
   assert.equal(f.step(actor),false);assert.equal(f.steps,0);assert.deepEqual(actor,before)
   await f.load(initialPins)
   assert.equal(f.world.ready(bounds(actor)),true);assert.equal(f.ports.terrainCount,1) // upper chunk legitimately empty
   for(let i=0;i<40;i++)assert.equal(f.step(actor),true)
   assert.ok(actor.grounded&&Math.abs(actor.y-7)<.02,JSON.stringify(actor))
   assert.equal(f.step(actor,0,true),true)
   let peak=actor.y
   for(let i=0;i<100;i++){assert.equal(f.step(actor),true);peak=Math.max(peak,actor.y)}
   assert.ok(peak>8.15&&actor.grounded&&Math.abs(actor.y-7)<.02,JSON.stringify({peak,actor}))
   // Real horizontal KCC until the next chunk enters the swept footprint.
   let guard=false
   for(let i=0;i<120;i++){
     const prior={...actor},steps=f.steps
     if(!f.step(actor,.05)){
       assert.deepEqual(actor,prior);assert.equal(f.steps,steps);guard=true;break
     }
   }
   assert.ok(guard&&actor.x< -8.35&&actor.x> -8.6,JSON.stringify(actor))
   const stopped={...actor},steps=f.steps
   assert.equal(f.step(actor,.05),false);assert.equal(f.steps,steps);assert.deepEqual(actor,stopped)
   await f.load(seamPins)
   for(let i=0;i<65;i++)assert.equal(f.step(actor,.05),true)
   assert.ok(actor.x> -5.3&&actor.grounded,JSON.stringify(actor))
   const crossed={...actor}
   // No teleport: same native actor steps back across same resident seam.
   for(let i=0;i<140;i++){if(actor.x<=-10.9)break;assert.equal(f.step(actor,-.05),true)}
   assert.ok(actor.x<=-10.9&&actor.grounded)
   console.log('Native streamed route',JSON.stringify({peak,stopped,crossed,returned:actor,nativeSteps:f.steps,denied:f.denied,residency:f.world.stats.residency}))
 }finally{f.dispose()}
})
test('actual seam edit produces upper collider, global sparse snapshot survives full retire/revisit and exact native blockage',async()=>{
 const f=fixture()
 let snapshot,geometry,beforeBlocked
 try{
   const actor={...f.start}
   await f.load(initialPins)
   for(let i=0;i<40;i++)assert.equal(f.step(actor),true)
   const req={revision:0,mode:'fill',center:[8,8,4],radius:1,material:1}
   const denied=f.world.edit(req);assert.equal(denied.reason,'unresident-footprint');assert.equal(f.world.revision,0)
   await f.load(seamPins)
   const before=f.receipt(),filled=f.world.edit(req)
   assert.equal(filled.status,'committed');assert.equal(filled.revision,1)
   assert.ok(filled.residentDirty.includes('0,1,0')&&filled.residentDirty.includes('1,1,0'))
   assert.ok(f.ports.terrainCount>Object.keys(before).length,'upper actual native collider exists after fill')
   geometry=f.world.navigationInput();snapshot=f.world.snapshot();assert.ok(snapshot.deltas.length>0)
   for(let i=0;i<100;i++)assert.equal(f.step(actor,.05),true)
   assert.ok(actor.x< -8.5&&actor.grounded,JSON.stringify(actor));beforeBlocked={...actor}
   const steps=f.steps,attached=f.receipt()
   // This fixture explicitly pauses actor movement while viewing distant
   // data. No offscreen dynamics/integration and no teleport.
   await f.load(far,{x:12,y:8,z:12})
   assert.equal(f.world.ready(bounds(actor)),false);assert.equal(f.step(actor,.05),false)
   assert.deepEqual(actor,beforeBlocked);assert.equal(f.steps,steps)
   assert.deepEqual(f.world.snapshot(),snapshot);assert.ok(Object.values(f.receipt()).every(r=>!Object.values(attached).some(o=>o.id===r.id)))
   await f.load(seamPins)
   const revisited=f.world.navigationInput()
   assert.equal(revisited.revision,geometry.revision);assert.notEqual(revisited.residencyRevision,geometry.residencyRevision)
   assert.deepEqual(revisited.positions,geometry.positions);assert.deepEqual(revisited.indices,geometry.indices)
   for(let i=0;i<20;i++)assert.equal(f.step(actor,.05),true)
   assert.ok(actor.x< -8.5&&actor.grounded)
   assert.deepEqual(f.world.snapshot(),snapshot)
   console.log('Native voxel revisit',{filled,blocked:beforeBlocked,after:actor,nativeSteps:f.steps,stats:f.world.stats.residency})
 }finally{f.dispose()}
 const reopened=fixture(JSON.parse(JSON.stringify(snapshot)))
 try{
   await reopened.load(seamPins)
   const actual=reopened.world.navigationInput()
   assert.deepEqual(actual.positions,geometry.positions);assert.deepEqual(actual.indices,geometry.indices)
   const actor={...reopened.start}
   for(let i=0;i<40;i++)assert.equal(reopened.step(actor),true)
   for(let i=0;i<100;i++)assert.equal(reopened.step(actor,.05),true)
   assert.deepEqual(actor,beforeBlocked)
 }finally{reopened.dispose()}
})
test('resident active cap12 and empty/nonempty retirement; pending cancellation never attaches after dispose',async()=>{
 const f=fixture(),all=createVoxelField(recipe).keys
 try{
   await f.load(all.slice(0,12));assert.equal(f.world.stats.residency.peakResident,12)
   await f.load(all.slice(12,24),{x:12,y:8,z:12});assert.equal(f.world.stats.residency.peakResident,12)
   assert.equal(f.world.stats.residency.retires,12);assert.equal(f.world.stats.residency.loads,24)
   f.world.updateResidency({x:0,y:0,z:0},all.slice(24,36))
   assert.throws(()=>f.world.navigationInput(),/incomplete/)
 }finally{f.dispose()}
 await turn()
 assert.equal(f.world.stats.residency.attached,0);assert.equal(f.world.stats.residency.ready,0)
})

test('dispose after real chunk attach but before scheduler active publish retires stable provisional slot exactly once',async()=>{
 const f=fixture()
 f.world.updateResidency({x:-11,y:7,z:-12},initialPins)
 // The first microtask performs synchronous native/visual attachment;
 // worldStream's continuation publishing active leases is still pending.
 await Promise.resolve()
 assert.equal(f.world.stats.residency.attached,2);assert.equal(f.world.stats.residency.ready,0)
 assert.equal(f.ports.terrainCount,1);assert.equal(f.world.ready(bounds(f.start)),false)
 f.dispose()
 await turn()
 assert.equal(f.world.stats.residency.loads,2);assert.equal(f.world.stats.residency.retires,2)
 assert.equal(f.world.stats.residency.attached,0);assert.equal(f.world.stats.residency.ready,0)
})
test('rapid changed pins while native chunks attached but unpublished abort old slots, then load new using existing budget',async()=>{
 const f=fixture()
 try{
   f.world.updateResidency({x:-11,y:7,z:-12},initialPins)
   await Promise.resolve()
   assert.equal(f.world.stats.residency.attached,2);assert.equal(f.world.stats.residency.ready,0)
   const old=f.receipt()
   f.world.updateResidency({x:12,y:8,z:12},far)
   // Existing worldStream running budget remains occupied until old
   // provisional load callbacks retire their exact native/visual slots.
   await turn()
   assert.equal(f.world.stats.residency.attached,0);assert.equal(f.world.stats.residency.retires,2)
   await f.load(far,{x:12,y:8,z:12})
   assert.equal(f.world.stats.residency.ready,3)
   assert.ok(Object.values(f.receipt()).every(r=>!Object.values(old).some(o=>o.id===r.id)))
 }finally{f.dispose()}
})
