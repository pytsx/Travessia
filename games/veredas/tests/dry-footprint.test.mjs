import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,bedAt} from '../src/farming.js'
import {generate} from '../src/world.js'
import {landscape,riverHalfWidth,riverSurfaceAt,water} from '../src/land.js'
import {nativeDryFootprint,riverFootprintMayOverlap,riverHighWater,savedDryElevation} from '../src/dry-footprint.js'
async function walk(game,x,z){
 const w=game.world
 for(let i=0;i<1800;i++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.07)return
  if(i%18===0)await game.settle()
  const u=Math.min(.052,d)/d
  if(!w.step(dx*u,dz*u))await game.settle()
 }
 assert.fail('Actual KCC route blocked')
}
const floor={kind:'floor',from:{x:-14.4,z:-15.8},to:{x:-14.4,z:-15.8},level:0,turn:0}
for(const climatologyKey of [null,'regional-v1'])test('actual dry lowland crop, supported floor, fence and reopen '+(climatologyKey??'v2'),async()=>{
 const game=await farm(generate(4172,{climatologyKey})),w=game.world
 try{
  await game.settle()
  const recipe=w.data.recipe,generator=w.data.generator,materials=w.pages.snapshot().recipeKey
  for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('axe');game.craft('hoe');game.gather('0:0:3','axe');game.craft('board');game.craft('board')
  for(const [x,z] of [[-6,3],[-13.5,3],[-13.5,-5],[-13.5,-14.25]])await walk(game,x,z)
  await game.settle()
  const bed=game.till(-14.25,-14.25)
  assert(bed.y<water);assert.equal(bed.material,'river-sand')
  game.tend(bed,'sow');assert(bed.planted)
  const shown=game.previewPlan(floor);assert.equal(shown.reason,null)
  game.construct(shown)
  game.build('fence',-12.5,-15.8)
  const part=w.data.plan.parts[0],building=w.data.buildings[0]
  assert(part.deck<water&&building.y<water)
  await walk(game,-14.25,-15.75)
  for(let i=0;i<60;i++)assert(w.step(0,0))
  assert(w.player.grounded&&Math.abs(w.player.y-part.deck)<.01,'Native support on newly built low deck')
  const snap=w.snapshot()
  assert.equal(snap.recipe,recipe);assert.equal(snap.generator,generator);assert.equal(snap.matter.recipeKey,materials)
  assert.equal(snap.matter.revision,0);assert.equal(snap.bag.board,2)
  const reopened=await farm(JSON.parse(JSON.stringify(snap)))
  try{
   await reopened.settle()
   assert.deepEqual(reopened.world.snapshot(),snap)
   assert(reopened.world.obstacles.some(c=>c.id.startsWith('plan/')))
   assert(reopened.world.obstacles.some(c=>c.id.startsWith('build:')))
   assert.equal(reopened.world.physics.terrainCount,9)
  }finally{reopened.world.dispose()}
  console.log(JSON.stringify({version:snap.version,bed:bed.y,deck:part.deck,base:part.base,fence:building.y,
    support:w.player.y,material:bed.material,bag:snap.bag,matterRevision:snap.matter.revision,tick:snap.tick}))
 }finally{w.dispose()}
})
test('actual river bank: previously dry center has wet footprint, adjacent genuinely dry placement remains legal; legacy record reopens',async()=>{
 const game=await farm(generate(4172,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle();for(const i of [0,1,2,4,5])game.gather('0:0:'+i);game.craft('hoe')
  await walk(game,4.35,3);await game.settle()
  const point=w.surface(6.25,3),edge=w.surface(6.87,3)
  assert(point.y>=water+.04&&edge.y<water)
  assert.equal(nativeDryFootprint(w,{x:6.25,z:3,halfX:.62,halfZ:.62},.04),false)
  const before=w.snapshot()
  assert.throws(()=>w.atomic(()=>game.till(6.25,3)),/margem seca/)
  assert.deepEqual(w.snapshot(),before)
  const dry=game.till(5.5,3);assert(dry.y>riverHighWater)
  // Historical schema allowed this unplanted bed when only its dry center
  // was tested. Do not retroactively invalidate existing legal saves.
  const legacy=w.snapshot()
  legacy.beds.push(bedAt(legacy.seed,6.25,point.y,3,w.top(6.25,3).material,legacy.tick,w.land.climatology.recipe))
  const fresh=await farm(legacy)
  try{await fresh.settle();assert.deepEqual(fresh.world.data.beds,legacy.beds)}finally{fresh.world.dispose()}
  console.log(JSON.stringify({center:point.y,wetEdge:edge.y,highWater:riverHighWater,validBank:dry.y}))
 }finally{w.dispose()}
})
test('conservative curve envelope includes actual strip across seeds and always admits existing elevation rules',()=>{
 for(const seed of [1,18,4172,8007])for(let z=-90;z<90;z+=4.7){
  const land=landscape(seed),box={x:land.river(z)+riverHalfWidth+.35,z,halfX:.2,halfZ:1.2}
  if(!riverFootprintMayOverlap(land,box))for(let dz=-1.2;dz<=1.2;dz+=.025)
   assert(Math.abs(box.x-land.river(z+dz))>riverHalfWidth+box.halfX)
  for(let t=0;t<9;t+=.31){
   const h=riverSurfaceAt(land,land.river(z),z,{time:t,swell:1.37})
   assert(h<=riverHighWater+1e-9)
  }
  assert(savedDryElevation(land,box,water));assert(savedDryElevation(land,box,water+.001,{deck:true}))
 }
})
test('complete upward triangle footprint rejects wet depression between nominal support samples',()=>{
 const land={river:()=>.5},box={x:.5,z:.5,halfX:.5,halfZ:.5}
 function fake(hole){
  const vertices=[],indices=[]
  for(let j=0;j<=4;j++)for(let i=0;i<=4;i++)vertices.push(i*.25,hole&&i===1&&j===1?2.80:3.21,j*.25)
  for(let j=0;j<4;j++)for(let i=0;i<4;i++){const a=j*5+i,b=a+1,c=a+5,d=c+1;indices.push(a,c,b,b,c,d)}
  return {land,surface:()=>({y:3.21}),active:new Map([['native',{lod:0,mesh:{vertices,indices}}]])}
 }
 assert(nativeDryFootprint(fake(false),box))
 assert(!nativeDryFootprint(fake(true),box))
 const partial=fake(false);partial.active.get('native').mesh.indices.splice(0,6)
 assert(!nativeDryFootprint(partial,box),'Uncovered support fails closed')
})
