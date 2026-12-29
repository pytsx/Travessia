import test from 'node:test'
import assert from 'node:assert/strict'
import {fixedStep} from '@travessia/engine'
import {Scene,Group,Vector3} from '@travessia/engine/three'
import {createVfx,vfxHands} from '@travessia/engine/vfx'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {ground} from '../src/mundo.js'
import {handInteractionPhase} from '@travessia/engine/spell-hands'
import {spellPresentation,spellActionHands} from '../src/spell-presentation.js'
import {spellState} from '../src/spell-state.js'
import {rankReleaseActor} from '../src/rank-vignette.js'
import {elementalPresenter,elementalRecipes} from '../src/vfx-adoption/elemental.js'
import {family} from '../experiments/vfx/palette.js'
import ice from '../src/vfx-adoption/ice.json' with {type:'json'}
import bolt from '../src/vfx-adoption/bolt.json' with {type:'json'}
import ward from '../src/vfx-adoption/ward.json' with {type:'json'}

function setup(kind,rank,condition='ok',adopted=false){
  let g,view,events=[]
  g=new Game({...fresh('Elemental',true),seeds:{0:234890},gifts:{ranks:{[kind]:rank}}},(type,event)=>{
    if(type==='cast')events.push({type,id:event,time:g.time})
    if(view&&type==='nova')view.nova(event)
    if(view&&type==='sparks'&&!view.release(event,g.p))view.contact(event,g.p,g.time)
  })
  g.obstacles=[];g.friends=[];g.mobs=[]
  if(condition!=='empty-target'){
    for(let i=0;i<4;i++){
      const target=g.enemy('guarda',g.p.x+(i===0?0:2*(i%2?1:-1)),g.p.z-3-i*2,80+i)
      target.hp=target.max=500;target.stun=100;target.wait=100;target.nextPower=g.time+100
      g.mobs.push(target)
    }
  }
  assert.equal(g.equip(kind),true)
  g.p.yaw=0;g.p.pitch=0
  g.p.mana=100
  if(condition==='empty-mana')g.p.mana=0
  if(condition==='cooldown')g.book.cooldowns.set(kind,g.time+3)
  let world,overlay,native,palmL,palmR
  if(adopted){
    const height=(x,z)=>ground(g.field,x,z)
    world=createVfx(new Scene(),{effects:24,particles:768,segments:2048,instances:128,height,near:20,far:100})
    overlay=createVfx(new Scene(),{effects:4,particles:128,segments:512,instances:64})
    view=elementalPresenter({world,overlay,height})
    const rig=new Group()
    palmL=new Group();palmR=new Group();rig.add(palmL,palmR)
    palmL.position.set(g.p.x-.2,g.eye(g.p),g.p.z-.4);palmR.position.set(g.p.x+.2,g.eye(g.p),g.p.z-.4)
    rig.updateMatrixWorld(true)
    native=vfxHands({l:palmL,r:palmR,primary:spellActionHands().magic})
  }
  function sample(dt=0,first=false){
    if(!view)return
    const p=rankReleaseActor(g.p,g.time),profile=spellPresentation(...spellState(p))
    const casting=p.cast>0,state=handInteractionPhase({handInteraction:profile,magic:true,charge:p.charge,
      castPhase:casting?1-p.cast/p.castDuration:0,casting,heavy:!!p.heavy})
    native.update(state)
    view.begin(g.time)
    view.sampleHands(p,{state,sockets:native.sockets,first,kind:spellState(p)[0],heavy:p.heavy})
    for(const link of g.links)view.sampleLink(link,native.sockets.projected,g.time)
    view.sampleWard(g.p,g.eye(g.p),g.time);view.end()
    world.update(dt,new Vector3(g.p.x,g.eye(p),g.p.z));overlay.update(dt)
  }
  return {g,events,view,world,overlay,sample,dispose(){view?.dispose();world?.dispose();overlay?.dispose();g.disposeMotion()}}
}
const state=({g,events})=>({
  t:g.time,events,book:g.book.profile,cooldown:[...g.book.cooldowns],data:JSON.stringify(g.data),
  player:[g.p.hp,g.p.mana,g.p.energy,g.p.wardUntil,g.p.mirror,g.p.wardRank,g.p.cast,g.p.castKind,g.p.castVariant,g.p.castRank,g.p.castSublevel,g.p.charge],
  targets:g.mobs.map(m=>[m.id,m.hp,m.x,m.z,m.frozenUntil,m.stun,m.push,m.boundUntil]),
  links:g.links.map(l=>({...l,origin:l.origin&&{...l.origin}})),camera:g.playerImpacts,
  shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.life,s.damage])
})

test('approved C literal recipes and authoritative radius/lifetime variants',()=>{
  for(const [kind,recipe] of Object.entries({ice,bolt,ward}))assert.deepEqual(recipe,family(kind,true))
  for(const radius of [7,8,9,11,12,13]){
    const recipe=elementalRecipes.wave(radius)
    assert.ok(recipe)
    assert.ok(recipe.components.filter(c=>c.type==='wave').every(c=>c.size===radius))
  }
  assert.equal(elementalRecipes.wave(10),undefined)
  assert.ok(elementalRecipes.ward.duration>7)
})

test('actual Game normal and held casts ranks I–III preserve all authority while factory consumes accepted receipts',()=>{
  for(const kind of ['ice','bolt','ward'])for(const rank of [1,2,3])for(const heavy of [false,true]){
    const a=setup(kind,rank),b=setup(kind,rank,'ok',true)
    try{
      const label=kind+rank+(heavy?' hold':' tap')
      const check=()=>assert.deepEqual(state(a),state(b),label)
      if(!heavy){a.g.action('primary');b.g.action('primary');b.sample();check()}
      let seenWorld=false,seenOverlay=false
      for(let tick=1;tick<=95;tick++){
        const input={secondary:heavy&&tick<=52}
        a.g.tick(fixedStep,input);b.g.tick(fixedStep,input);b.sample(fixedStep,tick>22)
        check()
        seenWorld ||= b.world.stats.drawCalls>0
        seenOverlay ||= b.overlay.stats.drawCalls>0
      }
      const report=b.view.inspect()
      assert.equal(b.events.length,1,label)
      if(kind==='ice')assert.equal(report.counts.waves,1)
      if(kind==='bolt')assert.equal(report.counts.links,heavy?4:1,label)
      if(kind==='ward')assert.equal(report.counts.wards,1)
      assert.ok(report.counts.bursts>=Number(kind!=='bolt'||heavy),label)
      assert.ok(report.counts.charges>0 && seenWorld,label)
      if(heavy)assert.ok(seenOverlay,label)
      assert.equal(report.counts.rejected,0,label)
      assert.equal(b.world.stats.lostAnchors,0,label)
      assert.equal(b.overlay.stats.lostAnchors,0,label)
    }finally{a.dispose();b.dispose()}
  }
})

test('empty paid release has no invented target; mana, cooldown, unrelated sparks, chain identity and reset retain authority',()=>{
  const emptyA=setup('bolt',1,'empty-target'),emptyB=setup('bolt',1,'empty-target',true)
  try{
    emptyA.g.action('primary');emptyB.g.action('primary');emptyB.sample();assert.deepEqual(state(emptyA),state(emptyB))
    assert.equal(emptyB.events.length,1);assert.equal(emptyB.g.links.length,0)
    assert.equal(emptyB.view.inspect().counts.links,0);assert.equal(emptyB.g.book.progress('bolt').earned,0)
  }finally{emptyA.dispose();emptyB.dispose()}
  for(const [kind,condition] of [['ice','empty-mana'],['ward','cooldown']]){
    const a=setup(kind,1,condition),b=setup(kind,1,condition,true)
    try{
      a.g.action('primary');b.g.action('primary');b.sample();assert.deepEqual(state(a),state(b))
      assert.equal(b.events.length,0);const report=b.view.inspect();assert.equal(report.counts.charges,0);assert.equal(report.counts.waves+report.counts.bursts+report.counts.links+report.counts.wards,0)
    }finally{a.dispose();b.dispose()}
  }
  const b=setup('bolt',3,'ok',true)
  try{
    const {g,view,world}=b
    assert.equal(view.release({kind:'ice',n:8,at:g.p},g.p),false)
    assert.equal(view.release({kind:'ward',n:26,at:g.mobs[0]},g.p),false)
    assert.equal(view.nova({kind:'gust',x:g.p.x,z:g.p.z,radius:10}),false)
    // Exact chain links from the existing host, independent of presentation.
    g.p.mana=100
    for(let tick=1;tick<=52;tick++)g.tick(fixedStep,{secondary:true})
    b.sample()
    const prior=view.inspect().links
    assert.equal(prior.length,4)
    assert.deepEqual(prior.map(x=>x.targetId),g.links.map(x=>x.targetId))
    for(let i=1;i<prior.length;i++)assert.deepEqual(prior[i].from,[g.links[i].origin.x,g.links[i].origin.y,g.links[i].origin.z])
    view.rebaseZ(-40);world.rebase({x:0,y:0,z:-40})
    assert.deepEqual(view.inspect().links.map(x=>x.to[2]),prior.map(x=>x.to[2]-40))
    view.reset()
    assert.equal(world.stats.effects,0);assert.equal(world.stats.particles,0)
  }finally{b.dispose()}
})


test('actual Ward intercept and reflected terminal contact are adopted without changing projectile owner or health',()=>{
  for(const rank of [1,3]){
    const a=setup('ward',rank),b=setup('ward',rank,'ok',true)
    try{
      for(const {g} of [a,b]){
        g.field={height:()=>0}
        g.mobs=[g.enemy('arauto',0,-5,1)];g.mobs[0].hp=g.mobs[0].max=200
        Object.assign(g.p,{x:0,z:0,y:0,yaw:0,pitch:0,mana:100})
        g.action('primary')
        g.shoot(g.mobs[0],g.p,'enemy',10)
        g.projectiles(.6)
      }
      b.sample()
      assert.deepEqual(state(a),state(b))
      assert.equal(b.g.p.hp,b.g.p.max)
      assert.equal(b.g.shots.length,rank===3?1:0)
      assert.equal(b.view.inspect().counts.contacts,rank===3?2:1)
      const groundBefore=b.view.inspect().contactGrounds
      assert.equal(groundBefore.length,rank===3?2:1)
      b.view.rebaseZ(-40);b.world.rebase({x:0,y:0,z:-40})
      assert.deepEqual(b.view.inspect().contactGrounds,groundBefore.map(p=>({...p,z:p.z-40})))
      // Restore coordinate basis before continuing the existing physics proof.
      b.view.rebaseZ(40);b.world.rebase({x:0,y:0,z:40})
      if(rank===3){
        assert.equal(b.g.shots[0].from,b.g.p)
        a.g.projectiles(.3);b.g.projectiles(.3);b.sample()
        assert.deepEqual(state(a),state(b))
        assert.equal(b.g.shots.length,0)
        assert.equal(b.view.inspect().counts.contacts,3)
      }
      assert.equal(b.view.inspect().counts.rejected,0)
    }finally{a.dispose();b.dispose()}
  }
})


test('earned rank-release receipts use the same factory exactly once, without paid damage clock or cross-family reset',()=>{
  for(const kind of ['ice','bolt','ward']){
    const a=setup(kind,2),b=setup(kind,2,'ok',true)
    try{
      for(const {g} of [a,b]){
        g.equip('sword')
        g.rankReleases.set(kind,2) // existing granted rank, no extra purchase
        assert.equal(g.releaseRank(kind,2),true)
        assert.equal(g.releaseRank(kind,2),false)
      }
      b.sample()
      assert.deepEqual(state(a),state(b))
      assert.equal(b.g.data.spells,0);assert.equal(b.g.p.mana,100)
      assert.equal(b.g.p.equipped,'sword')
      assert.equal(b.view.inspect().counts.charges,1)
      if(kind==='ice')assert.equal(b.view.inspect().counts.waves,1)
      if(kind==='bolt')assert.equal(b.view.inspect().counts.links,4)
      if(kind==='ward'){
        assert.equal(b.view.inspect().counts.wards,1)
        assert.equal(b.g.p.wardBonus,true)
        b.g.time=b.g.p.wardUntil+fixedStep;b.sample()
        assert.equal(b.view.inspect().ward,0)
      }
      const sentinel=b.world.play(elementalRecipes.burst.ice,{position:{x:0,y:0,z:0}})
      assert.ok(sentinel)
      b.view.reset()
      assert.ok(b.world.inspect(sentinel),'reset must not release another family handle')
      assert.equal(b.world.stats.effects,1)
    }finally{a.dispose();b.dispose()}
  }
})


test('accepted explicit metadata admits correct family and rejects wrong/invalid family without side effects',()=>{
  const b=setup('ice',3,'ok',true)
  try{
    const {g,view}=b,p=g.p
    const good=Object.freeze({kind:'ice',rank:3,sublevel:2,heavy:true,source:'earned'})
    const wrong=Object.freeze({...good,kind:'ward'})
    assert.equal(view.nova({x:p.x,z:p.z,radius:13,presentation:wrong}),false)
    assert.equal(view.release({at:p,kind:'ice',n:36,presentation:{...good,rank:9}},p),false)
    assert.equal(view.inspect().counts.waves+view.inspect().counts.bursts,0)
    assert.equal(view.nova({x:p.x,z:p.z,radius:13,presentation:good}),true)
    assert.equal(view.release({at:p,kind:'ice',n:36,presentation:good},p),true)
    assert.equal(view.inspect().counts.waves,1)
    assert.equal(view.inspect().counts.bursts,1)
  }finally{b.dispose()}
})
