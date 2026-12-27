import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {planCampaignLink,prepareFirstLink,adoptFirstLink,readFirstLink,firstLinkEntryAllowed,firstLinkEntranceSolids,prepareCampaignLink,adoptCampaignLink,readCampaignLink,campaignEntryAllowed,campaignFarewellApproach,completeCampaignFarewell} from '../src/campaign-bridge-state.js'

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
  book.profile.mastery.ice={rank:1,sublevel:3,defeats:7,legacyCredit:0}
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
  assert.equal(g.learn(accepted.token),false);assert.equal(g.book.rank('ice'),1);assert.equal(g.book.progress('ice').earned,7)
  g.book.cooldowns.delete('ice');const current=g.book.castTracked('ice',time+4,100,()=>true);g.book.recordPractice(current.token,time+4)
  g.time=time+4;const victim=g.enemy('arauto',0,-4,91);g.mobs.push(victim);g.damage(victim,5000,'espada');assert.equal(g.book.rank('ice'),2)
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


import {CAMPAIGN_LINKS, campaignLinkFor} from '../src/campaign-bridge-layout.js'
import {regions} from '../src/mundo.js'
function finishedChapter(chapter){
  const data=fresh('Peregrino');data.origin='ice';data.chapter=chapter;data.seeds=Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890+i]));data.choices={1:2,2:1,5:2};data.blessing=chapter>=5?2:'';data.stars=[0];const g=new Game(data);
  g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.level.heard=true;g.mission.refresh();g.mode='play';return g
}

test('seven ordered durable links preserve guide handoff, exact progression and all story gates',()=>{
  assert.equal(CAMPAIGN_LINKS.length,7);assert.equal(campaignLinkFor(7),null)
  const seen=new Set()
  for(const link of CAMPAIGN_LINKS){
    for(const {id} of link.encounter){assert.ok(!seen.has(id));seen.add(id)}
    const g=finishedChapter(link.from),data=g.data,events=[];g.send=(type)=>events.push(type)
    const prepared=prepareCampaignLink(g);assert.equal(prepared.link,link);assert.ok(g.mission.finished)
    const p=g.p,guide=g.guide,book=g.book,view=g.view,loadout=g.loadout;g.time=42;g.equip('ice');Object.assign(p,{x:0,z:-43,hp:73,mana:62,energy:48,yaw:.3,pitch:-.1});const max=p.max
    // Real source mission's exact choice and guardian completion stay authoritative.
    if(g.region.talk!=null){g.level.heard=false;g.mission.refresh();assert.equal(campaignEntryAllowed(g,link),false);g.level.heard=true;g.mission.refresh()}
    if(g.mount){g.mount.rider=p;assert.equal(campaignEntryAllowed(g,link),false);assert.throws(()=>adoptCampaignLink(g,prepared.next,link),/Unfinished/);g.mount.rider=null}
    if(link.farewell){assert.equal(campaignEntryAllowed(g,link),false);assert.equal(campaignFarewellApproach(g,link),true);assert.throws(()=>adoptCampaignLink(g,prepared.next,link),/Unfinished/);g.mode='outro';assert.equal(completeCampaignFarewell(g,link),true);assert.equal(completeCampaignFarewell(g,link),false);assert.equal(events.filter(e=>e==='save').length,1)}
    assert.equal(campaignEntryAllowed(g,link),true)
    data.connection={id:link.id,version:1,seeds:[data.seeds[link.from],data.seeds[link.to]],checkpoint:'entry',defeated:[]};assert.ok(readCampaignLink(data));assert.equal(readCampaignLink({...data,connection:{...data.connection,defeated:[999]}}),null);assert.equal(readCampaignLink({...data,connection:{...data.connection,id:'foreign'}}),null)
    // Use the real footfall closure (sound, footprints and camera phase).
    // Prepared worlds have a new clock; adoption must keep the living one.
    const footfall=g.footfall
    Object.assign(p,{moving:4.75,travel:p.yaw,y:0,grounded:true})
    for(let tick=0;tick<20;tick++)footfall(p,1/60,false,(x,z)=>g.field.height(x,z))
    const phase=footfall.phase
    assert.ok(phase>0);assert.equal(prepared.next.footfall.phase,0)
    const oldProfile=book.profile;book.cooldowns.set('ice',45);adoptCampaignLink(g,prepared.next,link)
    assert.equal(g.footfall,footfall);assert.equal(g.footfall.phase,phase)
    g.footfall(p,1/60,false,(x,z)=>g.field.height(x,z))
    assert.ok(g.footfall.phase>phase,'contact/camera cadence continues without phase reset')
    assert.equal(g.stormHazardProfile?.recipe.id,link.to===2?'vendaval-strike':undefined)
    assert.equal(g.i,link.to);assert.equal(g.region,regions[link.to]);assert.equal(g.p,p);assert.equal(g.book,book);assert.equal(book.profile,oldProfile);assert.equal(g.view,view);assert.equal(g.loadout,loadout);assert.deepEqual([p.hp,p.mana,p.energy,p.max],[73,62,48,max]);assert.equal(book.remaining('ice',42),3)
    assert.equal(g.guide.face,regions[link.to].guide);assert.equal(g.guide===guide,regions[link.from].guide===regions[link.to].guide);assert.equal(g.friends[0],g.guide);assert.equal(g.friends.length,prepared.next.friends.length);assert.equal(g.mission.game,g);assert.equal(g.trial.g,g);assert.equal(data.choices[1],2);assert.equal(data.choices[2],1);assert.equal(data.choices[5],2);assert.equal(g.mount?.vehicle.kind,link.to===1?'boat':undefined)
    assert.throws(()=>adoptCampaignLink(g,prepared.next,link),/Unfinished/)
  }
})

test('all intermediate destinations share the same dual-mouth terrain on immediate next link preparation',()=>{
  for(const link of CAMPAIGN_LINKS.slice(0,-1)){
    const g=finishedChapter(link.from),prepared=prepareCampaignLink(g);if(link.farewell)g.level.farewell=true
    adoptCampaignLink(g,prepared.next,link);g.field=prepared.layout.destination;const field=g.field
    const next=prepareCampaignLink(g);assert.equal(next.layout.source,field);assert.equal(g.field,field)
  }
})


test('future link is planned from bridge without mutating the current save or destination world, then reused by exact seed',()=>{
  const g=finishedChapter(0),first=prepareCampaignLink(g),before=structuredClone(g.data),field=first.next.field,scenery=first.next.scenery
  const plan=planCampaignLink(g,1)
  assert.equal(plan.link.from,1);assert.equal(plan.next.i,2);assert.deepEqual(g.data,before);assert.equal(first.next.field,field);assert.equal(first.next.scenery,scenery)
  adoptCampaignLink(g,first.next,first.link)
  const prepared=prepareCampaignLink(g,plan);assert.equal(prepared,plan);assert.equal(prepared.layout.source,g.field)
  g.data.seeds[2]++;const revised=prepareCampaignLink(g,plan);assert.notEqual(revised,plan);assert.equal(revised.next.seed,g.data.seeds[2])
})
