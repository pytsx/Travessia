import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {createVoxelField,createVoxelScene,voxelRecipe,voxelTetraSolidFraction} from '../engine/src/voxel-world.js'
import {prototypePhysicalMaterials} from '../engine/src/physical-materials.js'
import {prepareCharacters,characterWorld} from '../engine/src/character-controller.js'
import {rigidWorld,createTerrainPortGroup} from '../engine/src/rigid-bodies.js'
const legacy={version:1,seed:14527,chunks:[2,2,2],cellSize:1,ground:6.5,relief:0,cave:{y:2.5,z:8,radius:1.5},materials:['dry-loam','fractured-scree']}
const recipe={...legacy,materials:['river-sand','dry-loam','fractured-scree'],mechanics:{version:1,profiles:prototypePhysicalMaterials}}
const patch=(revision,mode,material,workBudget=1e9)=>({revision,mode,center:[8,9,8],radius:2,material,workBudget})
const distance=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<=eps,`${a} != ${b}`)
function meshHash(f){
 const h=createHash('sha256');h.update(JSON.stringify(f.snapshot()))
 for(const key of f.keys){const m=f.mesh(key);for(const v of [m.vertices,m.normals,m.uv,m.indices])h.update(new Uint8Array(v.buffer));h.update(JSON.stringify(m.groups))}
 return h.digest('hex')
}
function volume(field){
 let v=0
 // Independent geometric closed-surface signed volume oracle. Positions
 // are the actual rendered/native collision Float32 triangles.
 for(const key of field.keys){const mesh=field.mesh(key),p=mesh.vertices
  for(let i=0;i<mesh.indices.length;i+=3){
   const a=mesh.indices[i]*3,b=mesh.indices[i+1]*3,c=mesh.indices[i+2]*3
   v+=(p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]))/6
  }
 }
 return v
}
test('exact piecewise tetra solid volume: analytical fractions, complement and all vertex reorderings',()=>{
 const f=voxelTetraSolidFraction
 assert.equal(f([1,1,1,1]),1);assert.equal(f([-1,-1,-1,-1]),0)
 distance(f([1,-1,-1,-1]),.125);distance(f([-1,1,1,1]),.875);distance(f([1,1,-1,-1]),.5)
 distance(f([2,-1,-2,-3]),2/3*2/4*2/5)
 function permutations(a){return a.length<2?[a]:a.flatMap((x,i)=>permutations(a.filter((_,j)=>j!==i)).map(p=>[x,...p]))}
 for(const values of [[3,17,-29,-41],[3,-2,-99,-5],[2,17,19,-48],[-10000,32767,-1,32000]]){
   const expected=f(values)
   for(const p of permutations(values)){distance(f(p),expected);distance(f(p.map(x=>-x))+expected,1)}
 }
 assert.throws(()=>f([0,1,-1,2]))
})
test('legacy recipe and geometry bytes unchanged with mechanics absent (frozen core SHA-256 snapshots)',()=>{
 const f=createVoxelField(legacy)
 assert.equal(meshHash(f),'e2526ccb83f7c83285542020b38d86f61673696ed3c61b63f048e3e555ed3fd9')
 f.prepare({revision:0,mode:'fill',center:[8,9,8],radius:2,material:1}).commit()
 assert.equal(meshHash(f),'03466ef91d010f4384a8d3fbad07a6402120ca3e977a3f9625f7c730e92e38fd')
 f.prepare({revision:1,mode:'dig',center:[8,9,8],radius:2,material:1}).commit()
 assert.equal(meshHash(f),'be0794acefa2d000d4418f6d154c82532e8d117a97bcb6e50302de66b2947468')
})
test('three material palette, canonical physical recipe, exact geometry volume and no free repaint/air edits',()=>{
 const r=voxelRecipe(recipe);assert.equal(r.materials.length,3)
 const reverse=Object.fromEntries(Object.entries(recipe.mechanics.profiles).reverse().map(([k,v])=>[k,Object.fromEntries(Object.entries(v).reverse())]))
 assert.deepEqual(voxelRecipe({...recipe,mechanics:{version:1,profiles:reverse}}),r)
 const f=createVoxelField(recipe),v0=volume(f)
 assert.ok(v0>0);assert.equal(f.sample(8,6,8)[1],0);assert.equal(f.sample(8,5,8)[1],1)
 // Deep material in actual solid outside the cave.
 assert.equal(f.sample(8,3,3)[1],2)
 const fill=f.prepare(patch(0,'fill',0));assert.ok(fill.effort.volumeM3>0)
 const orig=f.snapshot();assert.equal(fill.effort.spentJ,0);assert.deepEqual(f.snapshot(),orig)
 fill.commit()
 const v1=volume(f),actualAdded=v1-v0
 distance(actualAdded,fill.effort.volumeM3,1e-4)
 distance(fill.effort.requiredJ,fill.effort.volumeM3*600)
 assert.equal(f.sample(8,9,8)[1],0)
 const repaint=f.prepare(patch(1,'fill',2));assert.equal(repaint.changed,0);assert.equal(repaint.effort.requiredJ,0);repaint.commit()
 assert.equal(f.revision,1);assert.equal(f.sample(8,9,8)[1],0)
 const dig=f.prepare(patch(1,'dig',0));dig.commit()
 distance(v1-volume(f),dig.effort.volumeM3,1e-4)
 const redig=f.prepare(patch(2,'dig',2));assert.equal(redig.changed,0);assert.equal(redig.effort.requiredJ,0)
 const saved=f.snapshot(),reopen=createVoxelField(recipe,JSON.parse(JSON.stringify(saved)))
 assert.equal(meshHash(reopen),meshHash(f))
 const changedProfile={...recipe,mechanics:{version:1,profiles:{...prototypePhysicalMaterials,'river-sand':{...prototypePhysicalMaterials['river-sand'],excavationJPerM3:1801}}}}
 assert.throws(()=>createVoxelField(changedProfile,saved))
 assert.throws(()=>voxelRecipe({...recipe,mechanics:{version:1,profiles:{'river-sand':prototypePhysicalMaterials['river-sand']}}}))
 assert.throws(()=>f.prepare({...patch(2,'dig',0),workBudget:-1}))
 console.log('Actual mesh volume oracle',JSON.stringify({base:v0,added:actualAdded,addReceipt:fill.effort,removed:v1-volume(f),digReceipt:dig.effort}))
})
await prepareCharacters()
const datum={step:1,resolution:16,height:()=>0}
function walk(native){const p={x:-4,y:6.6,z:0,r:.36,vx:0,vy:0,vz:0,grounded:false};for(let i=0;i<140;i++)native.step(p,1/60,{dx:.05,dz:0});return p}
function run(material,budget){
 const kcc=characterWorld(datum,{extent:8,streamedTerrain:true}),rigid=rigidWorld(datum,{extent:8,streamedTerrain:true}),ports=createTerrainPortGroup([kcc,rigid])
 const scene=new T.Scene();let allowed=true
 const world=createVoxelScene({recipe,scene,physics:ports,admitEdit:()=>allowed})
 try{
  const baseline=walk(kcc),fill=world.edit(patch(0,'fill',material))
  assert.equal(fill.status,'committed');distance(fill.effort.spentJ,fill.effort.requiredJ)
  const blocked=walk(kcc);assert.ok(baseline.x>2.5&&blocked.x<-.5)
  const before=world.snapshot(),stats=world.stats,geometry=world.navigationInput()
  allowed=false;const deniedHost=world.edit(patch(1,'dig',material))
  assert.equal(deniedHost.status,'denied');assert.equal(deniedHost.reason,'occupied-or-host-denied');assert.equal(deniedHost.effort.spentJ,0)
  assert.deepEqual(world.snapshot(),before);assert.deepEqual(world.stats,stats)
  allowed=true
  const first=world.edit(patch(1,'dig',material,budget))
  const after=walk(kcc)
  if(first.status==='denied'){
    assert.equal(first.reason,'insufficient-work');assert.equal(first.effort.spentJ,0);assert.deepEqual(world.snapshot(),before)
    assert.deepEqual(world.stats,stats);assert.deepEqual(world.navigationInput(),geometry);assert.deepEqual(after,blocked)
    const stronger=world.edit(patch(1,'dig',material,first.effort.requiredJ))
    assert.equal(stronger.status,'committed');distance(stronger.effort.spentJ,first.effort.requiredJ)
    const reopened=walk(kcc);assert.ok(reopened.x>2.5&&reopened.grounded)
    return {material,fill,blocked,first,after,stronger,reopened,baseline}
  }
  assert.equal(first.status,'committed');assert.ok(after.x>2.5&&after.grounded);distance(first.effort.spentJ,first.effort.requiredJ)
  return {material,fill,blocked,first,after,baseline}
 }finally{world.dispose();ports.dispose();kcc.dispose();rigid.dispose()}
}
test('same actual native wall and work budget: sand opens, stone denies and remains, stronger work opens stone',()=>{
 const soft=run(0,150000),hard=run(2,150000)
 assert.deepEqual(soft.blocked,hard.blocked)
 distance(soft.fill.effort.volumeM3,hard.fill.effort.volumeM3)
 distance(soft.first.effort.volumeM3,hard.first.effort.volumeM3)
 assert.equal(soft.first.status,'committed');assert.equal(hard.first.status,'denied')
 assert.ok(hard.first.effort.requiredJ>soft.first.effort.requiredJ*5)
 console.log('Native same budget terrain mechanics',JSON.stringify({budget:150000,soft,hard}))
})
