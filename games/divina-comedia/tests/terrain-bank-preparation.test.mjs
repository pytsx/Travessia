import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {cacheRiverBankColumns,finishSteps} from '@travessia/engine'
import {dispose} from '@travessia/engine/graphics'
import {waterBedLight} from '@travessia/engine/water-bed-light'
import {campaignWaterBedOptics} from '../src/water-presentation.js'
import {soilSteps} from '../src/paisagem.js'
import {relief} from '../src/relevo.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'

test('native river column cache is exact and bounded, custom callbacks keep invocation semantics',()=>{
 let calls=0
 const custom=(x,z)=>++calls+x+z,ordinary=cacheRiverBankColumns(custom,2)
 assert.equal(ordinary,custom)
 assert.equal(ordinary(2,3),6);assert.equal(ordinary(2,3),7);assert.equal(calls,2)
 assert.throws(()=>cacheRiverBankColumns(custom,0),TypeError)
 assert.throws(()=>cacheRiverBankColumns(custom,2050),TypeError)
 for(let i=0;i<8;i++){
  const {bank}=relief(i,84517+i),cached=cacheRiverBankColumns(bank,3)
  // Three cached columns, followed by fallback columns and repeated accesses.
  for(let pass=0;pass<2;pass++)for(const x of [-72,-.75,0,-0,24.5,72,-.75])for(const z of [-72,-9,0,15,43,72])
   assert.equal(cached(x,z),bank(x,z))
 }
})
const digest=geometry=>{
 const hash=createHash('sha256')
 for(const [name,a] of Object.entries(geometry.attributes)){hash.update(name);hash.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))}
 const a=geometry.index;hash.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))
 hash.update(JSON.stringify({box:geometry.boundingBox?.min.toArray(),max:geometry.boundingBox?.max.toArray(),sphere:geometry.boundingSphere?.center.toArray(),radius:geometry.boundingSphere?.radius,groups:geometry.groups,range:geometry.drawRange}))
 return hash.digest('hex')
}
function renderSoil(g){
 const scene=new T.Scene(),tile=new T.Texture(),a={tex:{tiles:Array(7).fill(tile)},mesh(scene,geo,material){const m=new T.Mesh(geo,material);scene.add(m);return m}}
 const sky={starDir:{value:new T.Vector3(0,1,0)},rain:{value:0},overcast:{value:0},night:{value:0}}
 const bed=waterBedLight(campaignWaterBedOptics(g.i),sky)
 let view
 try{
  view=finishSteps(soilSteps(scene,a,g,{intersectsBox:()=>false},0,bed))
  const result=scene.children.filter(o=>o.isMesh).map(m=>({name:m.name,signature:digest(m.geometry),attributes:Object.keys(m.geometry.attributes),materials:[].concat(m.material).map(m=>({type:m.type,program:m.customProgramCacheKey()}))}))
  assert.ok(view&&result.length===3,'actual native terrain and two continuations')
  return result
 }finally{dispose(scene,new Set([tile]));tile.dispose()}
}
test('actual eight authored native campaign soil preparations: generated surface and bed receiver bytes unchanged',()=>{
 for(let i=0;i<8;i++){
  const g=new Game({...fresh('Solo colunas'),origin:'fire',chapter:i,seeds:{0:234890,[i]:234890+i}})
  try{
   const bank=g.field.bank
   // An ordinary forwarding callback deliberately lacks the native column
   // token, so the same real scene entry point takes the old per-vertex path.
   const originalField={...g.field,bank:(x,z)=>bank(x,z)}
   const original=new Proxy(g,{get:(o,k)=>k==='field'?originalField:Reflect.get(o,k,o)})
   assert.deepEqual(renderSoil(g),renderSoil(original),'chapter '+i)
  }finally{g.disposeForestVisit();g.disposeMotion()}
 }
})
