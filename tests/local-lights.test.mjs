import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {defineLocalLights,createLocalLights,localLightBudget} from '../engine/src/local-lights.js'
import {pointLightVolumes} from '../engine/src/lighting.js'
const point=(id='lamp',extra={})=>({id,kind:'point',color:0xffad52,intensity:8,range:4,position:{x:0,y:1,z:0},...extra})
const spot=(id='beam',extra={})=>point(id,{kind:'spot',spot:{yaw:0,pitch:-90,halfAngle:30,penumbra:.3},...extra})
const profile=(...lights)=>({version:1,lights})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`)
test('optional legacy absence and normalized data are bounded, immutable and fail closed',()=>{
 assert.equal(localLightBudget,4);assert.deepEqual(defineLocalLights(undefined),profile())
 const data=profile(point(),spot());const snapshot=structuredClone(data),recipe=defineLocalLights(data);assert.deepEqual(recipe,snapshot);assert.ok(Object.isFrozen(recipe.lights[0].position));assert.deepEqual(data,snapshot)
 for(const bad of [null,{version:2,lights:[]},profile(...Array.from({length:5},(_,i)=>point('p'+i))),profile(point(),point()),profile(point('bad id')),profile(point('x',{color:Infinity})),profile(point('x',{intensity:51})),profile(point('x',{range:0})),profile(point('x',{position:{x:NaN,y:0,z:0}})),profile(point('x',{castShadow:true})),profile(spot('x',{spot:{yaw:0,pitch:0,halfAngle:90,penumbra:0}})),profile(point('x',{spot:{}}))])assert.throws(()=>defineLocalLights(bad))
})
test('native point/spot light construction and actual scene-graph world anchor/spot target',()=>{
 const scene=new T.Scene(),anchor=new T.Group();anchor.position.set(3,2,5);anchor.rotation.y=Math.PI/2;scene.add(anchor)
 const controller=createLocalLights(scene,{resolveAnchor:id=>id==='lantern'?anchor:null})
 try{controller.sync(profile(point('lamp',{anchor:'lantern',position:{x:0,y:1,z:2}}),spot()));const lamp=controller.get('lamp'),beam=controller.get('beam');assert.ok(lamp.isPointLight&&beam.isSpotLight);assert.equal(lamp.color.getHex(T.SRGBColorSpace),0xffad52);assert.equal(lamp.distance,4);assert.equal(lamp.intensity,8);assert.equal(lamp.decay,2);assert.equal(lamp.castShadow,false);assert.equal(beam.castShadow,false);near(beam.angle,Math.PI/6);near(beam.penumbra,.3)
 scene.updateMatrixWorld(true);const pos=lamp.getWorldPosition(new T.Vector3());near(pos.x,5);near(pos.y,3);near(pos.z,5);const p=beam.target.getWorldPosition(new T.Vector3()),q=beam.getWorldPosition(new T.Vector3());near(p.x-q.x,0);near(p.y-q.y,-1);near(p.z-q.z,0)
 assert.equal(controller.count,2);assert.throws(()=>createLocalLights(scene));assert.equal(lamp.shadow.map,null);assert.equal(beam.shadow.map,null)
 }finally{controller.dispose()}assert.equal(anchor.children.length,0);assert.equal(scene.children.length,1);createLocalLights(scene).dispose()
})
test('existing point light volume optimization sees native lights; no intensity-only geometric rebuild or new slot',()=>{
 const scene=new T.Scene(),c=createLocalLights(scene),volumes=pointLightVolumes(scene),a=point()
 try{c.sync(profile(a));const old=c.get('lamp');assert.equal(volumes.update(),true);assert.equal(volumes.overlaps(new T.Sphere(new T.Vector3(0,1,3),.1)),true);assert.equal(volumes.overlaps(new T.Sphere(new T.Vector3(0,1,5),.1)),false)
 c.sync(profile({...a,intensity:14}));assert.equal(c.get('lamp'),old);assert.equal(volumes.update(),false);assert.equal(old.intensity,14)
 c.sync(profile({...a,position:{x:1,y:1,z:0}}));assert.equal(c.get('lamp'),old);assert.equal(volumes.update(),true)
 c.sync(profile({...a,intensity:0}));assert.equal(volumes.update(),true);assert.equal(volumes.overlaps(new T.Sphere(new T.Vector3(1,1,0),.1)),false)
 c.sync(profile(a));assert.equal(c.get('lamp'),old);assert.equal(controllerLights(scene),1)
 c.detach();assert.equal(controllerLights(scene),0);assert.equal(c.count,1);c.sync(profile(a));assert.equal(c.get('lamp'),old);assert.equal(controllerLights(scene),1)
 }finally{c.dispose()}assert.equal(controllerLights(scene),0)
})
const controllerLights=scene=>{let n=0;scene.traverse(o=>{if(o.isPointLight||o.isSpotLight)n++});return n}
test('invalid sync and removed anchors are atomic; cleanup retains unrelated native game light',()=>{
 const scene=new T.Scene(),gameLight=new T.PointLight(),anchor=new T.Group();scene.add(gameLight,anchor);const c=createLocalLights(scene,{resolveAnchor:id=>id==='a'?anchor:null})
 try{c.sync(profile(point('old',{anchor:'a'})));const old=c.get('old');assert.throws(()=>c.sync(profile(point('new'),point('bad',{anchor:'missing'}))));assert.equal(c.get('old'),old);assert.equal(controllerLights(scene),2)
 anchor.removeFromParent();assert.equal(controllerLights(scene),1);assert.throws(()=>c.sync(profile(point('old',{anchor:'a'}))));assert.equal(c.get('old'),old)
 c.sync(undefined);assert.equal(anchor.children.length,0);assert.equal(c.count,0);assert.equal(controllerLights(scene),1)
 c.sync(profile(point('same')));const p=c.get('same');c.sync(profile(spot('same')));assert.ok(c.get('same').isSpotLight);assert.notEqual(c.get('same'),p);assert.equal(controllerLights(scene),2)
 }finally{c.dispose();c.dispose()}assert.equal(controllerLights(scene),1);assert.equal(gameLight.parent,scene);assert.throws(()=>c.sync(profile()))
})
