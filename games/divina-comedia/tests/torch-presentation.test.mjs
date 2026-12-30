import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {authoredTorchPresentation,applyAuthoredTorchHalo,authoredTorchIntensity,createAuthoredTorchLight} from '../src/torch-presentation.js'
import {authoredTorchExposure,torchExposureActive} from '../src/torch-weather.js'
import {torchSmokePresenter} from '../src/torch-smoke.js'
import {pointLightVolumes} from '@travessia/engine/graphics'
test('native authored source remains visible to weather/smoke when only optical sprite draw is retired',()=>{
 const profile=authoredTorchPresentation(),old=authoredTorchPresentation('?torchPresentation=original',true),clear=authoredTorchPresentation('?torchPresentation=clear',true)
 assert.equal(authoredTorchPresentation('?torchPresentation=original').id,'diffuse');assert.equal(old.halo,true);assert.equal(clear.halo,false);assert.equal(clear.range,8)
 const scene=new T.Scene(),halo=new T.Sprite(new T.SpriteMaterial()),camera=new T.PerspectiveCamera(65,16/9,.05,300),f={x:4.6,y:2.2,z:38,combustionY:1.94,halo,weatherExposure:{exposed:true},weatherGain:.87}
 halo.position.set(4.6,2.34,38);scene.add(halo);camera.position.set(4.6,2.2,43);camera.lookAt(4.6,2.2,38);camera.updateMatrixWorld(true)
 const game={i:0,data:{free:false},materialRegion:{}};applyAuthoredTorchHalo(halo,profile)
 assert.equal(halo.material.visible,false);assert.equal(halo.visible,true);assert.equal(halo.parent,scene);assert.equal(authoredTorchExposure(game,[f]),f);assert.equal(torchExposureActive(f,[f],game,0),true)
 const smoke=torchSmokePresenter(scene,[f],1)
 try{for(let i=0;i<90;i++)smoke.update(1/60,camera,()=>({windX:1,windZ:1}));assert.equal(smoke.stats.sources,1);assert(smoke.stats.particles>0);assert.equal(smoke.exposure[0].gain,.87);assert.equal(smoke.stats.drawCalls,1)
 halo.visible=false;assert.equal(torchExposureActive(f,[f],game,0),false);smoke.update(1/60,camera,1);assert.equal(smoke.stats.sources,0)}
 finally{smoke.dispose();halo.material.dispose()}
})
test('same native point light and decay; broader graded coverage with smaller near-source gain',()=>{
 const A=authoredTorchPresentation('?torchPresentation=original',true),B=authoredTorchPresentation(),old=createAuthoredTorchLight('#ff6f1c',A),next=createAuthoredTorchLight('#ff6f1c',B)
 assert(old.isPointLight&&next.isPointLight);assert.equal(old.decay,next.decay);assert.deepEqual(old.color.toArray(),next.color.toArray());assert.equal(next.distance,14);assert.equal(next.intensity,13*B.gain)
 assert.equal(authoredTorchIntensity(13,B,.8),13*B.gain*.8)
 const attenuation=(range,gain,d)=>gain*Math.max(0,1-(d/range)**4)**2/Math.max(.01,d**1.7)
 assert(Math.abs(attenuation(14,B.gain,3)-attenuation(10,.92,3))<1e-12)
 // Exact installed native Three attenuation expression, with cosine on a
 // horizontal witness 2.2m below the source. No new lighting implementation.
 assert.match(T.ShaderChunk.lights_pars_begin,/pow2\( saturate\( 1\.0 - pow4\( lightDistance \/ cutoffDistance \) \) \)/)
 const factor=(l,r)=>{const d=Math.hypot(2.2,r);return l.intensity/Math.max(d**l.decay,.01)*Math.max(0,1-(d/l.distance)**4)**2*2.2/d}
 assert(factor(next,0)<factor(old,0));assert(factor(next,4)>factor(old,4));assert(factor(next,6)>factor(old,6)*1.7);assert(factor(next,7)>factor(old,7)*4);assert(factor(next,8)>0);assert.equal(factor(old,8),0);assert(factor(next,10)>0);assert.equal(factor(next,14),0)
 const scene=new T.Scene();scene.add(next);next.position.set(0,2.2,0);const volumes=pointLightVolumes(scene);assert(volumes.update());assert(volumes.overlaps(new T.Sphere(new T.Vector3(8,0,0),.001)));next.intensity=0;assert(volumes.update());assert(!volumes.overlaps(new T.Sphere(new T.Vector3(8,0,0),.001)))
 old.dispose();next.dispose()
})
