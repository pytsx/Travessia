import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '@travessia/engine'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {validateRigidProperties,compileRigidProperties,withRigidProperty} from '../studio/rigid-properties.js'
const actor=(extra={})=>({id:1,kind:'block',solid:true,dynamic:true,x:0,y:0,z:0,scale:1,yaw:0,...extra})
const profile=(extra={})=>actor({rigidProperties:{version:1,...extra}})
const field=()=>terrainGrid(16,32,()=>0)
const definition=(e,extra={})=>({id:e.id,shape:e.kind==='ball'?'ball':'box',x:e.x,y:e.y,z:e.z,height:e.scale,r:e.scale/2,halfX:e.scale/2,halfZ:e.scale/2,dynamic:e.kind==='ball'||e.dynamic===true,solid:e.solid,mass:e.kind==='block'?e.scale**3:1,...extra,...compileRigidProperties(e)})
const world=()=>rigidWorld(field(),{extent:16})
const close=(a,b,tol=1e-4)=>assert.ok(Math.abs(a-b)<tol,`${a} not near ${b}`)
test('legacy authored inputs unchanged and partial overrides roundtrip without materializing defaults',()=>{
 const e=actor({scale:2}),before=structuredClone(e)
 assert.equal(validateRigidProperties(e),undefined);assert.deepEqual(compileRigidProperties(e),{});assert.deepEqual(e,before)
 const next=withRigidProperty(withRigidProperty(e,'friction',0),'mass',12)
 assert.deepEqual(compileRigidProperties(JSON.parse(JSON.stringify(next))),{mass:12,friction:0})
 assert.deepEqual(withRigidProperty(withRigidProperty(next,'friction',null),'mass',null),e)
 assert.deepEqual(e,before)
})
test('invalid property proposals are atomic; static mass and nonsolid collisions are rejected rather than ignored',()=>{
 const e=profile({mass:2,friction:.5}),before=structuredClone(e)
 for(const [key,value] of [['mass',0],['mass',101],['mass',Infinity],['friction',-.1],['friction',1.1],['friction','0.2'],['restitution',NaN],['yaw',0]])assert.throws(()=>withRigidProperty(e,key,value))
 for(const invalid of [actor({rigidProperties:null}),profile({}),actor({rigidProperties:{version:2,mass:2}}),profile({x:2}),actor({dynamic:false,rigidProperties:{version:1,mass:1}}),actor({solid:false,rigidProperties:{version:1,friction:.3}}),actor({kind:'actor',rigidProperties:{version:1,friction:.3}})])assert.throws(()=>validateRigidProperties(invalid))
 assert.deepEqual(compileRigidProperties(actor({dynamic:false,rigidProperties:{version:1,friction:.7,restitution:.1}})),{friction:.7,restitution:.1})
 assert.deepEqual(e,before)
})
test('real Rapier receives unchanged legacy mass and different authored dynamic mass under same impulse',()=>{
 const run=e=>{const w=world();try{w.add(definition(e));const p=w.predictImpulseState(e.id,3,0);assert.equal(w.impulse(e.id,3,0),true);const current=w.capture(e.id);close(current.linear.x,p.linear.x);for(let i=0;i<20;i++)w.step();return {initial:current.linear.x,x:w.pose(e.id).x}}finally{w.dispose()}}
 const a=run(actor()),b=run(profile({mass:3}));close(a.initial,3);close(b.initial,1);assert.ok(a.x>b.x);console.log('Native rigid mass',a,b)
})
test('native friction changes actual block sliding, with same mass and impulse',()=>{
 const run=friction=>{const w=world();try{w.add(definition(profile({friction,mass:1})));for(let i=0;i<30;i++)w.step();w.impulse(1,5,0);for(let i=0;i<90;i++)w.step();return w.pose(1).x}finally{w.dispose()}}
 const a=run(0),b=run(1);assert.ok(a>b+.25);console.log('Native friction movement',a,b)
})
test('native restitution applies to TWO authored colliders, not zero-restitution terrain',()=>{
 const run=restitution=>{const w=world();try{const ball=profile({mass:1,friction:0,restitution});ball.kind='ball';w.add(definition(ball));const wall=actor({id:2,x:4,dynamic:false,rigidProperties:{version:1,friction:0,restitution}});w.add(definition(wall,{height:3}));for(let i=0;i<20;i++)w.step();w.impulse(1,10,0);let min=0,max=0;for(let i=0;i<100;i++){w.step();const p=w.capture(1);min=Math.min(min,p.linear.x);max=Math.max(max,p.translation.x)}return {min,max}}finally{w.dispose()}}
 const a=run(0),b=run(1);assert.ok(b.min<a.min-1);assert.ok(a.max>2&&b.max>2);console.log('Native collider restitution',a,b)
})

test('streamed native suspend and restore reuses the exact authored overrides in the sole solver',()=>{
 const w=rigidWorld(field(),{extent:16,streamedTerrain:true});const e=profile({mass:4,friction:.2,restitution:.8});const d=definition(e)
 try{w.add(d);w.impulse(1,4,0);w.step();const state=w.capture(1);assert.equal(w.removeDynamic(1),true);assert.equal(w.capture(1),null)
  w.add({...definition(JSON.parse(JSON.stringify(e))),state});const after=w.capture(1);close(after.linear.x,state.linear.x);close(after.translation.x,state.translation.x);const next=w.predictImpulseState(1,4,0);close(next.linear.x,after.linear.x+1);assert.equal(w.size,1)
 }finally{w.dispose()}
})
