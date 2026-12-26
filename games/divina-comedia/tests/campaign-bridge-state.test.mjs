import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareFirstLink,adoptFirstLink,readFirstLink,firstLinkEntryAllowed,firstLinkEntranceSolids} from '../src/campaign-bridge-state.js'

test('actual mission gate and atomic destination preserve pilgrim, guide, clocks, gifts, resources and real Aqueronte mission',()=>{
  const data=fresh('Peregrino');data.origin='ice';data.seeds={0:234890,1:234891}
  const events=[]
  const g=new Game(data,(type,data)=>events.push({type,data}))
  const prepared=prepareFirstLink(g)
  assert.equal(g.mission.finished,false)
  assert.throws(()=>adoptFirstLink(g,prepared.next),/Unfinished/)
  // Real persisted mission format, not a synthetic mission or game scene.
  data.levels[0].taken.push(...g.items.map(x=>x.id))
  g.items.forEach(x=>x.taken=true);data.levels[0].dead.push(g.mission.bossId);g.mission.refresh()
  assert.equal(g.mission.finished,true)
  const p=g.p,guide=g.guide,view=g.view,loadout=g.loadout,time=123
  g.time=time;g.mode='play';g.equip('ice');Object.assign(p,{x:0,z:43,hp:63,mana:42,energy:37,yaw:.81,pitch:-.19,charge:.42})
  const book=g.book
  book.profile.practice.ice=7
  const accepted=book.castTracked('ice',time-5,100,()=>true)
  assert.ok(accepted.token)
  loadout.charge=.42;g.book.cooldowns.set('ice',time+3)
  const rank=g.book.rank('ice');const oldProfile=g.book.profile
  adoptFirstLink(g,prepared.next)
  assert.equal(g.i,1);assert.equal(data.chapter,1)
  assert.equal(g.p,p);assert.equal(g.guide,guide);assert.equal(g.view,view);assert.equal(g.loadout,loadout);assert.equal(g.time,time)
  assert.deepEqual([p.hp,p.mana,p.energy,p.yaw,p.pitch,p.charge],[63,42,37,.81,-.19,.42])
  assert.equal(g.book,book);assert.equal(g.book.profile,oldProfile);assert.equal(g.book.rank('ice'),rank);assert.equal(g.book.remaining('ice',time),3);assert.equal(g.book.rank(g.order[1]),1)
  assert.equal(g.region.name,'Aqueronte');assert.equal(g.friends[1].face,2);assert.equal(g.mount.vehicle.kind,'boat')
  assert.equal(g.trial.g,g);assert.equal(g.mission.game,g);assert.equal(g.mission.completed,0);assert.equal(g.target,g.mount.vehicle)
  assert.equal(g.learn(accepted.token),true);assert.equal(g.book.rank('ice'),2);assert.equal(g.learn(accepted.token),false)
  assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
  assert.throws(()=>adoptFirstLink(g,prepared.next),/Unfinished/)
})

test('checkpoint refuses foreign terrain, unknown encounter and premature cleared gate',()=>{
  const data={chapter:0,seeds:{0:234890,1:234891},connection:{id:'selva-aqueronte',version:1,seeds:[234890,234891],checkpoint:'entry',defeated:[8001]}}
  assert.ok(readFirstLink(data))
  assert.equal(readFirstLink({...data,seeds:{...data.seeds,1:4}}),null)
  data.connection.checkpoint='cleared';assert.equal(readFirstLink(data),null)
  data.connection.defeated.push(8002);assert.equal(readFirstLink(data).checkpoint,'cleared')
  data.connection.defeated.push(42);assert.equal(readFirstLink(data),null)
})


test('first link is a physical walk only, locked by mission and normal campaign mode',()=>{
  const events=[],data=fresh('Peregrino');data.seeds={0:234890,1:234891}
  const g=new Game(data,(type,data)=>events.push({type,data}));g.mode='play'
  prepareFirstLink(g);Object.assign(g.p,{x:0,z:-43})
  assert.equal(firstLinkEntryAllowed(g),false)
  g.use();assert.equal(g.i,0);assert.equal(g.mode,'play');assert.ok(!events.some(e=>e.type==='finish'))
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.mission.refresh()
  assert.equal(firstLinkEntryAllowed(g),true)
  g.use();assert.equal(g.mode,'play');assert.ok(!events.some(e=>e.type==='finish'),'E is no longer a portal')
  for(const [x,z] of [[0,-42.9],[3,-43],[0,-51]]){Object.assign(g.p,{x,z});assert.equal(firstLinkEntryAllowed(g),false)}
  Object.assign(g.p,{x:0,z:-43});g.mode='talk';assert.equal(firstLinkEntryAllowed(g),false);g.mode='play'
  g.data.free=true;assert.equal(firstLinkEntryAllowed(g),false);assert.equal(prepareFirstLink(g),null)
  g.data.free=false;g.load(1);assert.equal(firstLinkEntryAllowed(g),false);assert.equal(prepareFirstLink(g),null)
})


test('native Selva capsule cannot cross the closed physical arch, then walks through the opened arch',async()=>{
  const data=fresh('Peregrino');data.seeds={0:234890,1:234891}
  const g=new Game(data);g.mode='play';prepareFirstLink(g)
  const base=g.obstacles,gate=firstLinkEntranceSolids()
  g.obstacles=[...base,...gate]
  await g.prepareMotion()
  const p=g.p;Object.assign(p,{x:0,z:-41.3,y:0,support:0,vy:0,grounded:true})
  try{
    for(let i=0;i<90;i++)g.character.step(p,1/60,{dx:0,dz:-.065})
    assert.ok(p.z>-43,'closed physical arch blocks real capsule');assert.equal(firstLinkEntryAllowed(g),false)
    g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.mission.refresh()
    g.obstacles=base;g.syncMotion()
    for(let i=0;i<50&&!firstLinkEntryAllowed(g);i++)g.character.step(p,1/60,{dx:0,dz:-.065})
    assert.equal(firstLinkEntryAllowed(g),true,'native capsule walked across the opened actual arch')
  }finally{g.disposeMotion()}
})


test('normal chapter retry retains the exact adapted terrain identity but refreshes visit state',()=>{
  const data=fresh('Peregrino');data.seeds={0:234890,1:234891}
  const g=new Game(data);const before=prepareFirstLink(g);const field=g.field,player=g.p
  g.load(0);const after=prepareFirstLink(g)
  assert.equal(g.field,field);assert.equal(before.layout.source,after.layout.source)
  assert.equal(before.layout.destination,after.layout.destination)
  assert.notEqual(g.p,player);assert.notEqual(before.next,after.next)
  data.seeds[0]=234892;g.load(0);prepareFirstLink(g);assert.notEqual(g.field,field)
})
