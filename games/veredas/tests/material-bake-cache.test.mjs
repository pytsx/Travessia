import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {surfaceBakeCache} from '@travessia/engine/pbr-surfaces'
import {catalogueMaterialPreview} from '@travessia/engine/catalogue-preview'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {architectureCutaway} from '@travessia/engine/architecture'
import {constructionView} from '../src/construction.js'
import {farm} from '../src/farming.js'
test('actual Veredas preview to Apply/Undo/Redo shares exactly one bake and no GPU material lease across undo',async()=>{
 const game=await farm(),w=game.world,scene=new T.Scene(),cache=surfaceBakeCache({budgetBytes:4*1024*1024}),view=constructionView(game,scene,architectureCutaway(),{bakeCache:cache}),recipe=materialCatalogue['split-oak'].recipe
 const prevDoc=globalThis.document,prevImage=globalThis.ImageData;let previewBytes
 globalThis.ImageData=class{constructor(data,width,height){this.data=data;this.width=width;this.height=height}}
 globalThis.document={createElement(){return {getContext(){return {putImageData(image){previewBytes=image.data.slice()}}},toDataURL(){return 'data:image/png;test'}}}}
 try{
  await game.settle();for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('axe');game.gather('0:0:3','axe');for(let i=0;i<4;i++)game.craft('board')
  game.construct(game.previewPlan({kind:'room',from:{x:.75,z:2.25}}));view.reconcile()
  const floor=game.pieces().find(p=>p.kind==='floor'),root=scene.children.find(o=>o.isGroup&&o.position.distanceTo(new T.Vector3(floor.x,floor.y,floor.z))<1e-8&&o.children.some(m=>m.name==='wood')),mesh=root.children.find(m=>m.name==='wood'),base=mesh.material,geo=mesh.geometry,old=w.snapshot()
  assert.equal(catalogueMaterialPreview(recipe,{bakeCache:cache}),'data:image/png;test');assert.equal(cache.stats.writes,1)
  assert.deepEqual(w.snapshot(),old)
  game.construct(game.previewPlan({kind:'finish',key:floor.key,level:floor.level,slot:'wood',recipe}));view.reconcile()
  const painted=w.snapshot(),material=mesh.material;assert.deepEqual(new Uint8ClampedArray(material.map.image.data),previewBytes);assert.equal(cache.stats.hits,1)
  let disposed=0;material.addEventListener('dispose',()=>disposed++)
  game.construct(game.previewPlan({kind:'undo'}));view.reconcile();assert.equal(mesh.material,base);assert.equal(disposed,1)
  game.construct(game.previewPlan({kind:'redo'}));view.reconcile();assert.notEqual(mesh.material,material);assert.equal(mesh.geometry,geo);assert.deepEqual(new Uint8ClampedArray(mesh.material.map.image.data),previewBytes)
  assert.equal(cache.stats.hits,2);assert.equal(cache.stats.writes,1);assert.deepEqual(w.snapshot(),painted)
 }finally{globalThis.document=prevDoc;globalThis.ImageData=prevImage;view.dispose();cache.dispose();w.dispose()}
 assert.equal(cache.stats.bytes,0)
})
