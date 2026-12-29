import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '@travessia/engine/three'
import {spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {blank,makeWorld,simulate,studioSpec,physicalTerrainExtent,movementProfile} from '../studio/world.js'
import {studioMotion} from '../studio/player-motion.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {createStudioPlayerSceneBinding,createStudioPlayerViewBinding} from '../studio/player-scene-binding.js'
const dt=1/60,entity=(id,kind,x,z,extra={})=>({id,kind,x,z,y:0,scale:1,yaw:0,solid:true,...extra})
const makeDoc=()=>({...blank(),entities:[entity(1,'block',0,5.4,{dynamic:true}),entity(2,'platform',-2,2,{yaw:38})]})
function fixture(extracted){
 const doc=makeDoc(),terrain=makeWorld(doc),sim=simulate(doc,terrain),field=terrain.field,body=spawnCharacter(studioSpec,{x:0,z:7,yaw:0}),motion=studioMotion(movementProfile('action'))
 let binding,physics,interactions
 if(extracted){binding=createStudioPlayerSceneBinding({sim,field,document:doc});physics=binding.physics;interactions=binding.attachInteractions(()=>body)}
 else{physics=characterController(studioSpec,field,{extent:physicalTerrainExtent(doc),splitSupport:false});physics.sync(sim.colliders());interactions=studioInteractions(sim,{actor:()=>({x:body.x,y:field.height(body.x,body.z)+body.y+.9,z:body.z,yaw:body.yaw}),clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,canReach:()=>body.grounded===true&&Math.abs(body.y)<=.45})}
 function step(input,use,dash){binding?.assertResident(sim,field);physics.sync(sim.colliders());let support;if(dash)motion.request(dash);motion.step(body,dt,input,field,physics,sim.push,undefined,n=>{support=n});interactions.step(use);sim.step(dt);return {body:{...body},support,positions:sim.positions(),motion:motion.stats,interaction:interactions.status}}
 return {doc,field,sim,body,physics,binding,interactions,step,dispose(){if(binding){binding.releasePhysics();binding.releaseInteractions()}else{physics.dispose();interactions.dispose()}sim.dispose()}}
}
test('private visit binding has exact native legacy movement, support, E push and dash/jump receipts against direct former wiring',()=>{
 const a=fixture(false),b=fixture(true),body=b.body,items=body.items,authored=JSON.stringify(b.doc);let accepted=0,air=false,dash=0
 try{for(let i=0;i<220;i++){const input=i>=45&&i<80?{z:1}:i===130?{jump:true}:i>=170&&i<185?{x:1,fast:true}:{},use=i===5||i===30,d=i===100?[1,0]:null,baseline=a.step(input,use,d),candidate=b.step(input,use,d);assert.deepEqual(candidate,baseline,'native tick '+i);accepted=Math.max(accepted,candidate.interaction.committed);air||=!candidate.body.grounded;dash=Math.max(dash,candidate.motion.dashCount);assert.equal(b.body,body);assert.equal(b.body.items,items)}
 assert.ok(accepted>0,'actual E push must commit');assert.ok(air&&dash>0,'actual jump and dash must execute');assert.equal(JSON.stringify(b.doc),authored)
 }finally{a.dispose();b.dispose()}
})
test('borrowed native terrain/physics survives binding release, stale sim/field and duplicate interaction attachment fail closed',()=>{
 const doc=makeDoc(),terrain=makeWorld(doc),sim=simulate(doc,terrain),field=terrain.field,physics=characterController(studioSpec,field,{extent:physicalTerrainExtent(doc),splitSupport:false}),residency={ready:()=>true},body=spawnCharacter(studioSpec,{x:0,z:7,yaw:0})
 const binding=createStudioPlayerSceneBinding({sim,field,document:doc,sectors:{physics,residency}});assert.equal(binding.physics,physics);assert.equal(binding.residency,residency);assert.equal(binding.field,field);assert.equal(binding.sim,sim);binding.attachInteractions(()=>body);assert.throws(()=>binding.attachInteractions(()=>body),/indisponível/);assert.throws(()=>binding.assertResident({},field),/não residente/);assert.throws(()=>binding.assertResident(sim,{}),/não residente/)
 binding.releasePhysics();binding.releasePhysics();binding.releaseInteractions();binding.releaseInteractions();assert.throws(()=>binding.assertResident(sim,field),/não residente/);assert.throws(()=>binding.attachInteractions(()=>body),/indisponível/)
 physics.step(body,dt,{dx:0,dz:0});assert.equal(body.grounded,true);assert.equal(binding.interactions,undefined);physics.dispose();sim.dispose()
})
test('owned physics release closes native queries and fresh scene visit receives independent interaction state',()=>{
 const a=fixture(true);a.step({},false);a.step({},true);const previous=a.interactions.status.committed;assert.ok(previous>=0);const {binding,body}=a;binding.releasePhysics();assert.equal(binding.physics.clearSegment({x:0,y:1,z:7},{x:0,y:1,z:6}),false);binding.releaseInteractions();assert.equal(binding.interactions,undefined);a.dispose();const b=fixture(true);try{assert.notEqual(b.body,body);assert.notEqual(b.binding,binding);assert.equal(b.interactions.status.committed,0);assert.equal(b.body.z,7)}finally{b.dispose()}
})
test('presentation scene binding keeps the exact prior floor predicate on native supports and root height',()=>{
 const doc=makeDoc(),terrain=makeWorld(doc),sim=simulate(doc,terrain),root=new Group();root.position.y=1
 const binding=createStudioPlayerViewBinding(terrain.field,root),supports=sim.colliders();binding.supports=supports
 const expected=(x,z)=>{let y=terrain.field.height(x,z);for(const o of supports){const dx=x-o.x,dz=z-o.z,c=Math.cos(o.yaw||0),s=Math.sin(o.yaw||0),inside=!o.halfX?Math.hypot(dx,dz)<o.r:Math.abs(dx*c-dz*s)<=o.halfX&&Math.abs(dx*s+dz*c)<=o.halfZ;if(o.walkable&&o.top<=root.position.y+.025&&inside)y=Math.max(y,o.top)}return y}
 for(const elevation of [1,0,-.5]){root.position.y=elevation;for(let x=-4;x<2;x+=.25)for(let z=0;z<8;z+=.25)assert.equal(binding.floor(x,z),expected(x,z))}
 assert.equal(binding.field,terrain.field);assert.equal(binding.supports,supports);sim.dispose()
})
