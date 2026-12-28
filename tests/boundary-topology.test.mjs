import test from 'node:test'
import assert from 'node:assert/strict'
import {boundaryTopologyProfile,createBoundaryTopology} from '@travessia/engine/boundary-topology'
import {createRiverLoop} from '@travessia/engine/river-loop'
import {relief} from '../games/divina-comedia/src/relevo.js'
const field={bounds:{x:20,z:20},height:(x,z)=>x*.01+z*.01}
const gate=(id,axis,side,center=1,halfWidth=3)=>({id,axis,side,center,halfWidth})
const pair=(a,b,transform='preserve')=>({id:'route',a,b,transform,inset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5})
const profile=p=>({version:1,pairs:[p]})
const support={offset:.003,normal:{x:0,y:1,z:0}}
const body=(x,z)=>({x,z,y:0,r:.38,grounded:true,yaw:Math.PI/2,pitch:.1,vx:3,vz:0,vy:0,energy:82,hp:91,cycle:4})
test('declarative generic opposite pair maps aperture proportion, native support and only accepted motion; dry outside aperture denied',()=>{
 const topology=createBoundaryTopology(field,profile(pair(gate('east','x',1,2,3),gate('west','x',-1,-3,2))))
 const p=body(19.62,3),previous={x:19.5,z:3},old={...p}
 assert.equal(topology.resolve(p,{previous,delta:{x:-.1,z:0},validate:()=>support}),null)
 assert.equal(topology.resolve(p,{previous,delta:{x:.1,z:0},eligible:false,validate:()=>support}),null)
 assert.equal(topology.resolve(p,{previous,delta:{x:.1,z:0},validate:()=>null}),null);assert.deepEqual(p,old)
 const r=topology.resolve(p,{previous,delta:{x:.1,z:0},validate:(target,context)=>{assert.deepEqual(context,{pair:'route',source:'east',destination:'west'});assert.equal(target.gate,'west');return support}})
 assert.equal(r.revision,1);assert.equal(r.rotation,0);assert.ok(Math.abs(p.x+19.46)<1e-10);assert.ok(Math.abs(p.z+7/3)<1e-10);assert.equal(p.support,support.offset);assert.deepEqual({...p,x:old.x,z:old.z,support:undefined},{...old,support:undefined})
 p.x=-19.62;assert.equal(topology.resolve(p,{previous:{...p,x:-19.5},delta:{x:-.1,z:0},validate:()=>support}),null)
 p.x=-18.2;topology.resolve(p,{previous:{...p},delta:{x:.1,z:0},validate:()=>support});assert.equal(topology.blockedGate,null)
 p.x=-19.62;const reverse=topology.resolve(p,{previous:{...p,x:-19.5},delta:{x:-.1,z:0},validate:()=>support});assert.equal(reverse.revision,2);assert.ok(Math.abs(p.z-3)<1e-10)
 const outside=body(19.62,12);assert.equal(topology.resolve(outside,{previous:{...outside,x:19.5},delta:{x:.1,z:0},validate:()=>support}),null);assert.equal(topology.mist(outside),0)
})
test('authored rotated pair maps movement/heading with actual same orientation transform, retains pitch and other authority',()=>{
 const topology=createBoundaryTopology(field,profile(pair(gate('east','x',1,2),gate('north','z',-1,-2),'rotate'))),p=body(19.62,3)
 const r=topology.resolve(p,{previous:{...p,x:19.5},delta:{x:.1,z:0},validate:()=>support})
 assert.equal(r.revision,1);assert.ok(Math.abs(r.rotation-Math.PI/2)<1e-10)
 assert.ok(Math.abs(p.z+19.46)<1e-10);assert.ok(Math.abs(p.x+3)<1e-10);assert.ok(Math.abs(p.vx)<1e-10);assert.ok(Math.abs(p.vz-3)<1e-10);assert.equal(p.yaw,Math.PI);assert.equal(p.pitch,.1);assert.equal(p.energy,82)
})
test('versioned descriptors reject scripts, missing fields, unsafe aperture, overlap and incompatible preserved orientation',()=>{
 const a=gate('east','x',1),b=gate('west','x',-1)
 const good=profile(pair(a,b));assert.deepEqual(boundaryTopologyProfile(JSON.parse(JSON.stringify(good))),good)
 assert.throws(()=>boundaryTopologyProfile({...good,script:'arbitrary'}))
 assert.throws(()=>boundaryTopologyProfile(profile(pair(a,gate('north','z',-1)))))
 assert.throws(()=>createBoundaryTopology(field,profile(pair({...a,center:19},b))))
 assert.throws(()=>boundaryTopologyProfile({version:1,pairs:[pair(a,b),{...pair(gate('ee','x',1),gate('ww','x',-1)),id:'two'}]}))
})
test('approved Selva fog and wet normalized coordinate mapping are exact legacy equations across real seeds',()=>{
 const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
 const recipe={version:1,channelInset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5,minDepth:.23}
 for(const seed of [234890,887293,42]){
  const f=relief(0,seed),loop=createRiverLoop(f,recipe)
  for(const s of [-1,1])for(const d of [0,.16,1,4,5.5,8])for(const offset of [-4,-1,0,.5,4]){
   const x=s*(f.bounds.x-.38-d),z=f.river(x)+offset,p={x,z,r:.38}
   const edge=f.radius(x)-Math.abs(z-f.river(x)),expected=smooth((edge-.08)/Math.max(.01,.28+p.r-.08))*smooth((f.depth(x,z)-.04)/Math.max(.01,.23-.04))*smooth(1-(f.bounds.x-p.r-Math.abs(x))/5.5)
   assert.equal(loop.mist(p),expected)
  }
  for(const side of [-1,1]){
   const x=side*(f.bounds.x-.38),p=body(x,f.river(x)+.1),previous={x:x-side*.1,z:p.z},tx=-side*(f.bounds.x-.38-.16),tz=f.river(tx)+(p.z-f.river(x))/f.radius(x)*f.radius(tx)
   const separate=createRiverLoop(f,recipe),r=separate.resolve(p,{previous,dx:side*.1,validate:()=>support})
   assert.equal(p.x,tx);assert.equal(p.z,tz);assert.deepEqual(r.to,{x:tx,z:tz,y:f.height(tx,tz),lateral:(previous.z-f.river(x))/f.radius(x),side:-side})
  }
 }
})
