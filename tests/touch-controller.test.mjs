import test from 'node:test'
import assert from 'node:assert/strict'
import {createTouchState,mergeTouchController,touchAvailable} from '../engine/src/touch-controller.js'
import {createControlSession} from '../engine/src/keyboard-input.js'
const buttons=[{button:0,label:'Jump',mode:'edge'},{button:4,label:'Charge',mode:'hold'},{button:7,label:'Attack',mode:'edge'}]
test('automatic touch detection, explicit override and desktop keyboard/mouse compatibility',()=>{
  const p={search:'?mobile=1',pointers:function(){},maxTouchPoints:2,coarse:false,noHover:false}
  assert.equal(touchAvailable(p),true)
  assert.equal(touchAvailable({...p,search:''}),false) // hybrid laptop
  assert.equal(touchAvailable({...p,search:'',coarse:true}),true) // phone
  assert.equal(touchAvailable({...p,search:'',noHover:true}),true) // touch-only fallback
  assert.equal(touchAvailable({...p,search:'?mobile=0',coarse:true,noHover:true}),false)
  assert.equal(touchAvailable({...p,maxTouchPoints:0}),false)
  assert.equal(touchAvailable({...p,pointers:null}),false)
  assert.equal(touchAvailable({...p,maxTouchPoints:0,coarse:true}),true)
})
test('actual independent pointer IDs produce bounded relative movement and look, and cannot replace existing ownership',()=>{
  const look=[],s=createTouchState({buttons,rotate:(...a)=>look.push(a)})
  assert.equal(s.begin(1,'move',0,0),false)
  s.setActive(true)
  assert.equal(s.begin(1,'move',0,0),true)
  assert.equal(s.begin(2,'look',200,160),true)
  assert.equal(s.begin(3,'move',0,0),false)
  assert.equal(s.begin(3,'look',0,0),false)
  s.move(1,48,-48);s.move(2,230,150)
  assert.ok(Math.abs(Math.hypot(s.x,s.z)-1)<1e-12)
  assert.deepEqual(look,[[.12,.04]])
  s.move(2,800,800);assert.equal(look.length,1)
  s.end(2);assert.ok(s.x>0&&s.z>0);s.end(1);assert.deepEqual([s.x,s.z],[0,0])
})
test('short action is consumed once, hold requires actual contact, cancel never emits stale edge',()=>{
  const s=createTouchState({buttons});s.setActive(true)
  s.begin(1,'button',0,0,0);s.end(1);s.sample();assert.equal(s.pressed(0),true)
  s.sample();assert.equal(s.pressed(0),false);assert.equal(s.down(0),false)
  s.begin(2,'button',0,0,4);s.end(2);s.sample();assert.equal(s.down(4),false)
  s.begin(3,'button',0,0,4);s.sample();assert.equal(s.down(4),true)
  s.sample();assert.equal(s.pressed(4),false)
  s.end(3,{cancelled:true});s.sample();assert.equal(s.down(4),false)
  s.begin(4,'button',0,0,7);s.end(4,{cancelled:true});s.sample();assert.equal(s.pressed(7),false)
})
test('suspension cancels every pointer and previous edges; old moves/releases cannot rearm a new visit',()=>{
  let turns=0;const s=createTouchState({buttons,rotate:()=>turns++});s.setActive(true)
  s.begin(1,'move',0,0);s.begin(2,'button',0,0,7);s.begin(3,'look',100,100)
  s.move(1,0,-40);s.setActive(false);s.sample();assert.deepEqual([s.x,s.z,s.down(7)],[0,0,false])
  s.setActive(true);assert.equal(s.move(1,0,-40),false);assert.equal(s.move(3,120,100),false)
  assert.equal(s.end(2),false);s.sample();assert.equal(s.pressed(7),false);assert.equal(turns,0)
  s.begin(4,'button',0,0,7);s.sample();assert.equal(s.pressed(7),true)
})
test('physical+touch use one semantic release gate and cannot duplicate edge or mask physical hold',()=>{
  const s=createTouchState({buttons});s.setActive(true)
  const physical={sample(){},x:0,z:0,look:0,tilt:0,held:new Set(),down(i){return this.held.has(i)}}
  assert.equal(mergeTouchController(physical,null),physical)
  const p=mergeTouchController(physical,s),session=createControlSession({padButtons:[0,4,7]})
  session.setActive(true);p.sample();assert.equal(session.gamepad(p).blocked,false)
  physical.held.add(7);p.sample();assert.equal(session.gamepad(p).pressed(7),true)
  s.begin(2,'button',0,0,7);p.sample();assert.equal(session.gamepad(p).pressed(7),false)
  physical.held.clear();p.sample();assert.equal(session.gamepad(p).down(7),true)
  s.end(2);p.sample();assert.equal(session.gamepad(p).down(7),false)
  session.suspend();s.setActive(false);s.setActive(true)
  physical.x=-1;s.begin(3,'move',0,0);s.move(3,48,0)
  session.setActive(true);p.sample();assert.equal(p.x,0);assert.equal(session.gamepad(p).blocked,true)
  physical.x=0;s.end(3);p.sample();assert.equal(session.gamepad(p).blocked,false)
})
test('profile validation rejects duplicated button or unsupported semantics',()=>{
  assert.throws(()=>createTouchState({buttons:[buttons[0],buttons[0]]}))
  assert.throws(()=>createTouchState({buttons:[{button:0,label:'X',mode:'launch-script'}]}))
})
