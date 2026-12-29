import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from '@travessia/engine/three'
import {fixedStep,random} from '@travessia/engine'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {castGift} from '../src/dons.js'
import {contextualPresenter,contextualRecipes,contextualKinds} from '../src/vfx-adoption/contextual.js'
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z)

test('contextual native factory preserves exact accepted link endpoints, expiry, rebase, pause, fallback and budgets',()=>{
  const scene=new Scene(),p=contextualPresenter(scene,0,{height:(x,z)=>.1*z}),mob={id:7,hp:80,x:2,z:-3,y:0}
  const pull={kind:'pull',targetId:7,x:1,y:2,z:-3,origin:null,until:.36},drain={...pull,kind:'drain'}
  const source=v(0,1,0),eye=m=>m.y+1.5,observer=v(0,1,3)
  const frame=(time,ls=[pull,drain])=>{p.begin(time);for(const link of ls)assert.ok(p.sampleLink(link,{source,mobs:[mob],eye,details:{rank:3,sublevel:3,heavy:true}}));p.end(observer)}
  frame(0);assert.equal(p.stats.links,2);assert.ok(p.stats.segments>0);assert.equal(p.stats.accepted,2)
  const id=p.inspectLink(pull).id
  assert.deepEqual(p.inspectLink(pull).sockets.target,[2,1.28,-3]);assert.deepEqual(p.inspectLink(drain).sockets.target,[1,2,-3])
  mob.x=4;frame(0);assert.equal(p.inspectLink(pull).id,id);assert.equal(p.inspectLink(pull).time,0);assert.deepEqual(p.inspectLink(pull).sockets.target,[4,1.28,-3]);assert.deepEqual(p.inspectLink(drain).sockets.target,[1,2,-3])
  mob.hp=0;frame(fixedStep);assert.deepEqual(p.inspectLink(pull).sockets.target,[1,2,-3]);assert.equal(p.inspectLink(pull).values.level,1)
  p.rebaseZ(-120);assert.deepEqual(p.inspectLink(pull).sockets.target,[1,2,-123]);assert.deepEqual(p.inspectLink(drain).sockets.source,[0,1,-120])
  frame(.36,[]);assert.equal(p.stats.effects,0);assert.equal(p.stats.links,0);assert.equal(p.stats.particles,0)
  frame(.4,[pull]);assert.equal(p.stats.accepted,2)
  p.reset();p.dispose();p.dispose();assert.equal(scene.children.length,0)
})
test('hand formation native recipes distinct, replace on switch, release when absent and never invent remote endpoint',()=>{
  const s=new Scene(),p=contextualPresenter(s,1,{handOnly:true}),source=v(.22,1,-.35),support=v(-.22,1,-.35),obs=v(0,1,0);let now=0
  for(const kind of contextualKinds){p.begin(now);assert.ok(p.sampleHand(kind,{source,support,details:{charge:.9,gain:1,rank:3,sublevel:3,heavy:true}}));p.end(obs);assert.equal(p.stats.effects,1);assert.ok(p.stats.segments>0);assert.equal(p.inspectHand().key,`${kind}-hand`);assert.deepEqual(p.inspectHand().sockets.source,source.toArray());assert.deepEqual(p.inspectHand().sockets.support,support.toArray());now+=fixedStep}
  p.begin(now);assert.equal(p.sampleHand('fire',{source,support}),false);p.end(obs);assert.equal(p.stats.effects,0)
  p.dispose();assert.equal(s.children.length,0)
  assert.equal(Object.keys(contextualRecipes).length,12)
})
function run(kind,rank,heavy,enabled,{earned=false,miss=false}={}){
  const originalRandom=Math.random,storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let g,fx
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null,setItem(){},removeItem(){}}});Math.random=random(234890)
    const events=[],eventIDs=[];const details={rank,sublevel:rank===1?1:3,heavy},scene=new Scene()
    g=new Game({...fresh('Contextual native',true),seeds:{0:234890}},(type,payload)=>{
      if(g&&['sparks','nova','cast'].includes(type)){events.push([type,type==='sparks'?[payload.kind,payload.n,payload.at===g.p]:payload]);if(fx){if(type==='nova'&&fx.acceptNova(payload,payload.presentation??details))eventIDs.push(payload);if(type==='sparks'&&fx.acceptSpark(payload,g.p,payload.presentation??details))eventIDs.push(payload)}}
    })
    g.mode='play';g.trial=null;g.obstacles=[];g.friends=[];g.mobs=[];g.p.yaw=0;g.p.pitch=-.1;g.p.hp=kind==='heal'&&!miss?45:g.p.max
    if(!miss){for(const [i,x,z] of [[1,.1,-4],[2,1.2,-5],[3,-1.2,-6]]){const m=g.enemy('guarda',g.p.x+x,g.p.z+z,80+i);m.hp=m.max=500;m.stun=10;g.mobs.push(m)}}
    g.book.profile.ranks[kind]=rank;g.book.profile.mastery[kind]={rank,sublevel:details.sublevel,defeats:0,legacyCredit:0};g.equip(kind);g.p.mana=100
    if(enabled){fx=contextualPresenter(scene,1,{height:(x,z)=>g.field.height(x,z)});fx.begin(g.time)}
    const initial={hp:g.p.hp,mana:g.p.mana,casts:g.data.spells};let accepted
    if(earned){g.rankReleases.set(kind,rank);accepted=g.releaseRank(kind,rank);assert.equal(g.releaseRank(kind,rank),false)}else{castGift(g,kind,heavy);accepted=g.data.spells===initial.casts+1}
    const linkCount=g.links.length,frames=[]
    function snapshot(){
      if(fx){fx.begin(g.time);const source=v(g.p.x,g.eye(g.p),g.p.z);for(const l of g.links)fx.sampleLink(l,{source,mobs:g.mobs,eye:m=>g.eye(m),details:l.presentation??details});fx.end(v(g.p.x,g.eye(g.p),g.p.z))}
      frames.push({time:g.time,p:[g.p.hp,g.p.mana,g.p.energy,g.p.cast],casts:g.data.spells,cd:g.book.remaining(kind,g.time),kills:g.data.kills,m:g.mobs.map(m=>[m.hp,m.x,m.z,m.pulling,m.boundUntil,m.push,m.stun]),links:g.links.map(l=>({...l}))})
    }
    snapshot();const visual=fx?{...fx.stats}:null
    // Same fixed authoritative input/clock with and without VFX.
    for(let i=0;i<46;i++){g.tick(fixedStep,{});snapshot()}
    if(fx){assert.equal(fx.stats.links,0);assert.ok(fx.stats.segments<=fx.stats.segmentCapacity);assert.equal(fx.stats.droppedEffects,0);if(accepted&&(!miss||!['pull','drain'].includes(kind)))assert.ok(visual.accepted>0);if(miss&&['pull','drain'].includes(kind))assert.equal(visual.links,0)}
    return {initial,accepted,linkCount,frames,events:events.map(([t,p])=>[t,p]),visual}
  }finally{fx?.dispose();g?.disposeMotion();Math.random=originalRandom;if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage}
}
test('actual Game accepted four gifts: all ranks tap/hold, real events and identical gameplay trajectory without VFX',()=>{
  for(const kind of contextualKinds)for(const rank of [1,2,3])for(const heavy of [false,true]){
    const a=run(kind,rank,heavy,false),b=run(kind,rank,heavy,true);assert.ok(a.accepted,`${kind}/${rank}/${heavy}`);assert.ok(b.visual.accepted>0)
    assert.deepEqual({...a,visual:null},{...b,visual:null},`${kind}/${rank}/${heavy} authoritative parity`)
    if(['pull','drain'].includes(kind))assert.ok(a.linkCount>0)
  }
})
test('paid misses release locally without fabricated links; earned rank-release executes once, no resource duplication',()=>{
  for(const kind of contextualKinds){
    const miss=run(kind,1,false,true,{miss:true});assert.equal(miss.accepted,true,kind);assert.equal(miss.linkCount,0);assert.equal(miss.frames[0].casts,1);assert(miss.frames[0].p[1]<miss.initial.mana);assert.equal(miss.frames[0].p[0],miss.initial.hp);assert.equal(miss.events.filter(([t])=>t==='cast').length,1)
    if(['pull','drain'].includes(kind))assert.deepEqual(miss.events.filter(([t])=>t==='sparks'),[['sparks',[kind,18,true]]])
    const a=run(kind,3,true,false,{earned:true}),b=run(kind,3,true,true,{earned:true});assert.ok(a.accepted,kind);assert.equal(a.frames[0].casts,a.initial.casts);assert.equal(a.frames[0].p[1],a.initial.mana);assert.deepEqual({...a,visual:null},{...b,visual:null})
  }
})
test('dispatch ownership, late metadata, no replay under saturation and unrelated holy feedback remain legacy',()=>{
  const scene=new Scene(),p=contextualPresenter(scene,0,{height:()=>1}),player={x:0,y:0,z:0}
  const heal={at:player,kind:'holy',n:40},other={at:player,kind:'holy',n:50},ally={at:{...player},kind:'holy',n:40}
  assert.equal(p.acceptSpark(other,player),false);assert.equal(p.acceptSpark(ally,player),false)
  p.begin(0);assert.equal(p.acceptSpark(heal,player),true);assert.equal(p.acceptSpark(heal,player),true)
  assert.equal(p.stats.accepted,1);assert.equal(p.setEventDetails(heal,{rank:3,sublevel:3,heavy:true}),true)
  assert.deepEqual(p.inspectEvent(heal).values,{level:1,heavy:1,charge:0,gain:1});p.end(v(0,1,2))
  const events=Array.from({length:16},()=>({kind:'gust',radius:10,x:0,z:0}));events.forEach(e=>assert.equal(p.acceptNova(e),true))
  assert.equal(p.stats.accepted,16);assert.equal(p.stats.rejected,1)
  p.begin(1);p.end(v(0,1,2));assert.equal(p.stats.effects,0)
  assert.equal(p.acceptNova(events.at(-1)),true);assert.equal(p.stats.accepted,16);assert.equal(p.stats.rejected,1)
  assert.equal(p.acceptNova({kind:'ice',radius:10,x:0,z:0}),false);p.dispose()
})
