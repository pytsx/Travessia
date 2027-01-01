import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import * as T from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'
import {farm} from '../src/farming.js'
import {bedSupportShape,measureEstablishedBedSupport,captureEstablishedBeds} from '../src/established-bed-native-support.js'

// Actual art.js is used unchanged; these native assets are normally loaded
// by the browser build. Import their actual bytes, without creating actors.
const assetHook=registerHooks({load(url,context,next){
 if(url.endsWith('.gz'))return {format:'module',source:'export default Uint8Array.from(atob('+JSON.stringify(readFileSync(new URL(url)).toString('base64'))+'),c=>c.charCodeAt(0))',shortCircuit:true}
 if(url.endsWith('.webp'))return {format:'module',source:'export default '+JSON.stringify('data:image/webp;base64,'+readFileSync(new URL(url)).toString('base64')),shortCircuit:true}
 return next(url,context)
}})
let plot
try{({plot}=await import('../src/art.js'))}finally{assetHook.deregister()}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,JSON.stringify({a,b}))
async function ready(options,at={x:1,z:3.25}){
 const g=await farm(undefined,options)
 await g.settle()
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 g.craft('hoe');g.craft('pick')
 const bed=g.world.atomic(()=>g.till(at.x,at.z))
 g.tend(bed,'sow')
 return {g,bed}
}
function choose(g,x,z,tool,mat){
 const models=[...g.world.active.values()].filter(p=>!p.lod).map(p=>new T.Mesh(voxelGeometry(p.mesh),mat))
 try{return g.preview(raycastVoxel(new T.Raycaster(new T.Vector3(x,8,z),new T.Vector3(0,-1,0)),models),tool,null,'cell',0)}
 finally{models.forEach(m=>m.geometry.dispose())}
}
function artContract(b){
 const root=plot(b);root.updateMatrixWorld(true)
 const box=new T.Box3().setFromObject(root.children[0])
 close(box.min.x,b.x-bedSupportShape.halfX);close(box.max.x,b.x+bedSupportShape.halfX)
 close(box.min.z,b.z-bedSupportShape.halfZ);close(box.max.z,b.z+bedSupportShape.halfZ)
 close(box.min.y,b.y+bedSupportShape.bottom)
 root.traverse(x=>{if(x.isInstancedMesh)x.dispose()})
}
for(const route of ['legacy','presented'])test('established native planted crop support survives adjacent terrain work: '+route,async()=>{
 let effects=0,g,bed
 ;({g,bed}=await ready({afterTerrainEdit(){const before=effects;g.world.onRollback(()=>{effects=before});effects++}}))
 const w=g.world,mat=new T.MeshBasicMaterial({side:T.DoubleSide}),writes=[];let saved,reopened
 const support=()=>measureEstablishedBedSupport(w,bed)
 const save=()=>{saved=w.snapshot();writes.push(saved.matter.revision)}
 function action(x,z,tool){
  if(route==='legacy')return ()=>[g.dig(x,z,tool)]
  const shown=choose(g,x,z,tool,mat);assert.ok(shown.allowed,shown.reason)
  return ()=>g.sculpt(shown,choose(g,x,z,tool,mat))
 }
 try{
  artContract(bed);assert.equal(support().state,'full')
  for(const [tool,origin] of [['hoe',[3,4,2]],['pick',[3,3,2]]]){
   const [lot]=w.atomic(action(2.25,1.5,tool),save)
   assert.deepEqual(lot.origin,origin);assert.equal(support().state,'full')
  }
  const prior=w.snapshot(),beforeSupport=support(),meshRefs=[...w.active.values()].map(p=>p.mesh),cargo=w.pages.carried(),solids=structuredClone(w.obstacles),terrainCount=w.physics.terrainCount
  const third=action(2.25,2.25,'hoe')
  assert.throws(()=>w.atomic(third,save),/O apoio do canteiro mudou/)
  assert.deepEqual(writes,[1,2]);assert.equal(effects,2)
  assert.deepEqual(w.snapshot(),prior);assert.deepEqual(w.pages.carried(),cargo);assert.deepEqual(w.obstacles,solids);assert.equal(w.physics.terrainCount,terrainCount)
  assert.deepEqual(support(),beforeSupport)
  for(const [i,p] of [...w.active.values()].entries())assert.strictEqual(p.mesh,meshRefs[i])
  assert.throws(action(2.25,2.25,'hoe'),/O apoio do canteiro mudou/)
  assert.deepEqual(w.snapshot(),prior);assert.equal(effects,2)
  reopened=await farm(JSON.parse(JSON.stringify(saved)));await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),prior);assert.deepEqual(measureEstablishedBedSupport(reopened.world,reopened.world.data.beds[0]),beforeSupport)
  assert.ok(reopened.world.data.beds[0].planted)
  // A far center in the same native page remains legal.
  const [distant]=w.atomic(action(5.25,3.75,'hoe'),save)
  assert.deepEqual(distant.origin,[7,4,5]);assert.deepEqual(writes,[1,2,3]);assert.equal(effects,3);assert.deepEqual(support(),beforeSupport)
 }finally{mat.dispose();reopened?.world.dispose();w.dispose()}
})
test('distant same-page edit does not query native bed support',()=>{
 // Same dirty page, outside the actual native stencil and grade halo.
 const bed={x:1,y:3.44,z:3.25},world={get active(){assert.fail('distant crop must not query native pages')}}
 assert.deepEqual(captureEstablishedBeds(world,[bed],['0,0'],[[7,4,5]]),[])
})
test('known partially supported legacy-style crop remains loadable and retains custody',async()=>{
 const {g,bed}=await ready(undefined,{x:1,z:2.25}),w=g.world;let reopened,writes=0
 try{
  assert.equal(measureEstablishedBedSupport(w,bed).state,'partial')
  const lot=w.atomic(()=>g.dig(2.25,1.5,'hoe'),()=>writes++)
  assert.deepEqual(lot.origin,[3,4,2]);assert.equal(writes,1)
  const snapshot=w.snapshot();reopened=await farm(snapshot);await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),snapshot);assert.ok(reopened.world.data.beds[0].planted)
 }finally{reopened?.world.dispose();w.dispose()}
})
test('native partially resident crop seam defers only affected edit, resumes after residency, unrelated edit accepted',async()=>{
 const {g,bed}=await ready(undefined,{x:0,z:3}),w=g.world;let writes=0
 try{
  assert.equal(measureEstablishedBedSupport(w,bed).state,'full')
  await w.settle({x:6,z:3});g.syncBuildings()
  assert(!w.editable(-.5,bed.z));assert(w.editable(1.5,2.25));assert.equal(measureEstablishedBedSupport(w,bed).state,'unavailable')
  const prior=w.snapshot(),refs=[...w.active.values()].map(p=>p.mesh)
  assert.throws(()=>w.atomic(()=>g.dig(1.5,2.25,'hoe'),()=>writes++),/Região indisponível para verificar o apoio do canteiro/)
  assert.equal(writes,0);assert.deepEqual(w.snapshot(),prior)
  for(const [i,p] of [...w.active.values()].entries())assert.strictEqual(p.mesh,refs[i])
  const distant=w.atomic(()=>g.dig(5.25,3.75,'hoe'),()=>writes++)
  assert.deepEqual(distant.origin,[7,4,5]);assert.equal(writes,1)
  await w.settle();g.syncBuildings()
  assert.equal(measureEstablishedBedSupport(w,bed).state,'full')
  const near=w.atomic(()=>g.dig(1.5,2.25,'hoe'),()=>writes++)
  assert.deepEqual(near.origin,[2,4,3]);assert.equal(writes,2);assert.equal(measureEstablishedBedSupport(w,bed).state,'full')
 }finally{w.dispose()}
})
