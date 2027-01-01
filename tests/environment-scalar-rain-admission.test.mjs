import test from 'node:test'
import assert from 'node:assert/strict'
import {environment} from '@travessia/engine'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {Voyage} from '../games/titanic/src/voyage.js'
import {blank,makeWorld} from '../studio/world.js'
import {environmentDefaults,studioSurfaceWeather} from '../studio/environment.js'
const dt=1/60,bad=[NaN,Infinity,-Infinity,-.01,1.01,null,'0.4']
const snapshot=e=>({time:e.time,wet:e.wet,objects:e.snapshot(),effects:structuredClone(e.effects)})
const dispose=(...games)=>{for(const g of games){g.disposeMotion();g.disposeForestVisit()}}
function deny(e){const before=snapshot(e);for(const rain of bad){assert.throws(()=>e.update(dt,rain),/rain/);assert.deepEqual(snapshot(e),before)}assert.throws(()=>e.update(0,NaN),/rain/);assert.deepEqual(snapshot(e),before)}
test('real native Divina and Titanic after storm/clear reject malformed scalar precipitation; receiver retry exactly matches continuous native state',async()=>{
 const data=()=>({...fresh('Scalar environmental admission'),origin:'fire',seeds:{0:1024,1:1025}}),a=new Game(data()),b=new Game(data()),c=new Voyage(true),d=new Voyage(true);let reopened
 try{
  for(const g of [a,b]){g.mode='play';await g.prepareMotion()}
  for(const g of [a,b,c,d])g.climate.set('storm')
  for(let i=0;i<360;i++)for(const g of [a,b,c,d])g.tick(dt,{})
  for(const g of [a,b,c,d])g.climate.set('clear')
  for(let i=0;i<180;i++)for(const g of [a,b,c,d])g.tick(dt,{})
  assert(a.environment.wet>.5&&c.environment.wet>.5)
  a.save();reopened=new Game(structuredClone(a.data));assert.equal(reopened.environment.wet,a.environment.wet)
  for(const g of [a,b]){g.changeCrate('ignite');assert.equal(g.crate.heat,1);g.environment.react({type:'step',at:{x:1,y:0,z:1}})}
  for(const g of [c,d])g.environment.react({type:'splash',at:{x:1,y:0,z:1}})
  for(const [g,control] of [[a,b],[c,d]]){
   const e=g.environment,r=control.environment;assert.deepEqual(snapshot(e),snapshot(r));deny(e)
   const rain=g.climate.state.rain;assert.equal(rain,0);e.update(dt,rain);r.update(dt,rain);assert.deepEqual(snapshot(e),snapshot(r));assert(Number.isFinite(e.wet))
  }
 }finally{dispose(a,b,...(reopened?[reopened]:[]));c.physics?.dispose?.();d.physics?.dispose?.()}
})
test('invalid scalar rain is refused before regional observation, including zero dt; valid and omitted rain retain regional fallback semantics',()=>{
 let observed=0;const a=environment({regional:{rainAt(){observed++;return undefined},moistureAt(){observed++;return NaN}}}),b=environment()
 for(const e of [a,b]){const item=e.register('wood',{x:1,z:2});e.react({type:'ignite',object:item});e.react({type:'step',at:{x:0,z:0}});e.update(.1,.3)}
 assert.deepEqual(snapshot(a),snapshot(b));const count=observed;deny(a);assert.equal(observed,count)
 a.update(.25);b.update(.25,0);assert.deepEqual(snapshot(a),snapshot(b));assert(observed>count)
})
test('Studio native scalar material receiver cannot publish NaN wetness after a malformed adapter observation (not a full host time rollback)',()=>{
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'storm',materialResponse:true}},w=makeWorld(doc),clock=studioSurfaceWeather(w.climate,true)
 for(let i=1;i<=360;i++)clock.advance(i*dt)
 const wet=clock.wet,nativeAdvance=w.climate.advance;assert(wet>.9)
 // Explicit upstream fault after valid native weather, not a spontaneous
 // climate state. The engine owns only receiver-level admission here.
 w.climate.advance=t=>({...nativeAdvance(t),rain:NaN})
 try{assert.throws(()=>clock.advance(361*dt),/rain/)}finally{w.climate.advance=nativeAdvance}
 assert.equal(clock.wet,wet);assert.equal(clock.checkpoint().materialWet,wet)
 clock.advance(362*dt);assert(Number.isFinite(clock.wet));assert(clock.wet>=wet)
})
