import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Scene,Group,Texture,Matrix4,Color,AdditiveBlending} from 'three'
import {createVfxMotes,createVfxFlames} from '@travessia/engine/vfx'
import {braziers} from '../games/divina-comedia/src/luminares.js'
test('ambient motes preserve supplied Float32 order, native material and exact drift formulas; borrowed texture',()=>{
 const parent=new Scene(),tex=new Texture(),positions=new Float32Array([1,2,3,-4,5,6])
 let disposed=0;tex.addEventListener('dispose',()=>disposed++)
 for(const [mode,verticalSpeed,expected] of [
  ['sine',.48,'.31*sin(position.z*8.+time)'],
  ['linear',.48,'mod(time*4.7+56.,112.)-56.'],
  ['sine',-1.2,'.31*sin(position.z*8.+time)'],
 ]){
  const fx=createVfxMotes(parent,{positions,texture:tex,color:0xffeaac,mode,verticalSpeed})
  const {mesh}=fx
  assert.equal(mesh.geometry.attributes.position.array,positions);assert(mesh.isPoints)
  assert.equal(mesh.material.map,tex);assert.equal(mesh.material.size,.079);assert.equal(mesh.material.blending,AdditiveBlending)
  assert.equal(mesh.material.depthWrite,false);assert.equal(mesh.userData.excludeReflection,true)
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>'}
  mesh.material.onBeforeCompile(shader)
  // Compare tokens; GLSL accepts .31 and 0.31 equivalently.
  assert(shader.vertexShader.replace(/0\.(\d+)/g,'.$1').includes(expected))
  assert(shader.vertexShader.includes('mod(transformed.x+56.,112.)-56.'))
  assert(shader.vertexShader.includes('mod(position.y+time*'+verticalSpeed+',16.)'))
  fx.update(3,.25);assert.equal(shader.uniforms.time.value,3);assert.equal(mesh.material.opacity,.25);assert(mesh.visible)
  fx.update(4,.001);assert.equal(mesh.visible,false)
  fx.dispose();fx.dispose();assert.equal(parent.children.length,0)
 }
 assert.equal(disposed,0)
 assert.throws(()=>createVfxMotes(parent,{positions:new Float32Array([1,2]),texture:tex,color:'#ffffff'}))
 assert.throws(()=>createVfxMotes(parent,{positions,texture:tex,color:'#ffffff',mode:'shader'}))
})
test('native flame field extraction preserves exact shader strings, instance transforms and uniforms',()=>{
 const a=new Scene(),b=new Scene(),fires=[{x:2,y:1.5,z:-3},{x:7,y:5,z:9}],color='#ff6f1c'
 const previous=braziers(a,fires,color),next=createVfxFlames(b,fires,color,{name:'Braseiros'})
 try{
  const one=a.getObjectByName('Braseiros'),two=b.getObjectByName('Braseiros')
  assert(one.isInstancedMesh&&two.isInstancedMesh)
  assert.equal(one.material.vertexShader,two.material.vertexShader);assert.equal(one.material.fragmentShader,two.material.fragmentShader)
  // Frozen pre-extraction shader hashes independent of the eventual wrapper.
  assert.equal(createHash('sha256').update(two.material.vertexShader).digest('hex'),'6a62e036f6699aac054d9edb31bb3575f2dd86667dc7f1d8e7681fe9d25a1c60')
  assert.equal(createHash('sha256').update(two.material.fragmentShader).digest('hex'),'7daec333ad6a21fdc5a26d0eed16ad2883b606a40bc4244d901fc8a8b29234f3')
  assert.deepEqual(one.instanceMatrix.array,two.instanceMatrix.array);assert.equal(one.count,two.count)
  previous(3,.14);next(3,.14)
  assert.equal(two.material.uniforms.time.value,one.material.uniforms.time.value)
  assert.equal(two.material.uniforms.transitionDensity.value,one.material.uniforms.transitionDensity.value)
  assert(two.material.uniforms.flame.value.equals(new Color(color)))
  const m=new Matrix4();two.getMatrixAt(0,m);assert(Math.abs(m.elements[13]-(fires[0].y-.26))<1e-5)
  assert.throws(()=>createVfxFlames(b,[{x:0,y:NaN,z:0}],color))
 }finally{next.dispose();next.dispose();a.children[0].geometry.dispose();a.children[0].material.dispose()}
 assert.equal(b.children.length,0)
})

test('adjustable organic flames share original flow/color/fog, follow local anchors and have bounded presentation',()=>{
 const scene=new Scene(),other=new Scene(),parent=new Group()
 scene.add(parent)
 const torch=createVfxFlames(scene,[{x:0,y:2,z:0}],'#ff6f1c')
 const fire=createVfxFlames(parent,[{x:0,y:0,z:0}],'#ff6f1c',{
   dimensions:{width:1.05,height:1.14,baseOffset:0}
 })
 try{
  const m=fire.mesh,mat=m.material,old=torch.mesh.material
  assert.equal(mat.vertexShader.replace('uniform vec2 flameSize;\n','').replace(
   'vec2(position.x*flameSize.x,(position.y+.5)*flameSize.y)','vec2(position.x*1.15,(position.y+.5)*1.36)'),old.vertexShader)
  assert.equal(mat.fragmentShader.replace('uniform float flameOpacity;\n','').replace(
   'alpha*flameOpacity*exp(-mist*mist)','alpha*exp(-mist*mist)'),old.fragmentShader)
  assert.equal(mat.blending,AdditiveBlending);assert.equal(mat.depthWrite,false)
  assert.equal(m.count,1);assert.equal(m.geometry.index.count,6)
  const matrix=new Matrix4();m.getMatrixAt(0,matrix);assert.equal(matrix.elements[13],0)
  parent.position.set(4,.87,9);parent.updateMatrixWorld(true)
  assert.deepEqual(m.matrixWorld.elements.slice(12,15),[4,.87,9])
  fire(2,.15,{widthScale:.85,heightScale:.5,opacity:.3})
  assert.deepEqual(mat.uniforms.flameSize.value.toArray(),[1.05*.85,1.14*.5])
  assert.equal(mat.uniforms.flameOpacity.value,.3)
  assert.equal(mat.uniforms.transitionDensity.value,.15)
  const before=[mat.uniforms.time.value,...mat.uniforms.flameSize.value.toArray(),mat.uniforms.flameOpacity.value]
  for(const sample of [{widthScale:-1},{heightScale:3},{opacity:1.1},{opacity:NaN},{unknown:1},null])
   assert.throws(()=>fire(4,0,sample),RangeError)
  assert.deepEqual([mat.uniforms.time.value,...mat.uniforms.flameSize.value.toArray(),mat.uniforms.flameOpacity.value],before)
  assert.throws(()=>torch(3,0,{opacity:.5}),RangeError)
  fire(3,0,{heightScale:0,opacity:0});assert.equal(m.visible,false)
  const uuid=m.uuid,geo=m.geometry.uuid
  for(let i=0;i<200;i++)fire(i,0,{heightScale:i%2?1:0,opacity:i%2?1:0})
  assert.equal(m.uuid,uuid);assert.equal(m.geometry.uuid,geo);assert.equal(parent.children.length,1)
  other.add(parent);assert.equal(m.parent,parent)
  let freed=0
  for(const resource of [m,m.geometry,mat])resource.addEventListener('dispose',()=>freed++)
  fire.dispose();fire.dispose();fire(500,0,{opacity:1})
  assert.equal(parent.children.length,0);assert.equal(freed,3)
 }finally{fire.dispose();torch.dispose()}
 for(const dimensions of [{width:0,height:1},{width:1,height:11},{width:1,height:1,baseOffset:20},{width:1,height:1,foo:1},null])
  assert.throws(()=>createVfxFlames(scene,[{x:0,y:0,z:0}],0xffffff,{dimensions}),RangeError)
})

test('partial external material release still permits one explicit branch cleanup',()=>{
 const scene=new Scene(),fire=createVfxFlames(scene,[{x:0,y:0,z:0}],0xffaa00)
 let material=0,geometry=0,mesh=0
 fire.mesh.material.addEventListener('dispose',()=>material++)
 fire.mesh.geometry.addEventListener('dispose',()=>geometry++)
 fire.mesh.addEventListener('dispose',()=>mesh++)
 fire.mesh.material.dispose()
 fire(9)
 assert.equal(fire.mesh.material.uniforms.time.value,0,'disposed field cannot resume')
 fire.dispose();fire.dispose()
 assert.deepEqual([material,geometry,mesh],[1,1,1])
 assert.equal(scene.children.length,0)
})
