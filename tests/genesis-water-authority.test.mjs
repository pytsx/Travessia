import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid,finishSteps} from '@travessia/engine'
import {genesisRecipe,genesisSteps,generateGenesis,regionalGenesis,genesisCheckpoint,formTerrainSteps} from '@travessia/engine/world-genesis'
const recipe=genesisRecipe(),heightAt=(x,z)=>.1*x+.04*z,settings={seed:42,recipe,step:1,cells:8,x0:-4,z0:-4,heightAt}
const make=depth=>Object.assign(terrainGrid(8,32,heightAt),{seed:42,...(depth===undefined?{}:{depth})})
const invalid=[NaN,Infinity,-Infinity,undefined,null,'1']
test('water source admission rejects all malformed local samples before exposing any history frame',()=>{
 for(const value of invalid){
  let calls=0,frames=0
  const steps=genesisSteps({...settings,sliced:true,waterAt:(x,z)=>{calls++;return x===0&&z===0?value:0}})
  assert.throws(()=>{for(const f of steps)if(f?.grid)frames++},/Campo hídrico da gênese inválido/)
  assert(calls>1);assert.equal(frames,0)
  const field=make(),before=field.heights.slice()
  assert.throws(()=>finishSteps(formTerrainSteps(field,{recipe,waterAt:(x,z)=>x===0&&z===0?value:0})),/Campo hídrico/)
  assert.deepEqual(field.heights,before);assert.equal(field.genesis,undefined)
 }
})
test('missing depth is dry but malformed live depth cannot silently form a different world',()=>{
 for(const value of invalid){
  const field=make(()=>value),before=field.heights.slice()
  assert.throws(()=>finishSteps(formTerrainSteps(field,{recipe})),/Profundidade da gênese inválida/)
  assert.deepEqual(field.heights,before);assert.equal(field.genesis,undefined)
 }
 const a=make(),b=make(()=>0),c=make(()=>-.3),d=make(()=>.23)
 for(const field of [a,b,c,d])finishSteps(formTerrainSteps(field,{recipe}))
 assert.deepEqual(a.heights,b.heights);assert.deepEqual(a.heights,c.heights);assert.deepEqual(a.genesis.grid,b.genesis.grid);assert.deepEqual(a.genesis.grid,c.genesis.grid)
 assert.notDeepEqual(a.genesis.grid.water,d.genesis.grid.water)
 const checkpoint=genesisCheckpoint(d.genesis,'native-water:42')
 const restored=make(()=>{throw Error('checkpoint should not resample')})
 finishSteps(formTerrainSteps(restored,{recipe,checkpoint,identity:'native-water:42'}))
 assert.equal(restored.genesis.restored,true);assert.deepEqual(restored.heights,d.heights);assert.deepEqual(restored.genesis.grid,d.genesis.grid)
})
test('finite normalized source and old saturation remain exact; failed regional sample never enters cache',()=>{
 const dry=generateGenesis({...settings,waterAt:()=>0}),wet=generateGenesis({...settings,waterAt:()=>1})
 assert.deepEqual(generateGenesis({...settings,waterAt:()=>-2}).grid,dry.grid)
 assert.deepEqual(generateGenesis({...settings,waterAt:()=>2}).grid,wet.grid)
 let faulty=true
 const region=regionalGenesis({...settings,waterAt:(x,z)=>faulty&&x===0&&z===0?NaN:.25},{capacity:2})
 assert.throws(()=>region.sampleAt(0,0),/Campo hídrico/)
 assert.equal(region.resident,0)
 faulty=false
 const actual=region.sampleAt(0,0)
 assert(Object.values(actual).every(Number.isFinite));assert.equal(region.resident,1)
 const fresh=regionalGenesis({...settings,waterAt:()=>.25},{capacity:2})
 assert.deepEqual(actual,fresh.sampleAt(0,0))
})
