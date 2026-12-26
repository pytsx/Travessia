import test from 'node:test'
import assert from 'node:assert/strict'
import {bodyContact,postureController,posturePresentation} from '../engine/src/posture-controller.js'
import {periodicEffects} from '../engine/src/periodic-effects.js'
const profile={range:3,halfAngle:Math.PI/2,memory:2,patrolSeconds:10,seatSeconds:6,alertSeconds:.2,attackSeconds:.6,attackMarker:.3,recoverySeconds:.4}
const a={x:0,z:0,yaw:0,r:.43},near={x:0,z:-2,r:.38},far={x:0,z:-10,r:.38},clear=()=>true
const opts={clear}
test('short vision patrol and seated contact only; vertical and horizontal contact exact',()=>{
 const c=postureController(profile);assert.equal(c.update(0,a,far,opts).state,'patrol');assert.equal(c.update(1,a,near,{clear:()=>false}).state,'patrol');assert.equal(c.update(2,a,near,opts).state,'alert');assert.equal(c.update(2.21,a,near,opts).state,'chase')
 const s=postureController(profile,{initial:'seated'});assert.equal(s.update(1,a,near,opts).state,'seated');assert.equal(s.update(2,a,near,{...opts,contact:true}).state,'alert');assert.equal(bodyContact(a,{...near,z:-.8},{baseA:0,baseB:0,heightA:.8,heightB:1.7}),true);assert.equal(bodyContact(a,{...near,z:-.8},{baseA:0,baseB:1,heightA:.8,heightB:1.7}),false);assert.equal(bodyContact(a,{...near,z:-.82},{baseA:0,baseB:0,heightA:.8,heightB:1.7}),false)
})
test('attack marker exactly once; interrupted action never emits a delayed hit',()=>{
 const c=postureController(profile);c.update(0,a,near,opts);c.update(.21,a,near,opts);assert.equal(c.update(.3,a,near,{...opts,canAttack:true}).state,'attack');assert.equal(c.update(.59,a,near,opts).marker,null);assert.equal(c.update(.61,a,near,opts).marker.serial,1);assert.equal(c.update(.7,a,near,opts).marker,null);assert.equal(c.update(.91,a,near,opts).state,'recover');
 const d=postureController(profile);d.update(0,a,near,opts);d.update(.21,a,near,opts);d.update(.3,a,near,{...opts,canAttack:true});assert.equal(d.update(.4,a,near,{...opts,interrupted:true}).state,'recover');assert.equal(d.update(.7,a,near,opts).marker,null)
})
test('provider receives state and distance only, cannot issue simulation intents',()=>{const seen=[];const motion=posturePresentation({create:()=>({sample:f=>seen.push(f)})},{});motion.sample({state:'patrol',elapsed:1},{dt:.2,speed:2});motion.sample({state:'patrol',elapsed:1.2},{dt:.2,speed:2});motion.sample({state:'chase',elapsed:0},{dt:.1,speed:3});assert.deepEqual(seen.map(x=>x.distance),[.4,.8,.30000000000000004]);assert.equal(seen[2].state,'chase')})
test('periodic damage only after accepted hit, spaced, bounded, refresh not stack; death clears',()=>{
 const ticks=[],p={hp:100},s={};const effects=periodicEffects({poison:{interval:1,duration:3,amount:2}},{apply:e=>{ticks.push(e.time);e.target.hp-=e.amount}});
 assert.equal(effects.start('poison',p,s,0),false);effects.tick(1);assert.deepEqual(ticks,[]);assert.equal(effects.start('poison',p,s,1,{acceptedDamage:true}),true);effects.tick(1.5);assert.equal(p.hp,100);effects.tick(2);assert.equal(p.hp,98);effects.start('poison',p,s,2.2,{acceptedDamage:true});effects.tick(3.2);effects.tick(5.2);assert.deepEqual(ticks,[2,3.2,4.2,5.2]);assert.equal(p.hp,92);assert.equal(effects.active(p,'poison'),false);effects.start('poison',p,s,6,{acceptedDamage:true});p.hp=0;effects.tick(7);assert.equal(ticks.length,4)
})
