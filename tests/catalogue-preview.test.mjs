import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {catalogueModelPreview,catalogueMaterialPreview} from '../engine/src/catalogue-preview.js'
import {buildArchitecture} from '../engine/src/architecture.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {toolModel,loose} from '../games/veredas/src/item-models.js'
import {blueprint} from '../games/veredas/src/recipes.js'
const svg=uri=>decodeURIComponent(uri.split(',')[1])
function inspect(uri){
 assert(uri?.startsWith('data:image/svg+xml;charset=utf-8,'))
 const markup=svg(uri);assert(markup.includes('viewBox="0 0 96 96"'))
 const matches=[...markup.matchAll(/points="([^"]+)"/g)];assert(matches.length>0)
 for(const m of matches){const values=m[1].split(' ').map(Number);assert.equal(values.length,6);assert(values.every(x=>x>=7.99&&x<=88.01))}
 assert(!/NaN|Infinity/.test(markup));return matches.length
}
test('the actual Veredas tool and loose resource meshes produce distinct, deterministic bounded thumbnails',()=>{
 const receipts=[]
 for(const id of ['axe','hoe','pick','twig','stone','seed']){
  const root=['axe','hoe','pick'].includes(id)?toolModel(id):loose({kind:id})
  const before=root.children.map(o=>({matrix:o.matrix.clone(),position:o.position.clone(),rotation:o.rotation.toArray(),scale:o.scale.clone(),geometry:o.geometry,material:o.material}))
  const image=catalogueModelPreview(root)
  assert.equal(catalogueModelPreview(root),image)
  for(let i=0;i<before.length;i++){const o=root.children[i],b=before[i];assert.deepEqual(o.position,b.position);assert.deepEqual(o.rotation.toArray(),b.rotation);assert.deepEqual(o.scale,b.scale);assert.equal(o.geometry,b.geometry);assert.equal(o.material,b.material)}
  receipts.push({id,faces:inspect(image),image})
 }
 assert.equal(new Set(receipts.map(r=>r.image)).size,6)
 console.log(receipts.map(({id,faces})=>({id,faces})))
})
test('actual architectural recipe and instanced catalogue mesh share the bounded projection path',()=>{
 for(const kind of ['shed','fence']){
  const model=buildArchitecture(blueprint(kind));try{assert(inspect(catalogueModelPreview(model.root))>0)}finally{model.dispose()}
 }
 const g=new T.BoxGeometry(),m=new T.MeshBasicMaterial({color:0x9c782e}),root=new T.Group(),instances=new T.InstancedMesh(g,m,2)
 instances.setMatrixAt(0,new T.Matrix4().makeTranslation(-1,0,0));instances.setMatrixAt(1,new T.Matrix4().makeTranslation(1,0,0));root.add(instances)
 try{assert(inspect(catalogueModelPreview(root))>0);assert.equal(catalogueModelPreview(root,{maxTriangles:12}),null);assert.equal(catalogueModelPreview(new T.Group()),null)}finally{instances.dispose();g.dispose();m.dispose()}
})
test('material swatch sends exact albedo bytes to Canvas2D and no native renderer',()=>{
 const recipe=materialCatalogue['dry-loam'].recipe,pool=surfacePool({budgetBytes:surfaceBytes(0)})
 const lease=pool.acquire(recipe,0),expected=new Uint8ClampedArray(lease.material.map.image.data)
 const previousDocument=globalThis.document,previousImageData=globalThis.ImageData
 let received
 globalThis.ImageData=class{constructor(data,width,height){Object.assign(this,{data,width,height})}}
 globalThis.document={createElement(tag){assert.equal(tag,'canvas');return {
  getContext(kind){assert.equal(kind,'2d');return {putImageData(image,x,y){assert.equal(x,0);assert.equal(y,0);received=image}}},
  toDataURL(type){assert.equal(type,'image/png');return 'data:image/png;test'}
 }}}
 try{
  assert.equal(catalogueMaterialPreview(recipe),'data:image/png;test')
  assert.equal(received.width,128);assert.equal(received.height,128);assert.deepEqual(received.data,expected)
 }finally{lease.release();pool.dispose();if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;if(previousImageData===undefined)delete globalThis.ImageData;else globalThis.ImageData=previousImageData}
})

