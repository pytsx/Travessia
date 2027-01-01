import test from 'node:test'
import assert from 'node:assert/strict'
import {generateGenesis,genesisRecipe,genesisCheckpoint,formTerrainSteps,regionalGenesis} from '@travessia/engine/world-genesis'
import {terrainGrid} from '../engine/src/terrain.js'
import {relaxMaterialMoisture,regionalMaterialLimits} from '@travessia/engine/regional-material-state'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'

const seed=234890,recipe=genesisRecipe()
const protectedAt=(x,z)=>Math.hypot(x,z)<3.6
const heightAt=(x,z)=>.45*x+.25*z+.2*Math.sin(x*.5)
const options={seed,recipe,cells:32,step:1,x0:-16,z0:-16,heightAt,protectedAt,woodland:1}
const suppressed=['delta','wear','rainWear','riverWear','windWear','sediment','dust','pioneer','canopy','moss','litter']
function raw(frame,x,z,name){
 const {grid,cells,step,x0,z0}=frame,n=cells+1
 const u=Math.max(0,Math.min(cells,(x-x0)/step)),v=Math.max(0,Math.min(cells,(z-z0)/step))
 const i=Math.min(cells-1,Math.floor(u)),j=Math.min(cells-1,Math.floor(v)),a=u-i,b=v-j,k=j*n+i,f=grid[name]
 return (1-b)*((1-a)*f[k]+a*f[k+1])+b*((1-a)*f[k+n]+a*f[k+n+1])
}
function verify(frame,x,z){
 const full=frame.sampleAt(x,z),keys=Object.keys(full)
 assert.deepEqual(frame.sampleAt(x,z,{},keys),full)
 assert.deepEqual(frame.sampleAt(x,z,{},['reserve','delta','height','wear','moss']),Object.fromEntries(['reserve','delta','height','wear','moss'].map(k=>[k,full[k]])))
 for(const k of keys){
  const out={sentinel:42}
  assert.equal(frame.sampleAt(x,z,out,[k]),out)
  assert.deepEqual(Object.keys(out),['sentinel',k])
  assert.equal(out[k],full[k],k)
  const expected=protectedAt(x,z)?k==='reserve'?1:k==='height'?raw(frame,x,z,'height')-raw(frame,x,z,'delta'):suppressed.includes(k)?0:raw(frame,x,z,k):raw(frame,x,z,k)
  assert.equal(full[k],expected,k)
 }
 return full
}
test('exact reserve projection is independent of requested channels and preserves the raw history',()=>{
 const frame=generateGenesis(options),grid=structuredClone(frame.grid)
 let inside=0,outside=0
 for(let x=-4;x<=4;x+=.1)for(let z=-4;z<=4;z+=.1){
  verify(frame,x,z)
  if(protectedAt(x,z))inside++;else outside++
 }
 assert(inside>4000&&outside>2000)
 assert.deepEqual(frame.grid,grid)
 const p={x:-2.9,z:-2.1}
 assert(Math.abs(raw(frame,p.x,p.z,'delta'))>.1)
 assert(raw(frame,p.x,p.z,'moss')>.8)
 assert.equal(frame.sampleAt(p.x,p.z,{},['delta']).delta,0)
 assert.equal(frame.sampleAt(p.x,p.z,{},['moss']).moss,0)
})
test('cold persisted history and regional tiles use the same projection without changing bed or occupancy',()=>{
 const bed=()=>terrainGrid(16,32,heightAt),original=bed(),first=bed()
 const inputs={seed,recipe,protectedAt,identity:'test/protected/v1',woodland:1}
 for(const _ of formTerrainSteps(first,inputs)){}
 const record=structuredClone(genesisCheckpoint(first.genesis,inputs.identity)),reopened=bed()
 for(const _ of formTerrainSteps(reopened,{...inputs,checkpoint:record})){}
 assert.equal(reopened.genesis.restored,true)
 assert.deepEqual(first.genesis.grid,reopened.genesis.grid)
 assert.deepEqual(first.heights,reopened.heights)
 for(let j=0;j<=32;j++)for(let i=0;i<=32;i++)if(protectedAt(i-16,j-16))assert.equal(first.heights[j*33+i],original.heights[j*33+i])
 for(let z=-4;z<=4;z+=.5)for(let x=-4;x<=4;x+=.5)assert.deepEqual(verify(first.genesis,x,z),verify(reopened.genesis,x,z))
 const region=regionalGenesis(options,{capacity:2})
 for(const [x,z] of [[-2.9,-2.1],[2.9,2.1],[-2,1],[4,4],[-16,0],[16,0]]){
  const full=region.sampleAt(x,z),keys=Object.keys(full)
  assert.deepEqual(region.sampleAt(x,z,{},keys),full)
  for(const key of keys)assert.equal(region.sampleAt(x,z,{},[key])[key],full[key])
 }
 const point=region.sampleAt(-2.9,-2.1);region.sampleAt(50,50);region.sampleAt(-50,-50)
 assert.deepEqual(region.sampleAt(-2.9,-2.1),point)
})
test('actual Divina material admission uses unchanged formation moisture for protected positions and reloads state',()=>{
 const game=new Game({...fresh('Gênese'),origin:'fire',genesis:1,seeds:{0:seed,1:seed+1}});let copy
 try{
  const {materialState:state,materialRegion:region}=game
  assert(region.formation);assert.equal(state.moisture.tick,0)
  game.climate.update(.25,game.p.x,game.p.z,.25)
  const {wet}=state.step();assert.equal(wet.status,'updated')
  let protectedCells=0
  for(const [ix,iz,moisture] of state.moisture.checkpoint().cells){
   const x=(ix+.5)*regionalMaterialLimits.cellM,z=(iz+.5)*regionalMaterialLimits.cellM
   const lx=x-region.originX,lz=z-region.originZ
   if(x<region.bounds.minX||x>region.bounds.maxX||z<region.bounds.minZ||z>region.bounds.maxZ)continue
   const full=region.formation.sampleAt(lx,lz),subset=region.formation.sampleAt(lx,lz,{},['moisture'])
   assert.equal(full.moisture,subset.moisture)
   assert.equal(moisture,relaxMaterialMoisture(full.moisture,state.weather(x,z),.25))
   if(full.reserve===1)protectedCells++
  }
  assert(protectedCells>0)
  game.time=.25;game.save()
  copy=new Game(structuredClone(game.data))
  assert.deepEqual(copy.materialState.checkpoint(),state.checkpoint())
 }finally{copy?.disposeForestVisit();copy?.disposeMotion();game.disposeForestVisit();game.disposeMotion()}
})
