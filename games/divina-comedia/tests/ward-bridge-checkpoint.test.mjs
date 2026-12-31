import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {castGift,gifts} from '../src/dons.js'
import {campaignLinkFor} from '../src/campaign-bridge-layout.js'
import {captureCampaignPlayer,readCampaignLink,restoreCampaignPlayer} from '../src/campaign-bridge-state.js'

const profile=(rank=1)=>({...fresh('Escudo na ponte'),chapter:5,seeds:{0:234890,5:234895,6:234896},gifts:{ranks:{ward:rank}}})
function save(g){
  const link=campaignLinkFor(5)
  g.data.connection={id:link.id,version:1,seeds:[g.data.seeds[5],g.data.seeds[6]],checkpoint:'entry',defeated:[],player:captureCampaignPlayer(g)}
  return JSON.parse(JSON.stringify(g.data))
}
function reopen(data,time=20){
  const events=[],g=new Game(data,(type,payload)=>events.push({type,payload}))
  g.mode='play';g.time=time
  const saved=readCampaignLink(data)
  assert.ok(saved)
  const accepted=restoreCampaignPlayer(g,saved.player)
  return {g,events,accepted}
}
const state=g=>({hp:g.p.hp,mana:g.p.mana,energy:g.p.energy,equipped:g.p.equipped,spells:g.data.spells,shield:Math.max(0,(g.p.wardUntil??0)-g.time),cooldown:g.book.remaining('ward',g.time),rank:g.p.wardRank,mirror:g.p.mirror})
const impact=g=>{g.p.hurt=0;const before=g.p.hp;g.hurt({kind:'environment',hp:10,x:1,z:1},20,true);return before-g.p.hp}
const dispose=(...games)=>{for(const g of games){g.disposeForestVisit();g.disposeMotion()}}

for(const [rank,heavy] of [[1,false],[3,true]])test(`alive bridge checkpoint resumes accepted Ward without replay or credit (rank ${rank}, heavy ${heavy})`,()=>{
  const g=new Game(profile(rank));g.mode='play';g.time=4;assert.ok(g.equip('ward'))
  if(heavy)castGift(g,'ward',true);else g.action('primary')
  const spec=gifts.ward.ranks[rank-1],cost=heavy?Math.ceil(spec.cost*1.6):spec.cost,duration=spec.seconds+(heavy?2:0)
  assert.equal(g.data.spells,1);assert.equal(g.p.mana,100-cost);assert.equal(g.p.wardUntil,g.time+duration)
  const token=g.p.wardPractice;assert.ok(token)
  g.time=4.5
  // A later incomplete, unpaid input is not part of the accepted effect.
  g.p.charge=g.loadout.charge=.25;g.loadout.held=true
  const data=save(g),{g:reloaded,events,accepted}=reopen(data)
  try{
    assert.equal(accepted,true)
    const {cooldown:resumed,...resumedState}=state(reloaded),{cooldown:continued,...continuingState}=state(g)
    assert.deepEqual(resumedState,continuingState);assert.ok(Math.abs(resumed-continued)<1e-10)
    assert.deepEqual(data.connection.player.ward,{rank,left:duration-.5,mirror:heavy})
    assert.equal(reloaded.p.wardPractice,null);assert.equal(reloaded.learn(token),false)
    assert.equal(reloaded.p.charge,0);assert.equal(reloaded.loadout.charge,0);assert.equal(reloaded.loadout.held,false)
    assert.equal(reloaded.p.cast,0);assert.ok(!events.some(e=>['sparks','fx','abilityRankChanged'].includes(e.type)))
    assert.equal(impact(g),4);assert.equal(impact(reloaded),4)
    // Repeated save/read after elapsed simulation may not extend accepted Ward.
    reloaded.time+=.5;const repeat=save(reloaded).connection.player
    assert.equal(repeat.ward.left,duration-1)
    reloaded.time=reloaded.p.wardUntil;assert.equal(impact(reloaded),20);assert.equal(captureCampaignPlayer(reloaded).ward,undefined)
    g.time=g.p.wardUntil;assert.equal(impact(g),20)
  }finally{dispose(g,reloaded)}
})

test('bridge Ward optional data cannot invalidate sane legacy resources, grant a locked rank or revive a dead pilgrim',()=>{
  const g=new Game(profile());g.mode='play';g.time=4;assert.ok(g.equip('ward'));g.action('primary');g.time+=.5
  const good=save(g)
  try{
    const legacy=structuredClone(good);delete legacy.connection.player.ward
    for(const bad of [legacy,...[{rank:1,left:4,mirror:false},{rank:99,left:2,mirror:false},{rank:1,left:-1,mirror:false},{rank:1,left:2,mirror:'true'},{rank:3,left:2,mirror:true}].map(ward=>{const x=structuredClone(good);x.connection.player.ward=ward;return x})]){
      const {g:r,accepted}=reopen(bad);try{assert.equal(accepted,true);assert.equal(r.p.mana,g.p.mana);assert.equal(r.book.remaining('ward',r.time),g.book.remaining('ward',g.time));assert.equal(state(r).shield,0)}finally{dispose(r)}
    }
    g.p.wardUntil=0;g.hurt({kind:'environment',hp:10,x:1,z:1},5000,true)
    assert.equal(g.mode,'dead')
    const dead=save(g);assert.equal(dead.connection.player.hp,0);assert.equal(dead.connection.player.ward,undefined)
    // Even a valid old optional effect reintroduced into a dead checkpoint
    // must not leak into the canonical restart.
    dead.connection.player.ward={rank:1,left:2,mirror:false}
    const {g:r,accepted}=reopen(dead);try{assert.equal(accepted,false);assert.equal(r.p.hp,r.p.max);assert.equal(r.p.mana,100);assert.equal(state(r).shield,0);assert.equal(r.book.remaining('ward',r.time),0);assert.equal(r.data.deaths,1)}finally{dispose(r)}
  }finally{dispose(g)}
})
