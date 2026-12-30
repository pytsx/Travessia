import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {mapProjection} from '@travessia/engine'
import {climateMapLayers,availableClimateMapLayers,captureClimateMap,climateMapColor,climateMapLegend,paintClimateMap} from '../src/carta-clima.js'
const near=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,JSON.stringify({a,b}))
const fixture=(chapter=0,free=false)=>new Game({...fresh('Carta clima',free),chapter,origin:'fire',seeds:{0:1295,[chapter]:chapter+1295}})
test('normal regional map samples the exact existing climate at the same fixed time, without changing gameplay, clock or save',()=>{
 const g=fixture()
 try{
  // Deterministic existing authoritative front, not a manufactured map.
  g.time=190;g.climate.update(190,g.p.x,g.p.z,190)
  const clock=g.climate.checkpoint(),revision=g.climate.field.revision,p=structuredClone({x:g.p.x,z:g.p.z}),data=JSON.stringify(g.data)
  const captured=captureClimateMap(g)
  assert(captured&&captured.fieldTime===190)
  assert.equal(captured.fieldSpacing,g.climate.field.cell)
  assert(captured.size<=56&&captured.size>=16)
  assert.equal(captured.values.rain.length,captured.size**2)
  const j=3,i=6,k=j*captured.size+i,x=-56+(i+.5)*captured.spacing,z=-56+(j+.5)*captured.spacing,actual=g.climate.sampleAt(x,z)
  for(const id of Object.keys(captured.values))near(captured.values[id][k],actual[id])
  const local=g.climate.sampleAt(g.p.x,g.p.z)
  for(const [id,value] of Object.entries(captured.local))near(value,local[id])
  const rain=captured.values.rain;assert(Math.max(...rain)-Math.min(...rain)>.3)
  const wind=captured.values.windX;assert(Math.max(...wind)-Math.min(...wind)>.01)
  assert.deepEqual(g.climate.checkpoint(),clock);assert.equal(g.climate.field.revision,revision);assert.equal(g.time,190)
  assert.deepEqual({x:g.p.x,z:g.p.z},p);assert.equal(JSON.stringify(g.data),data)
  assert.equal(availableClimateMapLayers(g).length,9)
  assert.deepEqual(captureClimateMap(g),captured)
  const legend=climateMapLegend('wind',captured)
  assert.match(legend.description,/não km\/h/);assert.match(legend.local,/×.*para /)
  assert.equal(climateMapLegend('pressure',captured).high,'100')
  assert.match(climateMapLegend('temperature',captured).description,/não graus Celsius/)
 }finally{g.disposeMotion();g.disposeForestVisit()}
})
test('the previous Atlas seed/time is now almost dry; the map does not manufacture a mixed-weather front',()=>{
 const g=new Game({...fresh('Carta clima'),origin:'fire',seeds:{0:41,1:42}})
 try{
  g.time=52;g.climate.update(52,g.p.x,g.p.z,52)
  const captured=captureClimateMap(g),rain=captured.values.rain
  assert.equal(captured.fieldTime,52);assert(Math.max(...rain)<.01)
  assert(Math.max(...rain)-Math.min(...rain)<.01)
  near(captured.local.rain,g.climate.sampleAt(g.p.x,g.p.z).rain)
  assert.deepEqual(captureClimateMap(g),captured)
 }finally{g.disposeMotion();g.disposeForestVisit()}
})
test('material moisture maps only resident native cells at correct world origin in a nonzero region; absence is not .12',()=>{
 const g=fixture(1)
 try{
  g.time=.25;g.climate.update(.25,g.p.x,g.p.z,.25);g.materialState.step()
  const soil=g.materialState.moisture,checkpoint=soil.checkpoint(),tick=soil.tick
  const observed=captureClimateMap(g);assert.equal(observed.originZ,-260)
  assert(availableClimateMapLayers(g).some(l=>l.id==='moisture'))
  assert(observed.soil.length<=169&&observed.soil.length>0)
  for(const r of observed.soil){
   const actual=soil.sampleAt(r.x+r.size*.5+observed.originX,r.z+r.size*.5+observed.originZ)
   if(actual)near(r.value,actual.moisture);else assert(Number.isNaN(r.value))
   assert.equal(r.size,10)
  }
  assert(observed.soil.some(r=>Number.isFinite(r.value)))
  assert.deepEqual(soil.checkpoint(),checkpoint);assert.equal(soil.tick,tick)
  const noData={...g,materialState:{moisture:{stats:{resident:1},sampleAt:()=>undefined}}}
  const missing=captureClimateMap(noData)
  assert(missing.soil.length>0&&missing.soil.every(r=>Number.isNaN(r.value)))
  assert.equal(climateMapLegend('moisture',missing).local,'sem dado')
 }finally{g.disposeMotion();g.disposeForestVisit()}
})
test('free/global or unsupported/active bridge maps expose no fake spatial weather layer',()=>{
 const free=fixture(0,true),campaign=fixture()
 try{
  for(const g of [free,{...campaign,connection:{active:true}},{...campaign,voxelMode:true},
    {...campaign,climate:{...campaign.climate,fieldChapter:2}},{...campaign,field:{bounds:{x:48,z:48}}}]){
    assert.deepEqual(availableClimateMapLayers(g),[]);assert.equal(captureClimateMap(g),null)
  }
  assert.equal(climateMapLayers.length,10)
  assert.deepEqual(climateMapColor('rain',NaN),[0,0,0,0]);assert.deepEqual(climateMapColor('unknown',1),[0,0,0,0])
  assert.notDeepEqual(climateMapColor('rain',0),climateMapColor('rain',1))
  assert.equal(climateMapColor('wind',2.54)[3],255);assert.equal(climateMapColor('wind',3)[3],0)
 }finally{free.disposeMotion();campaign.disposeMotion();campaign.disposeForestVisit()}
})
function canvasMock(){
 const calls=[],c={canvas:{width:560,height:560},save(){},restore(){},beginPath(){},stroke(){},
  moveTo:(...a)=>calls.push(['move',...a]),lineTo:(...a)=>calls.push(['line',...a]),drawImage:(...a)=>calls.push(['image',...a.slice(1)]),
  fillRect:(...a)=>calls.push(['rect',...a]),rect(){},clip(){}}
 const doc={createElement(){return {getContext(){return {createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},putImageData(){}}}}}}
 return {c,calls,doc}
}
test('weather overlay draws one raster and wind arrows honor east/south world axes; missing soil is explicitly hatched',()=>{
 const projection=mapProjection({width:560,height:560,scale:5})
 for(const [dx,dz] of [[1,0],[0,-1],[0,1]]){
  const {c,calls,doc}=canvasMock(),snap={size:2,spacing:56,fieldSpacing:10,values:{wind:[1,1,1,1],windX:[dx,dx,dx,dx],windZ:[dz,dz,dz,dz]}}
  paintClimateMap(c,'wind',snap,projection,doc)
  const start=calls.find(x=>x[0]==='move'),end=calls.find(x=>x[0]==='line')
  assert.equal(calls.filter(x=>x[0]==='image').length,1);near(end[1]-start[1],dx*(5+15/2.54)*1.5)
  near(end[2]-start[2],dz*(5+15/2.54)*1.5)
 }
 const {c,calls,doc}=canvasMock()
 paintClimateMap(c,'moisture',{soil:[{x:-50,z:-50,size:10,value:.5},{x:-40,z:-40,size:10,value:NaN}]},projection,doc)
 assert.deepEqual(calls.filter(a=>a[0]==='rect'),[['rect',30,30,50,50],['rect',80,80,50,50]])
 assert(calls.some(a=>a[0]==='line'),'unresident cell hatched, not filled with fabricated reading')
})
