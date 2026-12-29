import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group,Texture,Sprite,SpriteMaterial,AdditiveBlending,Color,Vector3} from 'three'
import {compileVfx,createVfx,createVfxHalo} from '@travessia/engine/vfx'
const make=(patch={})=>compileVfx({version:2,id:'halo-proof',components:[{id:'halo',type:'textureHalo',socket:'center',texture:'light',size:2.7,color:'#ff4617',opacity:.7,duration:3,...patch}]})
test('persistent native texture halo matches existing attached Sprite and material exactly; texture remains borrowed',()=>{
 const scene=new Scene(),root=new Group(),tex=new Texture(),pos={x:2,y:3,z:4}
 scene.add(root)
 const old=new Sprite(new SpriteMaterial({map:tex,color:'#ff4617',blending:AdditiveBlending,depthWrite:false,opacity:.7,transparent:true}))
 root.add(old);old.position.copy(pos);old.scale.set(2.7,2.7,1)
 const next=createVfxHalo(root,{texture:tex,color:'#ff4617',position:pos,size:2.7,opacity:.7})
 assert(next.isSprite&&next.parent===root)
 assert.deepEqual(next.position.toArray(),old.position.toArray());assert.deepEqual(next.scale.toArray(),old.scale.toArray())
 for(const f of ['map','blending','depthWrite','opacity','transparent','fog','depthTest','toneMapped'])assert.equal(next.material[f],old.material[f])
 assert(next.material.color.equals(old.material.color))
 let disposed=0;tex.addEventListener('dispose',()=>disposed++)
 next.removeFromParent();next.material.dispose();assert.equal(disposed,0)
})
test('graph halo references only a borrowed texture, updates native sprite, caps and recycles, never disposes map',()=>{
 const scene=new Scene(),tex=new Texture(),second=new Texture(),center=new Vector3(1,2,3)
 let maps=0,materials=0;tex.addEventListener('dispose',()=>maps++);second.addEventListener('dispose',()=>maps++)
 const fx=createVfx(scene,{halos:1,textures:{light:tex,second}})
 try{
  const input=make(),id=fx.play(input,{sockets:{center}})
  fx.update(.1);const root=scene.getObjectByName('VFX textured halo')
  assert(root?.isSprite&&root.visible);assert.equal(root.material.map,tex)
  assert(root.material.color.equals(new Color('#ff4617')));assert.equal(root.material.opacity,.7)
  root.material.addEventListener('dispose',()=>materials++)
  assert.equal(fx.stats.halos,1);assert.equal(fx.stats.drawCalls,1)
  center.set(5,6,7);fx.update(.1);assert.deepEqual(root.position.toArray(),[5,6,7])
  const other=fx.play(make({texture:'second'}),{sockets:{center}})
  fx.update(.1);assert.equal(fx.stats.halos,1);assert(fx.stats.droppedHalos>0)
  fx.stop(id);fx.update(.1);assert.equal(scene.getObjectByName('VFX textured halo'),root);assert.equal(root.material.map,second)
  fx.stop(other);fx.update(.1);assert.equal(root.visible,false)
  assert.throws(()=>fx.play(make({texture:'missing'}),{sockets:{center}}))
  assert.throws(()=>make({texture:'https://example.com/a'}))
  assert.throws(()=>make({type:'core'}))
  fx.reset();assert.equal(fx.stats.halos,0)
 }finally{fx.dispose()}
 assert.equal(materials,1);assert.equal(maps,0);assert.equal(scene.children.length,0)
 assert.throws(()=>createVfx(scene,{textures:{light:'https://example.com/x'}}))
 assert.throws(()=>createVfx(scene,{halos:513}))
})

test('optional finite halo envelope preserves default projection, depth test and texture ownership',()=>{
 const scene=new Scene(),tex=new Texture()
 const erect=(depthEnvelope,size=4.2)=>createVfxHalo(scene,{texture:tex,depthEnvelope,size})
 const plain=erect(0),envelope=erect(.6)
 assert.equal(plain.material.userData.vfxDepthEnvelope,undefined)
 assert.equal(envelope.material.userData.vfxDepthEnvelope,.6)
 for(const k of ['map','depthTest','depthWrite','opacity','blendMode','fog','transparent'])assert.equal(envelope.material[k],plain.material[k],k)
 assert.equal(envelope.material.depthTest,true);assert.equal(envelope.material.depthWrite,false)
 assert.deepEqual(envelope.scale.toArray(),plain.scale.toArray())
 const fake={uniforms:{},vertexShader:'#include <common>\ngl_Position = projectionMatrix * mvPosition;'}
 envelope.material.onBeforeCompile(fake)
 assert.equal(fake.uniforms.vfxDepthEnvelope.value,.6)
 assert.ok(fake.vertexShader.includes('nearClip.xy=gl_Position.xy*(nearClip.w/gl_Position.w)'))
 assert.notEqual(envelope.material.customProgramCacheKey(),plain.material.customProgramCacheKey())
 for(const p of [NaN,-.1,3])assert.throws(()=>erect(p))
 assert.throws(()=>erect(.6,1))
})
