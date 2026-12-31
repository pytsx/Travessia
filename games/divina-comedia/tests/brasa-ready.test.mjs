import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {sampleBrasaReady,brasaReadyGain,brasaReadySource,brasaReleaseSource,recordBrasaRelease} from '../src/brasa-ready-state.js'
import {brasaGameplayInteraction,brasaReadyInteraction} from '../src/spell-presentation.js'
import {handInteractionPhase} from '@travessia/engine/spell-hands'
import {brasaReadyOrb} from '../src/brasa-ready-orb.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
test('Brasa invocation uses the native accepted ability clock and resource availability without mutation',()=>{
 const p={hp:100,mana:100,equipped:'fire',cast:0,wait:0},game={p,time:0,book:{rank:()=>1,remaining:()=>0}}
 const original=JSON.stringify(p);assert.equal(sampleBrasaReady(game),0);game.time=.12;assert.ok(sampleBrasaReady(game)>0&&brasaReadyGain(p)<1)
 game.time=.25;assert.equal(sampleBrasaReady(game),1);assert.equal(JSON.stringify(p),original)
 p.wait=.4;assert.equal(sampleBrasaReady(game),0);p.wait=0;game.time=.8;assert.equal(sampleBrasaReady(game),0);game.time=1.1;assert.equal(sampleBrasaReady(game),1)
 p.mana=0;assert.equal(sampleBrasaReady(game),0);p.mana=100;p.equipped='sword';assert.equal(sampleBrasaReady(game),0)
 const ready=handInteractionPhase({readyHandInteraction:brasaReadyInteraction,readyHandGain:.6,magic:true})
 assert.deepEqual(ready.profile.activeHands,['r']);assert.equal(ready.gain,.6)
 assert.deepEqual(brasaGameplayInteraction('fire',1,'tap').activeHands,['r'])
 assert.deepEqual(brasaGameplayInteraction('fire',1,'hold').activeHands,['r','l'])
})
test('same bounded 3D slot transfers to actual paid shot, re-invokes separately, cancellation and disposal',()=>{
 const world=new T.Group(),overlay=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight(),orb=brasaReadyOrb(world,overlay,light,eyeLight,{capacity:2}),cam=new T.PerspectiveCamera(70,1,.01,100)
 const socket=new T.Object3D();socket.position.set(.2,-.2,-.5);socket.updateMatrixWorld(true);cam.updateMatrixWorld(true)
 const p={hp:100,mana:100,equipped:'fire',cast:0,wait:0},g={p,time:0,shots:[],book:{rank:()=>1,remaining:()=>0}};sampleBrasaReady(g);orb.begin(g);assert.equal(orb.palm({socket,camera:cam,worldCamera:cam,gain:.5,source:brasaReadySource(p),t:0}),true);const held=orb.held;assert.ok(light.intensity>0)
 const shot={kind:'fire',from:p,practiceToken:{},life:3.49};g.shots.push(shot);assert.equal(recordBrasaRelease(g,shot),true);assert.equal(recordBrasaRelease(g,shot),false);orb.begin(g);assert.equal(orb.held,null)
 const at=v(0,0,-2);assert.ok(orb.sample(shot,at,0));assert.deepEqual(orb.inspect(shot).center,held.center);assert.equal(orb.inspect(shot).serial,held.serial)
 shot.life-=.15;orb.sample(shot,v(0,0,-3),.15);assert.deepEqual(orb.inspect(shot).center,[0,0,-3])
 orb.palm({socket,camera:cam,worldCamera:cam,gain:1,source:brasaReadySource(p),t:.2});assert.notEqual(orb.held.serial,held.serial);assert.equal(orb.count,2)
 orb.hide();assert.equal(orb.count,1);assert.equal(light.intensity,0);g.shots=[];orb.begin(g);assert.equal(orb.count,0)
 orb.dispose();assert.equal(world.children.length,0);assert.equal(overlay.children.length,0)
})

test('real rank 1 and 3 paid rapid casts own distinct source serials without changing combat or restarting an old flight',async()=>{
 for(const rank of [1,3]){
  const games=await Promise.all([0,1].map(async()=>{
   const g=new Game({...fresh('Brasa rapid',true),seeds:{0:234890},gifts:{ranks:{fire:rank}}})
   g.obstacles=[];g.friends=[];g.mobs=[];g.p.pitch=.2;g.mode='play';assert(g.equip('fire'));await g.prepareMotion();return g
  }))
  const [g,control]=games,world=new T.Group(),overlay=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight(),orb=brasaReadyOrb(world,overlay,light,eyeLight),cam=new T.PerspectiveCamera(70,1,.01,100)
  const socket=new T.Object3D();socket.position.set(.2,-.2,-.5);socket.updateMatrixWorld(true);cam.updateMatrixWorld(true)
  const draw=()=>{const gain=sampleBrasaReady(g);orb.begin(g);orb.palm({socket,camera:cam,worldCamera:cam,gain,source:brasaReadySource(g.p),t:g.time});for(const s of g.shots)orb.sample(s,v(s.x,s.y,s.z),g.time);return gain}
  const step=()=>{for(const game of games)game.tick(1/60,{})}
  const cast=()=>{for(const game of games)game.action('primary')}
  const gameplay=game=>({mana:game.p.mana,wait:game.p.wait,spells:game.data.spells,remaining:game.book.remaining('fire',game.time),shots:game.shots.map(s=>[s.x,s.y,s.z,s.life,s.damage,s.rank,s.heavy])})
  try{
   assert.equal(draw(),0);assert.equal(light.intensity,0)
   for(let i=0;i<16;i++){step();draw()}
   const held=orb.held;assert.equal(held.gain,1);assert.equal(light.intensity,6.5)
   cast();draw();const first=g.shots[0];assert.equal(orb.inspect(first).serial,held.serial);assert.deepEqual(orb.inspect(first).center,held.center)
   const reserved=brasaReadySource(g.p);assert.notEqual(reserved.serial,held.serial)
   cast();assert.equal(g.data.spells,1);assert.equal(brasaReadySource(g.p),reserved) // rejected input cannot rotate source
   for(let i=0;i<100&&(g.book.remaining('fire',g.time)||g.p.wait>0);i++){step();draw()}
   assert.equal(orb.held,null);assert.equal(light.intensity,0);if(rank===3)assert.ok(g.p.cast>0,'native rank 3 accepts before .33 s cast pose ends')
   cast();const second=g.shots.at(-1);assert.equal(g.data.spells,2);assert.equal(brasaReleaseSource(second).source,reserved)
   assert.equal(draw(),0);assert.equal(orb.inspect(second).serial,reserved.serial);assert.deepEqual(orb.inspect(second).center,[second.x,second.y,second.z])
   assert.equal(orb.count,2);assert.deepEqual(gameplay(g),gameplay(control))
   // Wait up to the next paid input without a presentation frame. The
   // previous source may already be flying well past the palm; don't
   // recreate its old invocation. The next flight owns a fresh logical ID.
   const next=brasaReadySource(g.p)
   for(let i=0;i<100&&(g.book.remaining('fire',g.time)||g.p.wait>0);i++)step()
   cast();const third=g.shots.at(-1);assert.equal(g.data.spells,3);assert.equal(brasaReleaseSource(third).source,next)
   for(let i=0;i<7;i++)step()
   draw();assert.equal(orb.inspect(third).serial,next.serial);assert.deepEqual(orb.inspect(third).center,[third.x,third.y,third.z])
   assert.deepEqual(gameplay(g),gameplay(control));assert.equal(light.intensity,0)
   // Render reconstruction never recreates earlier cores from the receipts.
   orb.reset();draw();assert.equal(orb.inspect(first),null);assert.equal(orb.inspect(second),null);assert.equal(orb.inspect(third),null)
   assert.equal(brasaReleaseSource({kind:'fire',from:g.p,practiceToken:{}}),null)
   assert.equal(recordBrasaRelease(g,{kind:'fire',from:g.p,practiceToken:{},rankBonus:true}),false)
   const save=structuredClone(g.data);assert.equal(JSON.stringify(save).includes('sourceSerial'),false)
   const reloaded=new Game(save);assert.equal(brasaReadySource(reloaded.p),null);assert.equal(reloaded.shots.length,0);reloaded.disposeForestVisit();reloaded.disposeMotion()
  }finally{orb.dispose();for(const game of games){game.disposeMotion();game.disposeForestVisit()}}
 }
})

test('an exact paid source observed several steps late follows its actual current flight, not the historic palm',()=>{
 const world=new T.Group(),overlay=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight(),orb=brasaReadyOrb(world,overlay,light,eyeLight),cam=new T.PerspectiveCamera(70,1,.01,100)
 const p={hp:100,mana:100,equipped:'fire',cast:0,wait:0},g={p,time:0,shots:[],book:{rank:()=>1,remaining:()=>0}},socket=new T.Object3D()
 socket.updateMatrixWorld(true);cam.updateMatrixWorld(true);sampleBrasaReady(g);orb.begin(g);g.time=.25;sampleBrasaReady(g);orb.palm({socket,camera:cam,worldCamera:cam,gain:1,source:brasaReadySource(p),t:g.time})
 const held=orb.held,shot={kind:'fire',from:p,practiceToken:{},life:3.5};recordBrasaRelease(g,shot);g.shots.push(shot)
 g.time+=.2;shot.life-=.2;orb.begin(g);const target=v(0,0,-4.6)
 orb.sample(shot,target,g.time);assert.equal(orb.inspect(shot).serial,held.serial);assert.deepEqual(orb.inspect(shot).center,[0,0,-4.6]);assert.equal(light.intensity,0)
 // A forged/earned/nonplayer shot has no recorded accepted source.
 const foreign={kind:'fire',from:p,practiceToken:{},rankBonus:true,life:3.5}
 g.shots.push(foreign);orb.begin(g);assert.equal(orb.inspect(foreign),null)
 orb.dispose();assert.equal(world.children.length,0);assert.equal(overlay.children.length,0)
})

test('two accepted taps between the same pair of render samples each retain their exact source',async()=>{
 const g=new Game({...fresh('Brasa skipped render',true),seeds:{0:234890},gifts:{ranks:{fire:3}}})
 g.obstacles=[];g.friends=[];g.mobs=[];g.p.pitch=.2;g.mode='play';assert(g.equip('fire'));await g.prepareMotion()
 const world=new T.Group(),overlay=new T.Group(),light=new T.PointLight(),eyeLight=new T.PointLight(),orb=brasaReadyOrb(world,overlay,light,eyeLight),cam=new T.PerspectiveCamera(70,1,.01,100),socket=new T.Object3D()
 socket.updateMatrixWorld(true);cam.updateMatrixWorld(true)
 const draw=()=>{const gain=sampleBrasaReady(g);orb.begin(g);orb.palm({socket,camera:cam,worldCamera:cam,gain,source:brasaReadySource(g.p),t:g.time});for(const s of g.shots)orb.sample(s,v(s.x,s.y,s.z),g.time)}
 try{
  draw();for(let i=0;i<16;i++){g.tick(1/60,{});draw()}
  const held=orb.held;g.action('primary');const first=g.shots[0],next=brasaReadySource(g.p)
  for(let i=0;i<100&&(g.book.remaining('fire',g.time)||g.p.wait>0);i++)g.tick(1/60,{})
  g.action('primary');const second=g.shots.at(-1)
  for(let i=0;i<7;i++)g.tick(1/60,{})
  assert.equal(g.data.spells,2);assert.equal(brasaReleaseSource(first).source.serial,held.serial);assert.equal(brasaReleaseSource(second).source,next)
  draw();assert.equal(orb.inspect(first).serial,held.serial);assert.equal(orb.inspect(second).serial,next.serial)
  assert.deepEqual(orb.inspect(first).center,[first.x,first.y,first.z]);assert.deepEqual(orb.inspect(second).center,[second.x,second.y,second.z])
  assert.equal(orb.count,2);assert.equal(light.intensity,0);assert.equal(world.children.length,2);assert.equal(overlay.children.length,0)
  const reserved=brasaReadySource(g.p)
  for(let i=0;i<100&&(g.book.remaining('fire',g.time)||g.p.wait>0);i++)g.tick(1/60,{})
  g.p.mana=0;g.action('primary');draw();assert.equal(g.data.spells,2);assert.equal(brasaReadySource(g.p),reserved);assert.equal(light.intensity,0);assert.equal(orb.held,null)
 }finally{orb.dispose();g.disposeMotion();g.disposeForestVisit()}
})
