import test from 'node:test'
import assert from 'node:assert/strict'
import {noise} from '@travessia/engine'
import {createRegionalClimatology} from '../engine/src/regional-climatology.js'
import {generateGenesis,genesisRecipe,regionalGenesis} from '@travessia/engine/world-genesis'

const seed=4172, terrain=noise(seed)
const settings={seed,step:1.5,cells:24,x0:-18,z0:-18,
  heightAt:(x,z)=>.12*x+3*terrain(x/12,z/12),
  recipe:{...genesisRecipe(),age:100000},waterAt:()=>0}
const climate=precipitation=>createRegionalClimatology({version:1,seed,scaleM:64,
  humidity:[.5,.15],precipitation:[precipitation,.02],temperature:[.55,.07],exposure:[.65,.08]})
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length
const near=(a,b,tolerance=1e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`)

// These are the engine's normalized historical indices, not live weather,
// SI sediment mass or a conserved gameplay liquid. The native climate field
// and the terrain history are the authorities on both arms.
test('actual regional precipitation changes historical rainfall, runoff and wind wear with a common terrain seed',()=>{
  const dry=climate(.12),wet=climate(.82)
  for(const [x,z] of [[-18,-18],[0,0],[18,18]]){
    const a=dry.sampleAt(x,z),b=wet.sampleAt(x,z)
    for(const key of ['humidity','temperature','exposure'])assert.equal(a[key],b[key])
    near(b.precipitation-a.precipitation,.7,1e-8)
  }
  const A=generateGenesis({...settings,climate:dry}),B=generateGenesis({...settings,climate:wet})
  assert.deepEqual(A.grid.rock,B.grid.rock)
  assert.ok(mean(B.grid.rainWear)>mean(A.grid.rainWear)*4)
  assert.ok(mean(B.grid.riverWear)>mean(A.grid.riverWear)*3)
  assert.ok(mean(B.grid.windWear)<mean(A.grid.windWear))
  assert.notDeepEqual(A.grid.height,B.grid.height)
  assert.notDeepEqual(A.grid.sediment,B.grid.sediment)
  for(const g of [A.grid,B.grid])for(let i=0;i<g.wear.length;i++){
    near(g.wear[i],g.rainWear[i]+g.riverWear[i]+g.windWear[i])
    near(g.delta[i],g.sediment[i]-g.wear[i])
  }
  // An adjacent crop of the same world must not introduce a climatic seam.
  const full=generateGenesis({...settings,climate:wet,cells:48})
  for(const key of ['height','rain','rainWear','riverWear','windWear','sediment','canopy'])
    for(let j=0;j<25;j++)assert.deepEqual(B.grid[key].slice(j*25,j*25+25),full.grid[key].slice(j*49,j*49+25))
  console.log('genesis regional climate and wear',JSON.stringify({dry:mean(A.grid.rainWear),wet:mean(B.grid.rainWear),dryWind:mean(A.grid.windWear),wetWind:mean(B.grid.windWear)}))
})

test('historical river-source and vegetation cover influence the same erosion fields, retaining protected ground',()=>{
  const dry=climate(.12),wet=climate(.82),waterAt=x=>Math.abs(x)<2?.9:0
  const A=generateGenesis({...settings,climate:dry}),C=generateGenesis({...settings,climate:dry,waterAt})
  assert.deepEqual(A.grid.rain,C.grid.rain)
  assert.deepEqual(A.grid.rock,C.grid.rock)
  assert.ok(mean(C.grid.riverWear)>mean(A.grid.riverWear)*2)
  assert.notDeepEqual(C.grid.height,A.grid.height)
  const bare=generateGenesis({...settings,climate:wet,woodland:0})
  const forest=generateGenesis({...settings,climate:wet,woodland:1})
  assert.ok(mean(forest.grid.canopy)>0)
  assert.equal(mean(bare.grid.canopy),0)
  assert.ok(mean(forest.grid.wear)<mean(bare.grid.wear))
  assert.ok(mean(forest.grid.flow)<mean(bare.grid.flow))
  const protectedAt=(x,z)=>Math.hypot(x,z)<.5
  const history=regionalGenesis({...settings,climate:wet,protectedAt},{capacity:2})
  const anchor=history.sampleAt(0,0)
  assert.equal(anchor.delta,0)
  assert.equal(anchor.wear,0)
  assert.equal(anchor.sediment,0)
  const before=history.sampleAt(-4.5,12)
  history.sampleAt(96,72);history.sampleAt(-96,-72)
  assert.deepEqual(history.sampleAt(-4.5,12),before)
  assert.deepEqual(history.sampleAt(0,0),anchor)
  console.log('genesis river and vegetation wear',JSON.stringify({dryRiver:mean(A.grid.riverWear),source:mean(C.grid.riverWear),bare:mean(bare.grid.wear),forest:mean(forest.grid.wear)}))
})
