import test from 'node:test'
import assert from 'node:assert/strict'
import {landscape,size} from '../src/land.js'
import {generate,openWorld} from '../src/world.js'
import {farm,weatherGrid,bedAt,advanceBed} from '../src/farming.js'
import {veredasClimatology,treeHabitatDensity} from '../src/climatology.js'
const seed=4172,dry='dry-v1',wet='wet-v1',regional='regional-v1'
const norm=k=>veredasClimatology(seed,k)
const near=(a,b,t=1e-6)=>assert(Math.abs(a-b)<=t,`${a} != ${b}`)
const position=q=>[q.kind,q.x,q.z,q.y,q.variant,q.yaw,q.amount]

test('pre-gen habitat filters only the same procedural tree candidates and retains starter, authored geometry and resource identity',()=>{
 const base=landscape(seed),a=landscape(seed,dry),b=landscape(seed,wet),r=landscape(seed,regional)
 assert.deepEqual(a.entities(0,0),base.entities(0,0));assert.deepEqual(b.entities(0,0),base.entities(0,0));assert.deepEqual(r.entities(0,0),base.entities(0,0))
 let total=[0,0,0,0],non=0
 for(let rx=-3;rx<=3;rx++)for(let rz=-3;rz<=3;rz++){
  const [o,x,y,z]=[base,a,b,r].map(l=>l.entities(rx,rz)),nonTrees=o.filter(q=>q.kind!=='tree').map(position)
  non+=nonTrees.length
  for(const [i,rows] of [o,x,y,z].entries()){
   total[i]+=rows.filter(q=>q.kind==='tree').length
   assert.deepEqual(rows.filter(q=>q.kind!=='tree').map(position),nonTrees)
   assert(rows.every((q,j)=>q.id===`${rx}:${rz}:${j}`&&o.some(p=>JSON.stringify(position(p))===JSON.stringify(position(q)))))
  }
  const X=rx*size+2,Z=rz*size+1
  for(const l of [a,b,r]){assert.equal(l.heightAt(X,Z),base.heightAt(X,Z));assert.equal(l.materialAt(X,Z),base.materialAt(X,Z))}
  assert(x.filter(q=>q.kind==='tree').every(q=>y.some(p=>JSON.stringify(position(q))===JSON.stringify(position(p)))))
 }
 console.log('Veredas same candidates and physical terrain',{trees:total,otherResources:non})
 assert(total[1]>0&&total[1]<total[2]*.60&&total[2]<total[0]&&total[3]>0)
 assert.equal(base.generatorKey,'veredas-river-v1');assert.notEqual(a.generatorKey,b.generatorKey)
})

test('same Veredas clock, seed, coordinates and crop: long-term norms modify actual rainfall frequency, intensity and real material moisture',()=>{
 const a=weatherGrid(seed,3,3,16,norm(dry)),b=weatherGrid(seed,3,3,16,norm(wet)),legacy=weatherGrid(seed,3,3,16)
 const sums=[0,0,0],counts=[0,0,0],strong=[0,0,0],n=450
 for(let j=0;j<n;j++){
  const tick=j*120
  for(const [i,w] of [a,legacy,b].entries()){
   const s=w.update(tick).sampleAt(3,3);sums[i]+=s.rain;counts[i]+=s.rain>.1;strong[i]+=s.rain>.5
  }
  near(a.state.pressure,b.state.pressure);near(a.state.hour,b.state.hour);near(a.state.swell,b.state.swell)
 }
 console.log('Veredas rain samples',{frequency:counts.map(v=>v/n),strong:strong.map(v=>v/n),mean:sums.map(v=>v/n)})
 assert(counts[0]<counts[1]&&counts[1]<counts[2]&&sums[0]<sums[1]&&sums[1]<sums[2])
 const d=bedAt(seed,3,0,3,'dry-loam',240*60,norm(dry)),w=bedAt(seed,3,0,3,'dry-loam',240*60,norm(wet))
 console.log('real soil moisture',{dry:d.moisture,wet:w.moisture})
 assert(w.moisture>d.moisture+.4)
 for(const [bed,key] of [[d,dry],[w,wet]]){
  bed.planted=true;const restored=JSON.parse(JSON.stringify(bed));advanceBed(seed,bed,300*60,norm(key));for(let s=241;s<=300;s++)advanceBed(seed,restored,s*60,norm(key));assert.deepEqual(restored,bed)
 }
})

test('one regional world varies across coordinates; aligned live and historical crop windows share identical authoritative samples',()=>{
 const land=landscape(seed,regional),recipe=land.climatology.recipe,regions=[]
 for(let x=-1200;x<=1200;x+=180)for(let z=-1200;z<=1200;z+=180){const p=land.climatology.sampleAt(x,z);regions.push({x,z,density:treeHabitatDensity(p),p})}
 regions.sort((a,b)=>a.density-b.density);const receipts=[]
 for(const r of [regions[0],regions.at(-1)]){
  const actual=weatherGrid(seed,r.x,r.z,16,recipe),baseline=weatherGrid(seed,r.x,r.z,16),crop=weatherGrid(seed,r.x+9,r.z,4,recipe)
  let a=0,b=0
  for(let tick=0;tick<54000;tick+=300){const p=actual.update(tick).sampleAt(r.x,r.z),q=baseline.update(tick).sampleAt(r.x,r.z);a+=p.rain;b+=q.rain;assert.deepEqual(p,crop.update(tick).sampleAt(r.x,r.z))}
  receipts.push({...r,mean:a/180,neutral:b/180})
 }
 console.log('one Veredas world geography',JSON.stringify(receipts))
 // The dry control already has only .028 mean rain without norms. Require
 // meaningful baseline and >=75% relative reduction, not an impossible .04 absolute.
 assert(receipts[0].neutral>.02&&receipts[0].mean<receipts[0].neutral*.25);assert(receipts[1].mean>receipts[1].neutral+.04)
 assert(receipts[0].density<receipts[1].density-.2)
})

test('version 3 persists exact profile, generator and native streamed terrain; reject tampered profile or cross-slot matter',async()=>{
 const v2=generate(seed);assert.equal(v2.version,2);assert.equal(Object.hasOwn(v2,'climatology'),false)
 const g=await farm(generate(seed,{climatologyKey:regional})),world=g.world
 let snap
 try{
  await g.settle();const first=world.land.climatology.sampleAt(3,3),startWeather=g.weather().source.sampleAt(3,3),before=world.entities().map(position),y=world.surface(3,5.25).y
  world.edit({center:world.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6});const edited=world.surface(3,5.25).y;assert(edited<y)
  // Existing real streaming API: retire source pages, then re-enter and prove
  // same immutable habitat and native edit. No weather/time or profile rewrite.
  for(const z of [-size-1,-2*size-1,-3*size-1])await world.settle({x:3,z})
  assert(!world.active.has('0,0'));await g.settle();assert.equal(world.surface(3,5.25).y,edited)
  assert.deepEqual(world.land.climatology.sampleAt(3,3),first);assert.deepEqual(g.weather().source.sampleAt(3,3),startWeather)
  assert.deepEqual(world.entities().map(position),before)
  for(let i=0;i<60;i++)world.step(0,0)
  snap=world.snapshot();assert(snap.matter.recipeKey.includes('veredas-river-climate-regional-v1'))
  const reopened=await farm(JSON.parse(JSON.stringify(snap)))
  try{await reopened.settle();assert.deepEqual(reopened.world.snapshot(),snap);assert.deepEqual(reopened.world.land.climatology.sampleAt(3,3),first);assert.equal(reopened.world.surface(3,5.25).y,edited);assert.deepEqual(reopened.weather().source.sampleAt(3,3),g.weather().source.sampleAt(3,3))}finally{reopened.world.dispose()}
 }finally{world.dispose()}
 const invalid=[{...snap,seed:seed+1},{...snap,climatology:{...snap.climatology,humidity:[.1,0]}},{...snap,climatologyKey:wet},{...generate(seed,{climatologyKey:wet}),matter:snap.matter},{...v2,matter:snap.matter},{...v2,climatology:snap.climatology}]
 for(const save of invalid)await assert.rejects(()=>openWorld(save))
})


test('normal Veredas KCC journey leaves and returns through live grid recentering, crop catches up from same climate, and reopens the persistent slot',async()=>{
 const g=await farm(generate(seed,{climatologyKey:regional})),w=g.world
 try{
  await g.settle()
  for(const i of [0,1,2])g.gather('0:0:'+i)
  g.craft('hoe');const bed=g.till(2.25,1.5);g.tend(bed,'sow')
  const initial=structuredClone(bed),habitat=w.land.climatology.sampleAt(2.25,1.5),start=w.player.z,origin=g.weather()
  async function walk(sign,done){
   for(let i=0;i<900;i++){
    g.update();if(w.backlog)await g.settle()
    w.step(0,sign*3.3/60);g.weather()
    if(done(w.player))return i+1
   }
   throw Error('native route did not reach destination')
  }
  const outward=await walk(-1,p=>p.z< -31),far=g.weather(),farZ=w.player.z
  assert(far.originZ!==origin.originZ&&!w.active.has('0,0'));assert.equal(w.physics.terrainCount,9)
  const same=far.source.sampleAt(w.player.x,w.player.z)
  assert.deepEqual(same,origin.update(w.data.tick,w.player.x,w.player.z).sampleAt(w.player.x,w.player.z))
  const inward=await walk(1,p=>p.z>2.5);g.update();await g.settle();g.update()
  assert(w.active.has('0,0'));assert.equal(w.physics.terrainCount,9);assert.deepEqual(w.land.climatology.sampleAt(2.25,1.5),habitat)
  const expected=structuredClone(initial);advanceBed(seed,expected,w.data.tick,norm(regional));assert.deepEqual(w.data.beds[0],expected)
  const saved=w.snapshot(),reopened=await farm(JSON.parse(JSON.stringify(saved)))
  try{await reopened.settle();assert.deepEqual(reopened.world.snapshot(),saved);assert.deepEqual(reopened.weather().source.sampleAt(2.25,1.5),g.weather().source.sampleAt(2.25,1.5))}finally{reopened.world.dispose()}
  console.log('actual KCC round-trip',{start,farZ,returned:w.player.z,outward,inward,clock:w.data.tick,origin:[origin.originZ,far.originZ,g.weather().originZ],crop:bed})
 }finally{w.dispose()}
})
