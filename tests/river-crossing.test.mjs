import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {generateWorld} from '../engine/src/world.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {humanoidBody} from '../engine/src/mobility.js'
import {atmosphereDome,volume,waveTexture} from '../engine/src/graphics.js'
import {defaultRiverCrossing,validateRiverCrossing,riverSurfaceGeometry,crossingGeometryPlan,mountRiverCrossing} from '../engine/src/river-crossing.js'
// Test only: exact currently committed game's existing source profile; the
// engine adapter above has no game imports or Studio profile dependency.
const fixture=gameSpec.world
const f=generateWorld(fixture),d={...defaultRiverCrossing}
await prepareCharacters()
function sceneKit(){const scene=new T.Scene(),clouds=volume(),ripples=waveTexture(),sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]});return {scene,ripples,sky,close(){sky.dispose();ripples.dispose();clouds.dispose();assert.equal(scene.children.length,0)}}}
test('strict versioned bounded recipe; geometry depth and plane use actual native field',()=>{
 assert.equal(validateRiverCrossing(undefined),undefined);assert.deepEqual(validateRiverCrossing(d),d)
 for(const bad of [null,{...d,columns:513},{...d,rows:0},{...d,deep:-1},{...d,bridgeWidth:8},{...d,bankPadding:100},{...d,version:2}])assert.throws(()=>validateRiverCrossing(bad),RangeError)
 const a=riverSurfaceGeometry(f,d),p=a.geometry.attributes.position,depth=a.geometry.attributes.depth;assert.equal(a.extent,69);assert.equal(p.count,397*49)
 for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);assert.ok(Math.abs(p.getY(i)-f.surface(x))<1e-6);assert.ok(Math.abs(depth.getX(i)-Math.max(0,f.surface(x)-f.bed(x,z)))<2e-5);assert.ok(Math.abs(a.plane.distanceToPoint(new T.Vector3(x,p.getY(i),z)))<1e-6)}
 a.geometry.dispose();const plan=crossingGeometryPlan(f);assert.equal(plan.strips.length,32);assert.deepEqual(plan.span,[8,24]);assert.equal(plan.halfWidth,2.05)
 for(const s of plan.strips){assert.equal(s.support,f.height(0,s.z));assert.equal(s.width,4.15);assert.ok(Math.abs(s.y+s.height/2*Math.cos(s.pitch)-s.support)<.003)}
 for(const s of plan.stairs){const x=2.05+.35*(s.step+.5);assert.ok(f.height(x,s.z)>=s.support-1e-10);assert.ok(Math.abs(s.y+s.height/2-s.support)<1e-10)}
})
function nativeWorld(field,collision){const bed=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}})),world=characterWorld(field,{bounds:field.bounds,splitSupport:false,streamedTerrain:true});world.addTerrain('bed',bed.attributes.position.array,bed.index.array);world.addTerrain('crossing',collision.vertices,collision.indices);bed.dispose();world.sync([]);return world}
function cross(field,collision){const world=nativeWorld(field,collision),body=humanoidBody({x:0,z:field.crossing+8,y:0});let maxError=0,grounded=0;world.sync([]);for(let i=0;i<360;i++){world.step(body,1/60,{dx:0,dz:-.052});if(body.z<=field.crossing-8)break;if(Math.abs(body.z-field.crossing)<7.7){maxError=Math.max(maxError,Math.abs(body.y));if(body.grounded)grounded++;assert.equal(field.submerged(body,i/60),0)}}return {world,body,maxError,grounded}}
test('native visible river/bridge and Rapier support activate atomically, actual KCC crossing, water native reflection/drift',()=>{
 const kit=sceneKit(),before=kit.scene.children.length;let movement,release=false,seen=false
 const surface=mountRiverCrossing(kit.scene,f,d,{sky:kit.sky.uniforms,ripples:kit.ripples,activatePhysics:(field,{bridge,water,plan,collision})=>{assert.equal(field,f);assert.equal(bridge.parent,kit.scene);assert.equal(water.parent,kit.scene);assert.ok(bridge.children.every(m=>m.isInstancedMesh&&m.count>0));assert.equal(plan.strips.length,32);seen=true;movement=cross(field,collision);const rays=new R.World({x:0,y:-9.81,z:0});try{rays.createCollider(R.ColliderDesc.trimesh(collision.vertices,collision.indices));rays.step();bridge.updateMatrixWorld(true);const meshes=bridge.children.filter(m=>m.userData.crossingSupport),raycaster=new T.Raycaster();let maxRayError=0,maxTopError=0,count=0;for(const strip of plan.strips)for(const side of [-1,1])for(const off of [0,.175,.525,.875,1.225,1.575,1.925,2.275,2.625]){const x=off===0?0:side*(2.05+off),origin=new T.Vector3(x,5,strip.z),dir=new T.Vector3(0,-1,0);const hit=rays.castRay(new R.Ray(origin,dir),10,true);raycaster.set(origin,dir);const visual=raycaster.intersectObjects(meshes,false)[0];assert.ok(hit&&visual);const expected=strip.support-(off===0?0:1.99*(Math.floor(off/.35)+.5)/8);maxTopError=Math.max(maxTopError,Math.abs(5-hit.timeOfImpact-expected));maxRayError=Math.max(maxRayError,Math.abs(hit.timeOfImpact-visual.distance));count++}assert.equal(count,576);assert.ok(maxRayError<1e-5&&maxTopError<.001);console.log('native render triangle/Rapier ray parity',{count,maxRayError,maxTopError})}finally{rays.free()}for(const side of [-1,1]){const w=nativeWorld(field,collision),b=humanoidBody({x:side*4.8,z:field.crossing});try{for(let i=0;i<250&&Math.abs(b.x)>=1.9;i++)w.step(b,1/60,{dx:-side*.025,dz:0});assert.ok(Math.abs(b.x)<1.9&&b.grounded&&Math.abs(b.y)<.005,JSON.stringify(b));console.log('native side stairs',{side,x:b.x,grounded:b.grounded,supportError:b.y})}finally{w.dispose()}}return ()=>{assert.equal(bridge.parent,kit.scene);assert.equal(water.parent,kit.scene);movement.world.dispose();release=true}}})
 assert.equal(seen,true);assert.ok(surface.active);assert.ok(movement.body.z<=8.01,JSON.stringify(movement.body));assert.ok(movement.grounded>200);assert.ok(movement.maxError<.14,JSON.stringify(movement));console.log('Selva native deck KCC evidence',{z:movement.body.z,grounded:movement.grounded,maxSupportError:movement.maxError})
 const water=surface.water.mesh;assert.ok(water.material.userData.water);assert.ok(water.material.uniforms.mirrorMap.value?.isTexture);assert.equal(water.material.uniforms.swell,kit.sky.uniforms.swell);assert.deepEqual(water.material.uniforms.spectrum.value,f.swell.coefficients());const w={x:16,z:f.river(16),y:0};assert.ok(f.submerged(w,1)>.1);assert.ok(f.drift(w,1,1/60).dx>0);assert.equal(f.submerged({x:0,z:f.crossing,y:0},1),0);assert.deepEqual(f.drift({x:0,z:f.crossing,y:0},1,1/60),{dx:0,dz:0})
 surface.update(1,[{x:w.x,z:w.z,strength:.8}]);assert.equal(water.material.uniforms.count.value,1);surface.dispose();assert.equal(release,true);assert.equal(surface.active,false);assert.equal(kit.scene.children.length,before);surface.dispose();kit.close()
})
test('alternate seed/current zero and failure rollback preserve bed-only default, no invisible deck activation',()=>{
 const alternate=generateWorld({...fixture,seed:771,water:{...fixture.water,current:[0,0]}}),recipe={...d,columns:120,rows:24,deep:0x213750},kit=sceneKit(),before=kit.scene.children.length
 assert.equal(mountRiverCrossing(kit.scene,alternate,undefined),undefined);assert.throws(()=>mountRiverCrossing(kit.scene,alternate,recipe,{sky:kit.sky.uniforms,ripples:kit.ripples}),/physical host/)
 let called=false;assert.throws(()=>mountRiverCrossing(kit.scene,alternate,recipe,{sky:kit.sky.uniforms,ripples:kit.ripples,activatePhysics:()=>{called=true;throw Error('native rejected')}}),/native rejected/);assert.equal(called,true);assert.equal(kit.scene.children.length,before)
 const result=mountRiverCrossing(kit.scene,alternate,recipe,{sky:kit.sky.uniforms,ripples:kit.ripples,activatePhysics:(field,{collision})=>{const m=cross(field,collision);assert.ok(m.body.z<=field.crossing-7.99);return ()=>m.world.dispose()}})
 const w={x:16,z:alternate.river(16),y:0};assert.ok(alternate.submerged(w,1)>.1);assert.deepEqual(alternate.drift(w,1,1/60),{dx:0,dz:0});assert.deepEqual(result.water.mesh.material.uniforms.current.value.toArray(),[0,0]);result.dispose();kit.close()
})
