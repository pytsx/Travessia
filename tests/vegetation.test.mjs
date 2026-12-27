import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {vegetationGeometry,inspectVegetationBend,createVegetationWindClock,defineVegetationWind,applyVegetationWind,attachVegetationWind,vegetationWindPadding,vegetationDescriptor,vegetationCellBounds,vegetationCells,packedVegetationCapacity,vegetationFogRange,vegetationPolicy} from '../engine/src/vegetation.js'
test('packed vegetation preserves authored positions, UV, index and squared bend weight',()=>{
 const data=[0,-.2,0,0,0,1,0,0,1,0,0,2,0,0,1],idx=[0,1,2]
 const g=vegetationGeometry([data,idx],{bendHeight:2})
 assert.deepEqual([...g.attributes.position.array],data.filter((_,i)=>i%5<3).map(Math.fround))
 assert.deepEqual([...g.attributes.uv.array],data.filter((_,i)=>i%5>=3))
 assert.deepEqual([...g.index.array],idx);assert.deepEqual([...g.attributes.bend.array],[0,0,1])
 assert.equal(inspectVegetationBend(g),1);assert.equal(inspectVegetationBend(g,'bend',.5),null)
 assert.equal(inspectVegetationBend(g,'missing'),null)
 assert.throws(()=>vegetationGeometry([data,idx],{bendHeight:0}))
})
test('wind profile composes existing shaders, shares exact clock/offset across visible/depth/distance, restores and disposes only instance materials',()=>{
 const geometry=vegetationGeometry([[0,0,0,0,0,1,0,0,1,0,0,1,0,0,1],[0,1,2]],{bendHeight:1})
 const mat=new T.MeshLambertMaterial({alphaTest:.31,side:T.DoubleSide}),mesh=new T.Mesh(geometry,mat)
 const clock=createVegetationWindClock(),profile=defineVegetationWind({amplitude:.09,flutter:false,space:'batch'})
 let prior=0;mat.onBeforeCompile=()=>prior++
 const restore=applyVegetationWind(mat,profile,clock)
 const shader={uniforms:{},vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>'}
 mat.onBeforeCompile(shader,null);assert.equal(prior,1);assert.equal(shader.uniforms.seasonTime,clock.time)
 assert.match(shader.vertexShader,/float flutter=0\./);assert.match(shader.vertexShader,/float sway=0.09\*bend/);assert.match(shader.vertexShader,/mvPosition=modelViewMatrix\*mvPosition/)
 clock.update(1.2,2,0,800);assert.equal(shader.uniforms.seasonTime.value,1.2);assert.deepEqual(shader.uniforms.vegetationOrigin.value.toArray(),[0,800])
 restore();mat.onBeforeCompile({},null);assert.equal(prior,2)
 const copy=new T.Mesh(geometry,mat),binding=attachVegetationWind(mesh,defineVegetationWind({amplitude:.16}),clock)
 assert.ok(binding);assert.equal(copy.material,mat);assert.equal(mesh.geometry,geometry);assert.notEqual(mesh.material,mat)
 for(const m of binding.materials){
   const s={uniforms:{},vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>'};m.onBeforeCompile(s)
   assert.equal(s.uniforms.seasonTime,clock.time);assert.match(s.vertexShader,/mvPosition=viewMatrix\*mvPosition/);assert.match(s.vertexShader,/worldPosition=vegetationWorldPosition/)
 }
 assert.equal(mesh.customDepthMaterial.alphaTest,.31);assert.equal(mesh.customDepthMaterial.side,T.DoubleSide)
 assert.equal(binding.padding,vegetationWindPadding(1,defineVegetationWind({amplitude:.16})))
 let disposed=0;for(const m of binding.materials)m.addEventListener('dispose',()=>disposed++)
 binding.dispose();binding.dispose();assert.equal(disposed,3);assert.equal(mesh.material,mat);assert.equal(mesh.customDepthMaterial,undefined)
 assert.equal(mesh.frustumCulled,true);assert.equal(attachVegetationWind(new T.Mesh(new T.BoxGeometry(),mat),profile,clock),null)
 assert.throws(()=>defineVegetationWind({amplitude:-1}));assert.throws(()=>defineVegetationWind({amplitude:.1,attribute:'invalid;'}))
 assert.throws(()=>clock.update(NaN,1));assert.throws(()=>clock.update(1,2.61))
 assert.throws(()=>defineVegetationWind({amplitude:.1,attribute:'position'}))
})
test('generic cells, packed stream budget, fog and fine LOD preserve existing distance boundaries',()=>{
 const descriptor=vegetationDescriptor(),objects=[descriptor(0,0,0,1,1,1,0,1),descriptor(2,0,1,1,1,1,0,1),descriptor(-1,0,0,1,1,1,0,.4)]
 const cells=vegetationCells(objects)
 assert.equal(cells.size,2);assert.deepEqual([...cells.values()][0].items,objects.slice(0,2))
 assert.ok(cells.get('4,4').box.equals(vegetationCellBounds(objects.slice(0,2))))
 const patches=new Map(Array.from({length:15},(_,i)=>[i,new Float32Array((i+1)*7)]))
 assert.equal(packedVegetationCapacity(patches,1,7),99)
 const policy=vegetationPolicy({near:13,mid:32,range:115}),camera=new T.Vector3(),frustum={intersectsBox:()=>true,intersectsSphere:()=>true}
 const item=(d,r=1)=>descriptor(d,0,0,1,1,1,0,r)
 assert.equal(vegetationFogRange(.10),12);policy.fog(vegetationFogRange(.10))
 assert.equal(policy.lod(item(12.9),camera,frustum,3),0);assert.equal(policy.lod(item(13),camera,frustum,3),2)
 policy.fog(80);assert.equal(policy.lod(item(31.9),camera,frustum,3),1);assert.equal(policy.lod(item(32),camera,frustum,3),2)
 assert.equal(policy.lod(item(30,.4),camera,frustum,3),1);assert.equal(policy.lod(item(30.01,.4),camera,frustum,3),-1)
 assert.equal(policy.lod(item(116),camera,frustum,3),-1);assert.equal(policy.lod(item(70),camera,frustum,1),0)
 assert.equal(policy.lod(item(3),camera,{intersectsSphere:()=>false},3),-1)
 assert.equal(policy.cellVisible(cells.get('4,4'),camera,frustum),true)
 assert.equal(vegetationPolicy({near:20,mid:43,range:26}).lod(item(27),camera,frustum,1),-1)
})
