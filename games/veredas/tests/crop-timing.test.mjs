import test from 'node:test'
import assert from 'node:assert/strict'
import {bedAt,advanceBed,weatherGrid} from '../src/farming.js'
import {landscape} from '../src/land.js'
import {veredasClimatology} from '../src/climatology.js'
import {expectedCropMaturity} from './crop-timing.mjs'

// Official run 52683268704: house at tick2160, irrigated tick2538,
// return tick3366. The exact action occurred before its logged snapshot;
// bracket plausible sow/irrigation boundaries rather than invent a tick.
// Real metadata from the existing generated map at the actual bed location.
test('regional seed4172 journey naturally matures after its logged return, even during the dry weather period',()=>{
 const seed=4172,key='regional-v1',profile=veredasClimatology(seed,key),land=landscape(seed,key)
 const x=3,z=1.5,y=land.heightAt(x,z),material=land.materials[land.materialAt(x,z)]
 assert.equal(material,'dry-loam')
 const receipts=[]
 for(const sow of [2160,2280,2400,2490,2538])for(const irrigate of [2478,2538]){
  if(irrigate<sow)continue
  const bed=bedAt(seed,x,y,z,material,sow,profile);bed.planted=true
  advanceBed(seed,bed,irrigate,profile);bed.moisture=1 // existing single legal irrigation result
  advanceBed(seed,bed,3366,profile)
  const before=structuredClone(bed),forecast=expectedCropMaturity(seed,bed,profile)
  assert.deepEqual(bed,before,'oracle is read only')
  const atOldWallBudget=structuredClone(bed)
  // Logged outward/return rate: 828 fixed ticks in 26.9 wall seconds.
  // 120 wall seconds at approximately half simulation speed is only 60 s of crop time.
  advanceBed(seed,atOldWallBudget,3366+3600,profile)
  assert(atOldWallBudget.growth<1&&atOldWallBudget.growth>bed.growth)
  assert(forecast.tick>=7800&&forecast.tick<=8100)
  const replay=structuredClone(bed);advanceBed(seed,replay,forecast.tick,profile)
  assert.deepEqual(replay,forecast.bed);assert.equal(replay.growth,1)
  receipts.push({sow,irrigate,returnGrowth:bed.growth,oldWallGrowth:atOldWallBudget.growth,maturityTick:forecast.tick})
 }
 const weather=weatherGrid(seed,x,z,4,profile)
 const local=weather.update(100*60).sampleAt(x,z)
 assert(local.rain<.01&&local.temperature>.9,'actual regional dry/hot period')
 console.log('actual regional crop timeline',JSON.stringify({receipts,localAt100s:local}))
})
