import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3,Triangle } from 'three'
import { dualChunk } from '../engine/src/voxel-dual.js'
import { createVoxelPages,createVoxelField } from '../engine/src/voxel-world.js'
import { prototypePhysicalMaterials as profiles } from '../engine/src/physical-materials.js'

function manifold(mesh) {
 const counts=new Map(),links=new Map()
 for(let i=0;i<mesh.indices.length;i+=3){
  const face=Array.from(mesh.indices.slice(i,i+3),k=>new Vector3().fromArray(mesh.vertices,k*3))
  assert.ok(new Triangle(...face).getArea()>1e-10,'collapsed triangle')
  const keys=face.map(a=>a.toArray().join(','))
  for(let j=0;j<3;j++){
   const a=keys[j],b=keys[(j+1)%3],c=keys[(j+2)%3]
   const k=[a,b].sort().join('|')
   const count=counts.get(k)??[0,0]
   count[Number(a<b)]++
   counts.set(k,count)
   if(!links.has(a))links.set(a,new Map())
   links.get(a).set(b,c)
  }
 }
 for(const count of counts.values())assert.deepEqual(count,[1,1])
 for(const ring of links.values()){
  let next=ring.keys().next().value
  for(let i=0;i<ring.size;i++)next=ring.get(next)
  const seen=new Set()
  while(!seen.has(next)){seen.add(next);next=ring.get(next)}
  assert.equal(seen.size,ring.size,'disconnected vertex fan')
 }
}
test('every 2×2×2 sign mask produces closed, consistently oriented single-fan vertices',()=>{
 let split=0
 for(let mask=0;mask<256;mask++){
  const sample=(x,y,z)=>[x>=3&&x<=4&&y>=3&&y<=4&&z>=3&&z<=4&&
   mask&(1<<(x-3+2*(y-3)+4*(z-3)))?144:-112,0]
  const m=dualChunk([0,0,0],sample,(...p)=>p,[8,8,8],1)
  manifold(m)
  split+=m.stats.splitCubes
 }
 assert.ok(split>0)
})
const opts={seed:4,cellSize:.75,materials:Object.keys(profiles),profiles,deepMaterial:2,
 generatorKey:'ramp-1',heightAt:(x,z)=>3.4+.18*Math.sin(x+z),materialAt:x=>Number(x>=0)}
function seam(m) {
 const points=new Map()
 for(let i=0;i<m.vertices.length;i+=3)if(m.vertices[i]<0&&m.vertices[i]>-.75){
   const p=m.vertices.slice(i,i+3).join(',')
   points.set(p,m.normals.slice(i,i+3).join(','))
 }
 return points
}
test('shared halo vertices and normals survive LOD, trench, diagonal, ticket transfer and rehydration',()=>{
 const w=createVoxelPages({...opts,mesher:'dual'})
 assert.throws(()=>createVoxelPages({...opts,mesher:'invalid'}))
 assert.equal(createVoxelPages(opts).mesher,'tetra')
 const compare=()=>{
  const a=seam(w.mesh(-1,0)),b=seam(w.mesh(0,0,1))
  let matches=0
  for(const [p,n] of a)if(b.has(p)){matches++;assert.equal(n,b.get(p))}
  assert.ok(matches>=14)
 }
 compare()
 const initial=w.mesh(0,0)
 for(const [x,z,depth] of [[-2,1,1],[-1,2,2],[0,3,3],[1,4,2],[2,5,1],[3,5,1],[4,5,1]]){
  for(let j=0;j<depth;j++)w.prepare({mode:'dig',revision:w.revision,center:[x,4-j,z],workBudget:1e6}).commit()
  compare()
 }
 const saved=w.snapshot()
 const legacy=createVoxelPages(opts,saved)
 assert.deepEqual(legacy.carried(),w.carried())
 const reloaded=createVoxelPages({...opts,mesher:'dual'},saved)
 assert.deepEqual(reloaded.mesh(0,0),w.mesh(0,0))
 for(const lot of w.carried().reverse())w.prepare({mode:'fill',revision:w.revision,center:lot.origin,ticket:lot.ticket,workBudget:1e6}).commit()
 assert.deepEqual(w.mesh(0,0),initial)
})
test('generic SDF selects dual independently from material accounting',()=>{
 const recipe={version:1,seed:1,cellSize:.75,chunks:[1,1,1],ground:4,relief:0,cave:null,materials:['dry-loam','fractured-scree']}
 const a=createVoxelField(recipe),b=createVoxelField(recipe,null,{mesher:'dual'})
 const step={center:[4,4,4],revision:0,mode:'dig',radius:1,material:0}
 for(const w of [a,b])w.prepare(step).commit()
 assert.deepEqual(a.snapshot(),b.snapshot())
 manifold(b.mesh('0,0,0'))
 assert.ok(b.mesh('0,0,0').triangles<a.mesh('0,0,0').triangles)
})

test('scene keeps the same explicit extractor in the committed far worker, including the half-open halo',async()=>{
 const {createVoxelScene}=await import('../engine/src/voxel-world.js')
 const {createVoxelFarWorkerTask}=await import('../engine/src/voxel-far-worker-task.js')
 const {bakeVoxelHeightfieldSource}=await import('../engine/src/voxel-heightfield-source.js')
 const {Scene}=await import('three')
 const chunks=[2,1,2],cellSize=.75
 const source=bakeVoxelHeightfieldSource({...opts,chunks,origin:[-6,0,-6],paletteSize:2,deepMaterial:1})
 const recipe={version:1,seed:123,chunks,cellSize,ground:4,relief:0,cave:null,
  materials:['dry-loam','fractured-scree'],heightfieldSource:source,residency:{version:1,mode:'streamed'}}
 const task=createVoxelFarWorkerTask(),requests=[]
 const view=createVoxelScene({scene:new Scene(),recipe,mesher:'dual',farVisual:true,
  physics:{addTerrain(){throw Error('Far is visual only')},removeTerrain(){}},
  admitEdit:()=>true,farWorkerFactory:({onMessage})=>({
    send(m){requests.push(m);onMessage(task(m).message)},dispose(){}
  })})
 try{
  for(let frame=0;frame<10;frame++)view.presentFar(frame,{x:0,y:3,z:0})
  assert.equal(requests[0].mesher,'dual')
  assert.equal(requests.length,4)
  assert.equal(requests[1].mesher,undefined)
  assert.equal(view.stats.farVisual.failures,0)
  assert.equal(view.stats.farVisual.visibleMeshes,4)
  assert.equal(view.stats.farVisual.cached,4)
  assert.equal(view.stats.chunks,0)
 }finally{view.dispose()}
})
