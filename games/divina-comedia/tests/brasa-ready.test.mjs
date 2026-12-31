import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {sampleBrasaReady,brasaReadyGain} from '../src/brasa-ready-state.js'
import {brasaGameplayInteraction,brasaReadyInteraction} from '../src/spell-presentation.js'
import {handInteractionPhase} from '@travessia/engine/spell-hands'
import {brasaReadyOrb} from '../src/brasa-ready-orb.js'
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
 const p={},g={p,time:0,shots:[]};orb.begin(g);assert.equal(orb.palm({socket,camera:cam,worldCamera:cam,gain:.5,t:0}),true);const held=orb.held;assert.ok(light.intensity>0)
 const shot={kind:'fire',from:p,practiceToken:{},life:3.49};g.shots.push(shot);orb.begin(g);assert.equal(orb.held,null)
 const at=v(0,0,-2);assert.ok(orb.sample(shot,at,0));assert.deepEqual(orb.inspect(shot).center,held.center);assert.equal(orb.inspect(shot).serial,held.serial)
 shot.life-=.15;orb.sample(shot,v(0,0,-3),.15);assert.deepEqual(orb.inspect(shot).center,[0,0,-3])
 orb.palm({socket,camera:cam,worldCamera:cam,gain:1,t:.2});assert.notEqual(orb.held.serial,held.serial);assert.equal(orb.count,2)
 orb.hide();assert.equal(orb.count,1);assert.equal(light.intensity,0);g.shots=[];orb.begin(g);assert.equal(orb.count,0)
 orb.dispose();assert.equal(world.children.length,0);assert.equal(overlay.children.length,0)
})
