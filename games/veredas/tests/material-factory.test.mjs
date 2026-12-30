import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {architectureCutaway} from '@travessia/engine/architecture'
import {surfaceRecipe,surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {farm} from '../src/farming.js'
import {constructionView} from '../src/construction.js'
import {bindConstructionFinishes} from '../src/construction-finishes.js'
import {finishPreviews} from '../src/finish-editor.js'
const recipe=surfaceRecipe({...materialCatalogue['polished-walnut'].recipe,seed:713,color:'#976844',roughness:.65})
const alternate=surfaceRecipe({...recipe,seed:714})
async function house(){
 const g=await farm(),w=g.world
 try{
  await g.settle()
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe');g.gather('0:0:3','axe')
  for(let i=0;i<4;i++)g.craft('board')
  const shown=g.previewPlan({kind:'room',from:{x:.75,z:2.25}})
  assert.equal(shown.reason,null,shown.reason);g.construct(shown);return g
 }catch(e){w.dispose();throw e}
}
const finish=(g,p,slot,r)=>g.previewPlan({kind:'finish',key:p.key,level:p.level,slot,recipe:r})
const nativeRoot=(scene,p)=>scene.children.find(o=>o.isGroup&&o.position.distanceTo(new T.Vector3(p.x,p.y,p.z))<1e-8&&o.children.some(m=>m.name==='wood'))
test('real house finish transaction is visual only, exact mesh material, no terrain/collider/board rebuild; undo/redo/reload',async()=>{
 const g=await house(),w=g.world,scene=new T.Scene(),view=constructionView(g,scene,architectureCutaway())
 let back,backView
 try{
  view.reconcile()
  const floor=g.pieces().find(p=>p.kind==='floor'),slot='wood'
  assert(floor.finishSlots.includes(slot))
  const meshRoot=nativeRoot(scene,floor),mesh=meshRoot.children.find(m=>m.name===slot),geometry=mesh.geometry,fallback=mesh.material
  const other=scene.children.filter(o=>o!==meshRoot),bag=structuredClone(w.data.bag),matter=w.snapshot().matter
  const obstacles=structuredClone(w.obstacles),count=w.physics.terrainCount,worldRevision=w.changed,structural=g.structureRevision(),old=w.snapshot(),originalSync=w.physics.sync
  let calls=0
  w.physics.sync=(...args)=>{calls++;return originalSync(...args)}
  const shown=finish(g,floor,slot,recipe);assert.equal(shown.reason,null);assert.equal(shown.cost,0)
  assert.equal(shown.repainted.length,1);assert.equal(shown.added.length+shown.removed.length,0)
  assert.deepEqual(w.snapshot(),old,'pure preview')
  const stale=g.previewPlan({kind:'finish',key:floor.key,level:0,slot,recipe:alternate})
  g.construct(shown)
  view.reconcile()
  assert.equal(nativeRoot(scene,floor),meshRoot);assert.equal(mesh.geometry,geometry);assert.notEqual(mesh.material,fallback)
  assert.deepEqual(scene.children.filter(o=>o!==meshRoot),other)
  assert(mesh.material.map.isTexture&&mesh.material.normalMap.isTexture)
  const pool=surfacePool({budgetBytes:surfaceBytes(0)}),lease=pool.acquire(recipe,0)
  try{assert.deepEqual(mesh.material.map.image.data,lease.material.map.image.data);assert.deepEqual(mesh.material.normalMap.image.data,lease.material.normalMap.image.data)}finally{lease.release();pool.dispose()}
  const paintMaterial=mesh.material;let gone=0;paintMaterial.addEventListener('dispose',()=>gone++)
  const painted=w.snapshot()
  g.construct(g.previewPlan({kind:'undo'}));view.reconcile()
  assert.equal(mesh.material,fallback);assert.equal(mesh.geometry,geometry);assert.equal(gone,1)
  g.construct(g.previewPlan({kind:'redo'}));view.reconcile()
  assert.notEqual(mesh.material,fallback);assert.equal(mesh.geometry,geometry)
  assert.deepEqual(w.data.plan,painted.plan);assert.deepEqual(w.data.bag,bag);assert.deepEqual(w.snapshot().matter,matter)
  assert.deepEqual(w.obstacles,obstacles);assert.equal(w.physics.terrainCount,count);assert.equal(w.changed,worldRevision);assert.equal(g.structureRevision(),structural);assert.equal(calls,0)
  w.physics.sync=originalSync
  const stable=w.snapshot();assert.throws(()=>g.construct(stale),/desatualizada/);assert.deepEqual(w.snapshot(),stable)
  // A failed durable save restores the previous immutable optical document.
  const prior=w.snapshot()
  assert.throws(()=>w.atomic(()=>g.construct(finish(g,floor,slot,alternate)),()=>{throw Error('quota')}),/quota/)
  assert.deepEqual(w.snapshot(),prior);assert.deepEqual(g.pieces().find(p=>p.key===floor.key).finishRecipes[slot],recipe)
  view.reconcile()
  back=await farm(painted);await back.settle()
  assert.deepEqual(back.world.data.plan,painted.plan);assert.deepEqual(back.world.data.bag,bag)
  assert.deepEqual(back.world.obstacles,obstacles)
  const copied=new T.Scene();backView=constructionView(back,copied,architectureCutaway());backView.reconcile()
  const copiedMesh=nativeRoot(copied,floor).children.find(m=>m.name===slot)
  assert.deepEqual(copiedMesh.material.map.image.data,mesh.material.map.image.data)
 }finally{view.dispose();backView?.dispose();w.dispose();back?.world.dispose()}
})
test('finish binding is atomic on exhausted pool and restores original material without disposing shared or fallback prematurely',()=>{
 const root=new T.Group(),geo=new T.BoxGeometry(),fallback=new T.MeshStandardMaterial(),mesh=new T.Mesh(geo,fallback);mesh.name='wood';root.add(mesh)
 const pool=surfacePool({budgetBytes:surfaceBytes(0)}),binding=bindConstructionFinishes(root,pool)
 try{
  binding.apply({wood:recipe});const old=mesh.material
  assert.equal(pool.stats.materials,1)
  assert.throws(()=>binding.apply({wood:alternate}),/Orçamento/)
  assert.equal(mesh.material,old);assert.equal(pool.stats.materials,1)
  binding.apply({});assert.equal(mesh.material,fallback);assert.equal(pool.stats.materials,0)
  binding.dispose();binding.dispose()
 }finally{binding.dispose();pool.dispose();geo.dispose();fallback.dispose()}
})
test('real thumbnail recipe identity is canonical, bounded and does not regenerate unchanged input',()=>{
 const calls=[],preview=finishPreviews(2,(recipe,{quality})=>{assert.equal(quality,0);calls.push(recipe);return 'img:'+recipe.seed})
 assert.equal(preview(recipe),'img:713');assert.equal(preview({...recipe}),'img:713')
 assert.equal(preview(alternate),'img:714');assert.equal(preview({...recipe,seed:715}),'img:715')
 assert.equal(calls.length,3);assert.equal(preview(recipe),'img:713');assert.equal(calls.length,4)
 assert.deepEqual(calls[0],recipe);assert.deepEqual(calls[3],recipe)
})
