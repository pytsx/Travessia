import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {voxelRecipe} from '../engine/src/voxel-world.js'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {mountStudioVoxelPreview} from '../studio/voxel-preview.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '../engine/src/living-environment.js'
import {exposedSurface} from '../engine/src/exposed-surface.js'
import {prototypePhysicalMaterials} from '../engine/src/physical-materials.js'
const json=x=>JSON.parse(JSON.stringify(x))
const stroke=(kind,x,z,radius)=>({kind,points:[[x,z]],radius,softness:.45,strength:1,erase:false})
const recipe=id=>voxelRecipe({version:1,seed:318726,chunks:[2,2,2],cellSize:1.25,ground:6.5,relief:.6,cave:{y:2.5,z:8,radius:1.5},materials:[id,'dry-loam']})
const makeDoc=id=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain'},voxelTerrain:{version:1,recipe:json(recipe(id))},ecology:{...territory(42),strokes:[stroke('forest',0,0,7),stroke('reserve',-5,-5,2)]}})
await prepareCharacters()
const open=(doc,checkpoint=null,legacy=false)=>{
 const d=validate(doc),t=makeWorld(d,checkpoint),sim=simulate(d,t,new Map()),scene=new T.Scene()
 let mount
 try{
  mount=mountStudioVoxelPreview({scene,document:t.voxel,spec:studioSpec,field:t.field,rigidPort:sim.voxelPort,quality:0})
  const spawn=mount.resolveSpawn(d.playerSpawn)
  const nav=mount.navigationInput()
  const habitat=mount.habitatInput(),surface=exposedSurface(habitat,worldExtent(d))
  assert.deepEqual(habitat.positions,nav.positions);assert.deepEqual(habitat.indices,nav.indices)
  t.field.bindHabitat(legacy?nav:habitat,spawn)
  scene.updateMatrixWorld(true)
  const sample=(x,z)=>{
   const hit=new T.Raycaster(new T.Vector3(x,30,z),new T.Vector3(0,-1,0)).intersectObject(mount.root,true)[0]
   if(!hit)return null
   const h=mount.sample({x,y:hit.point.y+.3,z},1,.3)
   assert.ok(h&&Math.abs(h.point.y-hit.point.y)<.002)
   return {y:hit.point.y,id:d.voxelTerrain.recipe.materials[hit.face.materialIndex],material:surface.surfaceMaterialAt(x,z),rock:t.field.ecology.sample('rock',x,z),moss:t.field.ecology.sample('moss',x,z),porosity:t.field.ecology.sample('porosity',x,z),protected:t.field.ecology.protectedAt(x,z)}
  }
  return {mount,doc:d,field:t.field,sim,scene,nav,habitat,surface,spawn,sample,dispose(){mount.dispose();sim.dispose();assert.equal(scene.children.length,0)}}
 }catch(err){mount?.dispose();sim.dispose();throw err}
}
let evidence
test('native Studio actual surface witness and persisted habitat baseline',()=>{
 const A=open(makeDoc('river-sand')),B=open(makeDoc('fractured-scree'))
 let reopenA,crossB
 try{
  assert.deepEqual(A.nav,B.nav)
  assert.deepEqual(A.spawn,B.spawn)
  assert.equal(A.mount.stats.triangles,B.mount.stats.triangles)
  assert.equal(A.mount.stats.characterColliders,A.mount.stats.rigidColliders)
  const rows=[]
  for(let z=-6;z<=6;z+=1)for(let x=-6;x<=6;x+=1){
   const a=A.sample(x,z),b=B.sample(x,z);assert.ok(a&&b);assert.equal(a.y,b.y);assert.equal(a.protected,b.protected)
   rows.push({x,z,a,b})
  }
  const mineral=rows.filter(r=>r.a.id==='river-sand'&&r.b.id==='fractured-scree'&&!r.a.protected)
  assert(mineral.length>10)
  assert(rows.some(r=>r.a.protected))
  assert(rows.every(r=>r.a.material===r.a.id&&r.b.material===r.b.id),'native visible material matches habitat oracle')
  for(const g of [A,B])assert(g.field.ecology.points.every(q=>!g.field.ecology.protectedAt(q.x,q.z)),'protected area excludes occupants')
  const ac=A.field.ecology.checkpoint(),bc=B.field.ecology.checkpoint()
  reopenA=open(json(A.doc),json(ac))
  assert.deepEqual(reopenA.nav,A.nav)
  assert.deepEqual(reopenA.field.ecology.checkpoint(),ac)
  let crossAccepted=false,crossEquality=false
  try{crossB=open(json(B.doc),json(ac));crossAccepted=true;crossEquality=JSON.stringify(crossB.field.ecology.checkpoint())===JSON.stringify(ac)}catch{}
  evidence={triangles:A.nav.indices.length/3,rows:rows.length,minerals:mineral.length,protected:rows.filter(r=>r.a.protected).length,
   rockDifferences:mineral.filter(r=>r.a.rock!==r.b.rock).length,mossDifferences:mineral.filter(r=>r.a.moss!==r.b.moss).length,
   porosityDifferences:mineral.filter(r=>r.a.porosity!==r.b.porosity).length,newMarker:ac.substrateIdentity===A.surface.substrateIdentity,substrateIdentitySame:A.surface.substrateIdentity===B.surface.substrateIdentity,identitySame:ac.identity===bc.identity,crossAccepted,crossEquality,
   datum:[A.field.height(2,2),B.field.height(2,2)],navFields:Object.keys(A.nav),sample:mineral[Math.floor(mineral.length/2)]}
  console.log('GE_NATIVE_HABITAT',JSON.stringify(evidence))
 }finally{crossB?.dispose();reopenA?.dispose();B.dispose();A.dispose()}
})
test('expected authority: material replacement with identical geometry changes native habitat',()=>{
 assert.ok(evidence,'Native prerequisite did not execute')
 assert.ok(evidence.rockDifferences>0,'Native upper surfaces are different materials but habitat rock remains identical')
 assert.ok(evidence.mossDifferences>0,'Native habitat colony opportunity must respond to actual substrate')
 assert.equal(evidence.substrateIdentitySame,false,'Separate physical substrate identity must differ')
})
test('checkpoint consumer must reject foreign lithology',()=>{
 assert.equal(evidence.newMarker,true,'New habitat checkpoint must carry the authoritative substrate identity')
 assert.equal(evidence.identitySame,false,'Habitat checkpoint must consume the authoritative substrate identity')
 assert.equal(evidence.crossAccepted,false,'Foreign lithology checkpoint must fail closed')
})
test('local native mineral zone affects only its physical footprint, preserves geometry and protected placement',()=>{
 const palette=['river-sand','dry-loam','fractured-scree']
 const base={...json(recipe('river-sand')),materials:palette,mechanics:{version:1,profiles:Object.fromEntries(palette.map(id=>[id,prototypePhysicalMaterials[id]]))}}
 const d=makeDoc('river-sand');d.voxelTerrain.recipe=json(voxelRecipe(base))
 const q=json(d);q.voxelTerrain.recipe=json(voxelRecipe({...base,materialZones:[{min:[10,10],max:[14,14],material:'fractured-scree'}]}))
 const A=open(d),B=open(q)
 try{
  function nativeGeometry(nav){const out=[];for(let k=0;k<nav.indices.length;k+=3){const a=[];for(let j=0;j<3;j++){const i=3*nav.indices[k+j];a.push(Array.from(nav.positions.subarray(i,i+3)).join(','))}out.push(a.sort().join('|'))}return out.sort()}
  assert.deepEqual(nativeGeometry(A.nav),nativeGeometry(B.nav),'material regrouping cannot change native geometry')
  assert.deepEqual(A.spawn,B.spawn)
  assert.equal(A.mount.stats.characterColliders,B.mount.stats.characterColliders)
  let changed=0,near=0,far=0,farStable=0,protectedCount=0
  for(let x=-6;x<=6;x++)for(let z=-6;z<=6;z++){
   const a=A.sample(x,z),b=B.sample(x,z)
   assert.equal(a.y,b.y);assert.equal(a.protected,b.protected)
   if(a.protected)protectedCount++
   if(a.id!==b.id&&!a.protected){
    changed++
    if(a.rock!==b.rock)near++
   }
   if(x<=-3&&z<=-3){
    far++
    if(a.id===b.id&&a.material===b.material&&a.rock===b.rock&&a.moss===b.moss&&a.porosity===b.porosity)farStable++
   }
  }
  assert(changed>5&&near>0)
  assert.equal(farStable,far)
  for(const g of [A,B])assert(g.field.ecology.points.every(q=>!g.field.ecology.protectedAt(q.x,q.z)))
  console.log('GE_NATIVE_LOCAL_ZONE',JSON.stringify({changed,near,far,farStable,protectedCount,triangles:A.nav.indices.length/3}))
 }finally{A.dispose();B.dispose()}
})
test('physical substrate adapter rejects invalid groups, reads highest upward face and preserves legacy height',()=>{
 const materials=['river-sand','fractured-scree','dry-loam']
 function input(layers){
  const p=[],ids=[],groups=[]
  for(const {y,id,down} of layers){
   const at=p.length/3,s=ids.length
   p.push(-2,y,-2,-2,y,2,2,y,-2,2,y,2)
   ids.push(...(down?[0,2,1,2,3,1]:[0,1,2,2,1,3]).map(i=>at+i))
   groups.push({start:s,count:6,materialIndex:materials.indexOf(id)})
  }
  return {positions:Float32Array.from(p),indices:Uint32Array.from(ids),revision:7,substrate:{version:1,recipeKey:'12345678',materials:[...materials],groups}}
 }
 const a=input([{y:1,id:'river-sand'},{y:3,id:'fractured-scree',down:true},{y:0,id:'dry-loam'}])
 const b=input([{y:1,id:'fractured-scree'},{y:3,id:'river-sand',down:true},{y:0,id:'dry-loam'}])
 const A=exposedSurface(a,3),B=exposedSurface(b,3),legacy=exposedSurface({positions:a.positions,indices:a.indices,revision:7},3)
 for(let x=-3;x<=3;x+=.25)for(let z=-3;z<=3;z+=.25){
  assert.equal(A.height(x,z),legacy.height(x,z));assert.equal(B.height(x,z),legacy.height(x,z))
  assert.equal(A.hasSurface(x,z),legacy.hasSurface(x,z))
  const present=Math.abs(x)<=2&&Math.abs(z)<=2
  assert.equal(A.surfaceMaterialAt(x,z),present?'river-sand':null)
  assert.equal(B.surfaceMaterialAt(x,z),present?'fractured-scree':null)
 }
 const tie=exposedSurface(input([{y:1,id:'river-sand'},{y:1,id:'fractured-scree'}]),3)
 assert.equal(tie.surfaceMaterialAt(0,0),null)
 assert.equal(exposedSurface(input([{y:1.1,id:'fractured-scree'},{y:1,id:'river-sand'}]),3).surfaceMaterialAt(0,0),'fractured-scree')
 assert.notEqual(A.substrateIdentity,B.substrateIdentity)
 assert.equal(exposedSurface(a,3).substrateIdentity,A.substrateIdentity)
 for(const groups of [a.substrate.groups.slice(1),[...a.substrate.groups,a.substrate.groups[0]],[{...a.substrate.groups[0],count:5},...a.substrate.groups.slice(1)],[{...a.substrate.groups[0],materialIndex:99},...a.substrate.groups.slice(1)]])assert.throws(()=>exposedSurface({...a,substrate:{...a.substrate,groups}},3))
 assert.throws(()=>exposedSurface({...a,positions:Float32Array.from(a.positions.map((v,i)=>i===0?NaN:v))},3))
 assert.throws(()=>exposedSurface({...a,indices:Uint32Array.from(a.indices.map((v,i)=>i===0?1e6:v))},3))
 a.positions[1]=7;a.substrate.materials[0]='mutated';a.substrate.groups[0].materialIndex=2
 assert.equal(A.height(0,0),1);assert.equal(A.surfaceMaterialAt(0,0),'river-sand');assert.equal(legacy.surfaceMaterialAt,undefined)
})

test('existing height-only habitat checkpoint reopens without silent material migration; new marker is mandatory',()=>{
 const d=makeDoc('river-sand'),old=open(d,null,true)
 let legacy,modern,modernReload
 try{
  const before=old.field.ecology.checkpoint(),points=structuredClone(old.field.ecology.points)
  assert(!Object.hasOwn(before,'substrateIdentity'),'old checkpoint does not contain marker')
  legacy=open(json(old.doc),json(before))
  assert.deepEqual(legacy.field.ecology.checkpoint(),before)
  assert.deepEqual(legacy.field.ecology.points,points)
  for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++){
   for(const key of ['rock','porosity','moss','canopy','cover'])
    assert.equal(legacy.field.ecology.sample(key,x,z),old.field.ecology.sample(key,x,z),'legacy fallback remains exact')
  }
  modern=open(json(old.doc))
  const checkpoint=modern.field.ecology.checkpoint()
  assert.equal(checkpoint.substrateIdentity,modern.surface.substrateIdentity)
  assert.notEqual(checkpoint.identity,before.identity)
  modernReload=open(json(modern.doc),json(checkpoint))
  assert.deepEqual(modernReload.field.ecology.checkpoint(),checkpoint)
  const stripped=json(checkpoint);delete stripped.substrateIdentity
  assert.throws(()=>open(json(modern.doc),stripped),/incompatível/i)
 }finally{modernReload?.dispose();modern?.dispose();legacy?.dispose();old.dispose()}
})
