import test from 'node:test'
import assert from 'node:assert/strict'
import {noise} from '@travessia/engine'
import {genesisRecipe,genesisSteps,generateGenesis,regionalGenesis,succession} from '@travessia/engine/world-genesis'

const seed=4172,base=noise(seed)
const settings={seed,step:1.5,cells:24,x0:-36,z0:-36,
 heightAt:(x,z)=>5*base(x/12,z/12),waterAt:x=>Math.abs(x)<1?1:0}
const mean=a=>a.reduce((s,v)=>s+v)/a.length
const recipe=genesisRecipe()
test('cropped D8 and seed dispersal agree on every edge, corner and field with a wider independent solve',()=>{
 const full=generateGenesis({...settings,cells:48})
 for(const dx of [0,24])for(const dz of [0,24]){
  const tile=generateGenesis({...settings,x0:-36+1.5*dx,z0:-36+1.5*dz})
  for(const [name,values] of Object.entries(tile.grid))for(let j=0;j<25;j++){
   const k=(j+dz)*49+dx
   assert.deepEqual(values.slice(j*25,j*25+25),full.grid[name].slice(k,k+25),name)
  }
 }
})
test('history is causal, frames are independent, age is bounded and dry or barren worlds do not grow trees',()=>{
 const frames=[...genesisSteps(settings)],first=frames[0],last=frames.at(-1)
 assert.equal(first.stage,'relief');assert.equal(last.stage,'present')
 assert.equal(first.year,0);assert.equal(last.year,240)
 assert(frames.every((f,i)=>!i||f.year>=frames[i-1].year))
 for(const key of ['flow','wear','sediment','moisture','soil','pioneer','canopy','moss','litter']){
  assert.equal(mean(first.grid[key]),0,key)
  assert(mean(last.grid[key])>0,key)
 }
 assert.deepEqual(last.grid,generateGenesis(settings).grid)
 assert.notDeepEqual(first.grid.height,last.grid.height)
 const empty=generateGenesis({...settings,recipe:{...recipe,age:0}})
 assert.deepEqual(empty.grid,first.grid)
 const dry=generateGenesis({...settings,waterAt:()=>0,recipe:{...recipe,rain:0}})
 const barren=generateGenesis({...settings,recipe:{...recipe,fertility:0}})
 assert.equal(mean(dry.grid.canopy),0)
 assert.equal(mean(barren.grid.canopy),0)
 assert.equal(mean(generateGenesis({...settings,recipe:{...recipe,erosion:0}}).grid.wear),0)
 assert([...genesisSteps({...settings,recipe:{...recipe,age:100000}})].length<=17)
 const dead=succession({},.8,.9,.9,.1,0,1,1,0,0,80)
 assert(dead.canopy<.1&&dead.pioneer<.1&&dead.litter>.5)
})
test('seed, intent, pins and validation precede allocation; cached and cold generation agree',()=>{
 const at=(forest,meadow)=>generateGenesis({...settings,
   habitatAt:()=>({rock:.3,marsh:0,forest,meadow})}).sampleAt(-12,-12)
 assert(at(1,0).canopy>at(0,1).canopy)
 const fixed=generateGenesis({...settings,protectedAt:(x,z)=>Math.hypot(x+12,z+12)<.5})
 assert.equal(fixed.sampleAt(-12,-12).delta,0)
 assert.equal(fixed.sampleAt(-12.4,-12).canopy,0)
 assert.notDeepEqual(generateGenesis(settings).grid,generateGenesis({...settings,seed:12}).grid)
 const region=regionalGenesis(settings,{capacity:2}),p=region.sampleAt(-34,42)
 region.sampleAt(87,-142);region.sampleAt(-82,-37)
 assert.equal(region.resident,2);assert.deepEqual(p,region.sampleAt(-34,42))
 for(const mutation of [{version:2},{rain:NaN},{age:1.1},{age:-1},{rain:3},{extra:true}])
   assert.throws(()=>genesisRecipe({...recipe,...mutation}))
 assert.throws(()=>generateGenesis({...settings,cells:1e7}))
})

test('200 millennia couple shelter, erosion, succession and transport without opening seams',()=>{
 const territory={...settings,recipe:{...recipe,age:200000}}
 const full=generateGenesis({...territory,cells:48}),piece=generateGenesis({...territory,x0:0,z0:0})
 for(const [key,values] of Object.entries(piece.grid))for(let j=0;j<25;j++){
   const first=(j+24)*49+24
   assert.deepEqual(values.slice(j*25,j*25+25),full.grid[key].slice(first,first+25),key)
 }
 const g=full.grid
 for(const k of ['rainWear','riverWear','windWear','windLoad','weathering','shelter','dust'])assert(mean(g[k])>0,k)
 for(let k=0;k<g.wear.length;k++){
   assert(Math.abs(g.wear[k]-g.windWear[k]-g.rainWear[k]-g.riverWear[k])<1e-5)
   assert(Math.abs(g.delta[k]-g.sediment[k]+g.wear[k])<1e-5)
 }
 const bare=generateGenesis({...territory,cells:48,woodland:0})
 assert.notDeepEqual(bare.grid.height,g.height)
 assert.notDeepEqual(bare.grid.windLoad,g.windLoad)
 const rotated=generateGenesis({...territory,cells:48,windSeed:123})
 assert.notDeepEqual(rotated.grid.dust,g.dust)
 assert.notDeepEqual(rotated.grid.height,g.height)
})
