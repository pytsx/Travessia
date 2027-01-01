import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {volume,dispose,withAtmosphereVisibility,atmosphereVisibilityProfile,terrainSurfaceSteps} from '@travessia/engine/graphics'
import {finishSteps,worldClimate} from '@travessia/engine'
import {riverContinuation,riverContinuationLand} from '@travessia/engine/river-continuation'
import {skyDome} from '../games/divina-comedia/src/ceu.js'
import {relief} from '../games/divina-comedia/src/relevo.js'
import {regions} from '../games/divina-comedia/src/adventure-content.js'
const bridge=atmosphereVisibilityProfile({distance:12,transmittance:.08,color:0x858784,horizon:1,layer:{near:1.1,height:4.8,variation:.24,frequency:.30}})
const snapshot=(sky,scene)=>({horizon:sky.uniforms.horizon.value.toArray(),pole:sky.uniforms.pole.value.toArray(),clouds:sky.uniforms.clouds.value,drift:sky.uniforms.drift.value,fog:scene.fog.density,color:scene.fog.color.toArray()})
for(let i=0;i<8;i++)test('native chapter '+(i+1)+' keeps atmospheric sky and ground continuation with no artificial horizon objects',()=>{
 const field=relief(i,234890+i),scene=new T.Scene(),tex=volume(),climate=worldClimate(field.spec),game={i,seed:234890+i,field,region:regions[i],climate};
 scene.fog=new T.FogExp2(0x8295a0,.025)
 const sky=skyDome(scene,tex,game,0x071321,0x223e49,1)
 const before=snapshot(sky,scene)
 try {
  assert.ok(scene.getObjectByName('Firmamento')?.isMesh)
  assert.equal(Boolean(scene.getObjectByName('Cordilheira')),false,'no independent ridge mesh')
  assert.equal(sky.ridges.length,0)
  for(const mode of ['clear','rain','storm','fog']){
   climate.set(mode);climate.update(climate.state.time+30)
   sky.tint(climate.state)
   assert.deepEqual(snapshot(sky,scene),before,'legacy tint adapter must not change native sky or fog')
  }
  // Existing atmospheric scope still modulates the real sky; after the
  // bridge visibility callback the native fog/sky state must be restored.
  withAtmosphereVisibility(scene,bridge,1,()=>{
   assert.ok(scene.fog.density>before.fog)
   assert.ok(scene.getObjectByName('Firmamento')?.visible)
   assert.equal(Boolean(scene.getObjectByName('Cordilheira')),false,'no independent ridge mesh')
  })
  assert.deepEqual(snapshot(sky,scene),before)
  // The actual visible bed is still derived from the authoritative grid.
  const extent=field.resolution*field.step/2,geo=finishSteps(terrainSurfaceSteps({field,extent,uvScale:5,maskAt:(_x,_z,_ny,out)=>{out[0]=0;out[1]=1;out[2]=1}}))
  const p=geo.attributes.position
  assert.equal(p.count,field.heights.length)
  assert.equal(geo.index.count,field.resolution**2*6)
  for(let k=0;k<p.count;k++)assert.equal(p.getY(k),field.heights[k])
  const continuation=riverContinuation(field,{version:1,length:60,columns:24,waterColumns:30,bend:[-22,22]})
  for(const [k,strip] of riverContinuationLand(geo,continuation,()=>{}).entries()){
   const rows=field.resolution,cols=continuation.recipe.columns,attr=strip.attributes.position;
   assert.equal(attr.count,(rows+1)*(cols+1))
   // The two strips meet the existing native terrain's actual edge.
   for(let j=0;j<=rows;j++){
    const side=k===0?0:rows,edge=k===0?cols:0;
    const n=j*(rows+1)+side,s=j*(cols+1)+edge;
    assert.ok(Math.abs(attr.getX(s)-p.getX(n))<1e-5)
    assert.ok(Math.abs(attr.getY(s)-p.getY(n))<1e-5)
    assert.ok(Math.abs(attr.getZ(s)-p.getZ(n))<1e-5)
   }
   strip.dispose()
  }
  geo.dispose()
 }finally{sky.dispose();dispose(scene);tex.dispose()}
})
