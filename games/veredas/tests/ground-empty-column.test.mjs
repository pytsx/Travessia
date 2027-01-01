import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {noise} from '@travessia/engine'
import {openWorld,generate} from '../src/world.js'
import {ground} from '../src/ground-view.js'
import {cell} from '../src/land.js'

const legacy=[
 '2295c23e88d81fb7a7637a310fdadfcea8ef871d33c130fa8550571517919151',
 '3c398621ae685c72b9283005aa4d01bd4eab024a083b216c10c8353e021f0f76',
 'df27a6d0c8e3cbdfb5e26254a3c84ec76dd4c27eddced1149ebff50ad37f74ac',
 '11cc360bc1520bc612f0713f863134b95a5977129ac28ca05f1cf4cf37dcbb55',
]
function render(world,materials,tone,{empty=false}={}){
 const hash=createHash('sha256'),geometryHash=createHash('sha256'),meshes=[]
 let nativeFallbackWitnesses=0
 try{
  for(const page of [...world.active.values()].sort((a,b)=>a.key.localeCompare(b.key)))if(!page.lod){
   const mesh=ground(page,materials,tone,world),g=mesh.geometry,p=g.attributes.position,w=g.attributes.weights
   meshes.push(mesh)
   assert.equal(g.index.array,page.mesh.indices);assert.equal(p.array,page.mesh.vertices)
   assert.deepEqual(g.groups,page.mesh.groups)
   hash.update(page.key)
   for(const k of ['weights','color','uv'])hash.update(Buffer.from(g.attributes[k].array.buffer))
   geometryHash.update(page.key);geometryHash.update(Buffer.from(p.array.buffer));geometryHash.update(Buffer.from(g.index.array.buffer))
   const faces=new Map()
   for(const group of g.groups)for(let i=group.start;i<group.start+group.count;i+=3){
    for(const j of [g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)]){
     if(!faces.has(j))faces.set(j,new Set())
     faces.get(j).add(group.materialIndex)
    }
   }
   for(const [i,incident] of faces){
    const got=[w.getX(i),w.getY(i),w.getZ(i)]
    assert.ok(got.every(v=>Number.isFinite(v)&&v>=0&&v<=1.000001))
    assert.ok(Math.abs(got.reduce((a,b)=>a+b,0)-1)<1e-6,'normalized native material mix')
    if(!empty||incident.size!==1)continue
    const x=p.getX(i)/cell,z=p.getZ(i)/cell,ix=Math.floor(x),iz=Math.floor(z)
    const expected=[0,0,0];let absent=0
    for(let j=0;j<2;j++)for(let k=0;k<2;k++){
     const coefficient=(j?x-ix:1-(x-ix))*(k?z-iz:1-(z-iz)),top=world.top((ix+j)*cell,(iz+k)*cell)
     if(top)expected[world.land.materials.indexOf(top.material)]+=coefficient
     else absent+=coefficient
    }
    if(absent>1e-5){
     expected[[...incident][0]]+=absent
     assert.ok(expected.every((v,j)=>Math.abs(v-got[j])<1e-6),'missing palette owns only its actual native incident material')
     nativeFallbackWitnesses++
    }
   }
  }
  if(empty){
   assert.ok(nativeFallbackWitnesses>0,'visible native walls witness the missing-column material fraction')
   const x=5.25,z=3.75
   for(const mesh of meshes)mesh.updateMatrixWorld(true)
   const ray=new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0))
   assert.equal(ray.intersectObjects(meshes,false).length,0,'no fictitious rendered bottom')
   assert.equal(world.top(x,z),null);assert.equal(world.surface(x,z),null)
   assert.equal(world.physics.sweepTerrainContact({x,y:8,z},{x,y:0,z},.012),null,'no fictitious native contact')
  }
  return {optical:hash.digest('hex'),geometry:geometryHash.digest('hex'),nativeFallbackWitnesses}
 }finally{meshes.forEach(m=>m.geometry.dispose())}
}
test('Veredas empty editable column renders native walls and reopens without material fabrication',async()=>{
 const world=await openWorld(generate(4172));let reopened
 const materials=world.land.materials.map(()=>new T.MeshBasicMaterial({side:T.DoubleSide})),tone=noise(world.land.seed+1)
 try{
  await world.settle();const x=5.25,z=3.75,items=[]
  const initial=render(world,materials,tone)
  for(let revision=0;revision<4;revision++){
   assert.equal(render(world,materials,tone).optical,legacy[revision],'unchanged optical bytes for valid previous scene')
   const center=world.top(x,z).center
   const item=world.edit({mode:'dig',center,revision:world.pages.revision,workBudget:1e5});items.push({center,ticket:item.ticket})
  }
  assert.equal(world.pages.revision,4)
  const deep=render(world,materials,tone,{empty:true})
  reopened=await openWorld(JSON.parse(JSON.stringify(world.snapshot())));await reopened.settle()
  assert.deepEqual(render(reopened,materials,tone,{empty:true}),deep,'valid empty-column save renders identically')
  reopened.dispose();reopened=null
  for(const {center,ticket} of items.reverse())world.edit({mode:'fill',center,ticket,revision:world.pages.revision,workBudget:1e5})
  assert.equal(world.pages.snapshot().deltas.length,0)
  const restored=render(world,materials,tone)
  assert.deepEqual(restored,initial,'return original material lots, restore mesh and optics')
  assert.ok(world.surface(x,z),'native support restored, never fabricated')
  console.log(JSON.stringify({deep,restored}))
 }finally{reopened?.dispose();world.dispose();materials.forEach(m=>m.dispose())}
})
