import test from 'node:test'
import assert from 'node:assert/strict'
import {createControlSession,validatedPreferences,storedPreferences,preferenceRecord,booleanPreference,applyBooleanPreference,controller} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'
const e=(code,timeStamp=0,extra={})=>({code,timeStamp,isTrusted:true,...extra})
const make=()=>createControlSession({bindings:{KeyW:'forward',KeyS:'back',KeyD:'right',KeyA:'left',KeyE:'use',Space:'jump',ShiftLeft:'run',ShiftRight:'run'},doubleTap:gameSpec.input.doubleTap,padButtons:[0,2,4,7]})
test('semantic active input preserves directional double tap, repeat and multi-key action semantics',()=>{
 const c=make();c.setActive(true)
 assert.deepEqual(c.keyDown(e('KeyW',1)),{accepted:true,first:true,action:'forward',gesture:null});assert.ok(c.down('forward'))
 assert.equal(c.keyDown(e('KeyW',30,{repeat:true})).first,false);c.keyUp(e('KeyW',65))
 assert.deepEqual(c.keyDown(e('KeyW',251)).gesture,{action:'dash',direction:[0,1]});c.keyUp(e('KeyW',260))
 c.keyDown(e('ShiftLeft'));c.keyDown(e('ShiftRight'));assert.ok(c.down('run'));c.keyUp(e('ShiftLeft'));assert.ok(c.down('run'));c.keyUp(e('ShiftRight'));assert.equal(c.down('run'),false)
 assert.deepEqual(c.keyDown(e('KeyW',300,{ctrlKey:true})),{reserved:true,accepted:false});assert.equal(c.down('forward'),false)
})
test('modal/pause holds physical key and pointer until released; focus loss rejects orphan OS repeat',()=>{
 const c=make();c.setActive(true);c.keyDown(e('KeyW'));c.pointerDown(2);c.suspend();assert.ok(c.keyLatched('KeyW')&&c.pointerLatched(2));assert.equal(c.down('forward'),false)
 c.blockKey(e('Space'),true);c.setActive(true);assert.equal(c.keyDown(e('KeyW',3,{repeat:true})).accepted,false);assert.equal(c.keyDown(e('Space')).accepted,false);assert.equal(c.pointerDown(2),false)
 c.keyUp(e('KeyW'));c.pointerUp(2);assert.ok(c.keyDown(e('KeyW',30)).first);assert.ok(c.pointerDown(2));c.focusLost();c.setActive(true)
 assert.equal(c.keyDown(e('KeyW',40,{repeat:true})).accepted,false);c.keyUp(e('KeyW'));assert.ok(c.keyDown(e('KeyW',50)).accepted)
})
test('capture distinguishes actual loss from intentional release and unsupported/foreign lock',()=>{
 const c=make();assert.equal(c.pointerLock(false),'none');assert.equal(c.pointerLock(true,false),'reject');assert.equal(c.pointerLock(false),'none')
 assert.equal(c.pointerLock(true,true),'acquired');assert.equal(c.pointerLock(false),'lost');assert.equal(c.pointerLock(false),'none')
 c.pointerLock(true);c.releasePointer();assert.equal(c.pointerLock(false),'none')
})
test('pad neutral gate suppresses movement, held buttons and edge actions across a modal',()=>{
 const c=make(),pressed=new Set(),pad={x:0,z:0,look:0,tilt:0,down:i=>pressed.has(i),pressed:i=>pressed.has(i)}
 c.setActive(true);assert.equal(c.gamepad(pad).blocked,false)
 pad.z=.8;pressed.add(7);assert.equal(c.gamepad(pad).z,.8);assert.ok(c.gamepad(pad).pressed(7))
 c.suspend();c.setActive(true);let f=c.gamepad(pad);assert.deepEqual([f.blocked,f.z,f.down(7),f.pressed(7)],[true,0,false,false])
 pressed.clear();assert.ok(c.gamepad(pad).blocked);pad.z=0;pad.look=.4;assert.ok(c.gamepad(pad).blocked);pad.look=0;assert.equal(c.gamepad(pad).blocked,false)
 pressed.add(2);assert.ok(c.gamepad(pad).pressed(2))
})
test('validated local preference values retain explicit false and reject damaged numbers without hardware rewriting intent',()=>{
 const defaults={motion:true,postprocessing:true,vol:.78,quality:1},ranges={vol:{min:0,max:1},quality:{min:0,max:2,integer:true}}
 assert.deepEqual(validatedPreferences(defaults,{motion:false,postprocessing:false,vol:9,quality:1.5},ranges),{motion:false,postprocessing:false,vol:.78,quality:1})
 const saved=storedPreferences({getItem:()=>JSON.stringify({postprocessing:false,vol:.3})},'existing',defaults,ranges);assert.equal(saved.postprocessing,false);assert.equal(saved.vol,.3)
 assert.equal(applyBooleanPreference(saved,'postprocessing',true,()=>false),false);assert.equal(saved.postprocessing,true);assert.equal(booleanPreference(JSON.parse(JSON.stringify(saved)),'postprocessing'),true)
 assert.deepEqual(storedPreferences({getItem(){throw Error('blocked')}},'existing',defaults,ranges),defaults)
 assert.deepEqual(preferenceRecord({futureOption:'old',vol:99},defaults),{futureOption:'old',...defaults})
})
