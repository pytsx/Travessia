import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {WebGLLights} from 'three/src/renderers/webgl/WebGLLights.js'
import {reserveCampaignBridgeLights,acquireCampaignBridgeLights} from '../src/campaign-bridge-lights.js'

const camera=new T.PerspectiveCamera(80,1,.1,320)
camera.position.set(3,4,5);camera.lookAt(0,2,-40);camera.updateMatrixWorld()
function point(color,intensity,distance,decay,x,y,z){
 const l=new T.PointLight(color,intensity,distance,decay);l.position.set(x,y,z);return l
}
function regional(scene,outgoing,candidate){
 const torch=[point(0xffa755,13,14,1.7,0,2,-43),point(0xcfa5ff,8,14,1.7,3,3,-33)]
 scene.add(...torch);const sun=new T.DirectionalLight(0xffffff,1);sun.castShadow=true;scene.add(sun)
 if(outgoing&&candidate)reserveCampaignBridgeLights(scene)
 const portable=point(0xffffff,3,5,2,0,2,-40),held=point(0xffa34c,2,4.5,2,1,2,-41)
 // These are added after level construction, as with real magic/cast.
 scene.add(portable);const effects=new T.Group();effects.add(held);scene.add(effects)
 return {torch,sun,portable,held}
}
function view(scene,authority=WebGLLights({})){
 scene.updateMatrixWorld(true)
 const selected=[];scene.traverseVisible(o=>{if(o.isLight&&o.layers.test(camera.layers))selected.push(o)})
 authority.setup(selected);authority.setupView(selected,camera)
 const state=authority.state,points=state.point.map(p=>({color:p.color.toArray(),position:p.position.toArray(),distance:p.distance,decay:p.decay}))
 return {version:state.version,points,active:points.filter(p=>p.color.some(v=>v!==0)),shadowCounts:[state.pointShadow.length,state.directionalShadow.length]}
}
function oldBridge(){const root=new T.Group(),lights=[point(0xffa64c,0,10,1.7,0,0,0),point(0xffa64c,0,10,1.7,0,0,0)];root.add(...lights);return{root,lights}}
function setBridge(lights,time=1.3){lights.forEach((l,i)=>{l.intensity=11+Math.sin(time*5+i);l.position.set(i-1,3.24,-82-i*8)})}
function equivalentActive(a,b){assert.deepEqual(a.active,b.active);assert.deepEqual(a.shadowCounts,b.shadowCounts)}
test('Three WebGLLights actual census: entry retains version, exact active uniforms and order; no extra slots during first bridge',()=>{
 const a=new T.Scene(),b=new T.Scene();regional(a,true,false);regional(b,true,true)
 const A=WebGLLights({}),B=WebGLLights({}),beforeA=view(a,A),beforeB=view(b,B)
 equivalentActive(beforeA,beforeB);assert.equal(beforeB.points.length,beforeA.points.length+2)
 const old=oldBridge(),lease=acquireCampaignBridgeLights(b),root=new T.Group()
 assert.equal(lease.preallocated,true);assert.equal(lease.lights.length,2)
 assert(lease.lights.every(l=>l.intensity===0&&!l.castShadow&&l.distance===10&&l.decay===1.7))
 const identity=lease.lights.slice();lease.mount(root);a.add(old.root);b.add(root);setBridge(old.lights);setBridge(lease.lights)
 const afterA=view(a,A),afterB=view(b,B)
 assert.notEqual(afterA.version,beforeA.version,'native light count invalidates original renderer state')
 assert.equal(afterB.version,beforeB.version,'no native shader census change in candidate')
 assert.deepEqual(afterB.points,afterA.points);equivalentActive(afterA,afterB)
 assert.equal(afterB.points.length,afterA.points.length);assert.deepEqual(lease.lights,identity)
 console.log('source light census',JSON.stringify({beforeA:beforeA.points.length,afterA:afterA.points.length,beforeB:beforeB.points.length,afterB:afterB.points.length,versionStable:afterB.version===beforeB.version,uniformsExact:true}))
})
test('rebase/incoming residual lamp ownership retained, next entry has exact active lighting and no count change',()=>{
 const a=new T.Scene(),b=new T.Scene(),nextA=new T.Scene(),nextB=new T.Scene()
 regional(a,true,false);regional(b,true,true);regional(nextA,true,false);regional(nextB,true,true)
 const old=oldBridge(),lease=acquireCampaignBridgeLights(b),root=new T.Group()
 lease.mount(root);a.add(old.root);b.add(root);setBridge(old.lights);setBridge(lease.lights)
 // Actual bridge root migrates and rebases with its lamps; reserve for the
 // DESTINATION's outgoing bridge remains independently registered.
 nextA.add(old.root);nextB.add(root);old.root.position.z=root.position.z=260
 const A=WebGLLights({}),B=WebGLLights({}),arrivalA=view(nextA,A),arrivalB=view(nextB,B)
 equivalentActive(arrivalA,arrivalB);assert.equal(arrivalB.points.length,arrivalA.points.length+2)
 const nextOld=oldBridge(),nextLease=acquireCampaignBridgeLights(nextB),nextRoot=new T.Group()
 assert(nextLease.lights.every(l=>!lease.lights.includes(l)),'incoming and outgoing lamps are independent')
 nextLease.mount(nextRoot);nextA.add(nextOld.root);nextB.add(nextRoot);setBridge(nextOld.lights,3.1);setBridge(nextLease.lights,3.1)
 const entryA=view(nextA,A),entryB=view(nextB,B)
 assert.notEqual(entryA.version,arrivalA.version);assert.equal(entryB.version,arrivalB.version)
 assert.deepEqual(entryB.points,entryA.points);assert.equal(root.parent,nextB)
 assert(lease.lights.every(l=>l.parent===root&&l.intensity>0),'incoming retained at unchanged intensity/position')
})
test('uncommitted retry restores same dormant pair, no duplicated slots, fallback and repeated cleanup',()=>{
 const s=new T.Scene();regional(s,true,true)
 const slots=reserveCampaignBridgeLights(s),initial=view(s),lease=acquireCampaignBridgeLights(s),root=new T.Group()
 assert.throws(()=>acquireCampaignBridgeLights(s),/already owned/)
 assert.throws(()=>lease.mount(s),/mount/) // scene already has no parent but is not detached corridor; reject in helper if necessary
 lease.mount(root);s.add(root);setBridge(lease.lights)
 assert(lease.restore());assert.equal(lease.restore(),false);root.removeFromParent()
 const retry=acquireCampaignBridgeLights(s)
 assert.equal(retry.preallocated,true);assert.deepEqual(retry.lights,slots.lights);assert(retry.lights.every(l=>l.intensity===0&&l.position.length()===0))
 assert.deepEqual(view(s).points,initial.points);assert(retry.restore())
 const fallback=new T.Scene(),f=acquireCampaignBridgeLights(fallback)
 assert.equal(f.preallocated,false);assert(f.restore());assert.equal(acquireCampaignBridgeLights(fallback).preallocated,true)
})
