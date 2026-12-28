import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {resolveGameRiverLoop} from '../games/divina-comedia/src/river-loop.js'
import {continuationFor} from '../games/divina-comedia/src/paisagem.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const seedFor=(chapter)=>[234890+chapter,887293+chapter,42]
const progress=g=>JSON.stringify([g.data.chapter,g.data.kills,g.data.assists,g.data.stars,g.data.choices,g.level.taken,g.level.dead])
test('all seven actual native wet rivers, three reproducible seeds, bidirectional accepted Game ticks and local progression unchanged',async()=>{
 const facts=[]
 for(const i of [0,1,2,4,5,6,7])for(const seed of seedFor(i)){
  const events=[],g=new Game({...fresh('Regional native river',true),chapter:i,seeds:{[i]:seed}},(type,data)=>{if(type==='river-loop')events.push(data)})
  try{
   await g.prepareMotion();g.mode='play';const f=g.field,p=g.p,level=g.level,obstacles=g.obstacles,motion=g.character,loop=g.riverLoop,proof=progress(g),count=motion.terrainCount
   assert.ok(loop&&continuationFor(g));assert.equal(f.frozen,false)
   Object.assign(p,{x:54.5,z:f.river(54.5),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:0,grounded:true,dash:0,swing:0,push:null})
   for(let t=0;t<150&&events.length===0;t++)g.tick(1/60,{z:1})
   assert.equal(events.length,1,regions[i].name+' '+seed+' east→west')
   assert.ok(p.x<-55);assert.ok(p.grounded)
   for(let t=0;t<100&&loop.blockedSide;t++)g.tick(1/60,{z:1})
   assert.equal(loop.blockedSide,0);assert.equal(events.length,1)
   for(let t=0;t<150&&events.length===1;t++)g.tick(1/60,{z:-1})
   assert.equal(events.length,2,regions[i].name+' '+seed+' west→east')
   assert.ok(p.x>55);assert.ok(p.grounded)
   assert.equal(p.yaw,Math.PI/2);assert.equal(p.pitch,0)
   assert.equal(g.p,p);assert.equal(g.character,motion);assert.equal(g.field,f);assert.equal(g.level,level);assert.equal(g.obstacles,obstacles);assert.equal(motion.terrainCount,count);assert.equal(progress(g),proof)
   // Same authored mouth, but connection authority denies topology.
   Object.assign(p,{x:f.bounds.x-p.r,z:f.river(f.bounds.x-p.r),grounded:true})
   const prior={x:p.x-.1,z:p.z};g.connection={active:true}
   assert.equal(resolveGameRiverLoop(g,prior,.1),null);assert.equal(loop.revision,2)
   g.connection=null
   facts.push({chapter:i,seed,depths:events.map(e=>f.depth(e.from.x,e.from.z)),support:events.map(e=>e.normal.y),revisions:events.map(e=>e.revision)})
  }finally{g.disposeMotion()}
 }
 assert.equal(facts.length,21);console.log('Regional native wet loop evidence',JSON.stringify(facts))
})
test('Cócito is actual frozen river, normal default uses distinct ice support policy after native proof',async()=>{
 for(const seed of seedFor(3)){
  const events=[],g=new Game({...fresh('Regional ice',true),chapter:3,seeds:{3:seed}},(type,data)=>{if(type==='river-loop')events.push(data)})
  try{
   await g.prepareMotion();g.mode='play';const f=g.field,p=g.p,proof=progress(g),motion=g.character
   assert.ok(f.frozen);assert.ok(g.riverLoop);assert.ok(continuationFor(g))
   const loop=g.riverLoop
   Object.assign(p,{x:54.5,z:f.river(54.5),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:0,grounded:true,dash:0,swing:0,push:null})
   assert.equal(f.submerged(p,0),0);assert.ok(f.depth(p.x,p.z)<.23)
   for(let t=0;t<150&&!events.length;t++)g.tick(1/60,{z:1})
   assert.equal(events.length,1,'ice east→west '+seed)
   for(let t=0;t<100&&loop.blockedSide;t++)g.tick(1/60,{z:1})
   assert.equal(loop.blockedSide,0)
   for(let t=0;t<150&&events.length===1;t++)g.tick(1/60,{z:-1})
   assert.equal(events.length,2,'ice west→east '+seed)
   assert.ok(p.x>55&&p.grounded);assert.equal(g.character,motion);assert.equal(progress(g),proof)
   assert.ok(events.every(e=>Math.abs(e.to.y-f.surface(e.to.x))<.055&&e.normal.y>.7));assert.equal(f.submerged(p,0),0)
  }finally{g.disposeMotion()}
 }
})

test('prepared campaign bridge adopts the next actual adapted field topology, never the old chapter latch',async()=>{
 const {prepareCampaignLink,adoptCampaignLink}=await import('../games/divina-comedia/src/campaign-bridge-state.js')
 const data=fresh('Boundary bridge');data.seeds={0:234890,1:234891}
 const g=new Game(data,()=>{}),initial=g.riverLoop
 const prepared=prepareCampaignLink(g)
 assert.notEqual(g.riverLoop,initial,'source topology rebound to adapted native field')
 assert.ok(prepared.next.riverLoop);assert.notEqual(g.riverLoop,prepared.next.riverLoop)
 const sourceLoop=g.riverLoop,arrivalLoop=prepared.next.riverLoop
 g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.mission.refresh()
 assert.ok(g.mission.finished)
 adoptCampaignLink(g,prepared.next,prepared.link)
 // The actual bridge arrive() sets the destination field before unblocking
 // gameplay; state adoption itself transfers the prepared topology identity.
 g.field=prepared.layout.destination;g.obstacles=prepared.next.obstacles
 assert.equal(g.riverLoop,arrivalLoop);assert.notEqual(g.riverLoop,sourceLoop);assert.equal(g.riverLoop.revision,0)
 await g.prepareMotion();g.mode='play'
 try{
  const f=g.field,p=g.p,x=54.5
  Object.assign(p,{x,z:f.river(x),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:0,grounded:true,dash:0,swing:0,push:null})
  for(let t=0;t<150&&!g.riverLoop.revision;t++)g.tick(1/60,{z:1})
  assert.equal(g.riverLoop.revision,1);assert.equal(sourceLoop.revision,0)
  assert.ok(Math.abs(p.z-f.river(p.x))<f.radius(p.x));assert.equal(g.data.chapter,1)
 }finally{g.disposeMotion()}
})

test('curved Sete Marcas straight approach onto the dry bank remains denied; topology never wraps a failed wet channel',async()=>{
 const g=new Game({...fresh('Dry curve negative',true),chapter:4,seeds:{4:234894}},()=>{});await g.prepareMotion();g.mode='play'
 try{
  const p=g.p,f=g.field
  Object.assign(p,{x:53.4,z:f.river(53.4),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:0,grounded:true,dash:0,swing:0,push:null})
  for(let i=0;i<180;i++)g.tick(1/60,{z:1})
  assert.equal(p.x,f.bounds.x-p.r);assert.equal(f.depth(p.x,p.z),0);assert.equal(g.riverLoop.revision,0)
 }finally{g.disposeMotion()}
})
