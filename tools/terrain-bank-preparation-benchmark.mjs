// A/B actual soilSteps entry point with identical native chapter/seed/quality.
// The ordinary callback forwarding to the same bank has no cached-column
// provenance; it exercises the old per-vertex path without source mutation.
// This measures CPU construction only, not native frame or GPU performance.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {soilSteps} from '../games/divina-comedia/src/paisagem.js'
import {waterBedLight} from '@travessia/engine/water-bed-light'
import {campaignWaterBedOptics} from '../games/divina-comedia/src/water-presentation.js'
import {dispose} from '@travessia/engine/graphics'
import {bridgePreparationProbe} from '../games/divina-comedia/src/bridge-preparation-probe.js'
const count=Number(process.env.TERRAIN_BANK_PAIRS??8)
if(!Number.isInteger(count)||count<1||count>32)throw RangeError('pairs')
const median=a=>quantile(a,.5),quantile=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1]
const hashGeometry=geo=>{const h=createHash('sha256');for(const a of [...Object.values(geo.attributes),geo.index])h.update(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength));return h.digest('hex')}
function run(g,fast){
 const field=g.field,wrapped={...field,bank:(x,z)=>field.bank(x,z)}
 const game=fast?g:new Proxy(g,{get:(o,k)=>k==='field'?wrapped:Reflect.get(o,k,o)})
 const scene=new T.Scene(),tile=new T.Texture(),art={tex:{tiles:Array(7).fill(tile)},mesh(scene,geo,material){const m=new T.Mesh(geo,material);scene.add(m);return m}}
 const sky={starDir:{value:new T.Vector3(0,1,0)},rain:{value:0},overcast:{value:0},night:{value:0}},bed=waterBedLight(campaignWaterBedOptics(g.i),sky)
 const row={events:{}},probe=bridgePreparationProbe({active:()=>row,event:(k,v)=>{row.events[k]=v},link:'cpu-only',chapter:g.i,quality:0})
 const iter=soilSteps(scene,art,game,{intersectsBox:()=>false},0,bed,probe),start=performance.now()
 try{
  while(!probe.step(()=>iter.next()).done){}
  const wall=performance.now()-start,e=row.events
  return {wall,grid:e.ponteMontagemFilhosMs['terrain-grid'],beds:e.ponteMontagemFilhosMs['terrain-bed-depth']??0,
   maxSlice:e.ponteMontagemMaiorFatiaMs,slices:e.ponteMontagemSlices,stages:e.ponteMontagemFilhosMs,
   exact:scene.children.filter(o=>o.isMesh).map(m=>hashGeometry(m.geometry))}
 }finally{dispose(scene,new Set([tile]));tile.dispose()}
}
for(const i of [0,1,2,5]){
 const g=new Game({...fresh('CPU solo'),origin:'fire',chapter:i,seeds:{0:234890,[i]:234890+i}})
 try{
  const baseline=[],cached=[]
  for(let k=0;k<count;k++)for(const fast of k%2?[true,false]:[false,true]){
   const r=run(g,fast);(fast?cached:baseline).push(r)
  }
  for(const r of [...baseline,...cached]){assert.deepEqual(r.exact,baseline[0].exact);assert.equal(r.slices,baseline[0].slices)}
  const results={chapter:i,seed:g.seed,pairs:count,slices:baseline[0].slices,exact:baseline[0].exact}
  for(const field of ['grid','beds','wall','maxSlice']){
   const a=baseline.map(r=>r[field]),b=cached.map(r=>r[field])
   results[field]={oldP50:median(a),newP50:median(b),oldP95:quantile(a,.95),newP95:quantile(b,.95),pairedMedianSaving:median(a.map((x,k)=>x-b[k]))}
  }
  console.log(JSON.stringify(results))
 }finally{g.disposeForestVisit();g.disposeMotion()}
}
