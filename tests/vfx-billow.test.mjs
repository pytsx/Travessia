import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {billowAlphaAtlas,billowBatch} from '../engine/src/vfx-billow.js'
import {compileVfx,createVfx} from '../engine/src/vfx.js'
test('organic atlas is deterministic, distinct puffs with transparent borders, one bounded alpha instance buffer',()=>{
 const a=billowAlphaAtlas(),b=billowAlphaAtlas()
 assert.deepEqual(a.data,b.data);assert.equal(a.width,256);assert.equal(a.data.byteLength,65536)
 let visible=0,interior=0
 for(let tile=0;tile<4;tile++){
  const tx=(tile%2)*128,ty=Math.floor(tile/2)*128
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
   const v=a.data[(ty+y)*256+tx+x]
   if(x===0||y===0||x===127||y===127)assert.equal(v,0)
   if(v>10)visible++;if(v>10&&v<230)interior++
  }
 }
 assert(visible>5000&&visible<60000&&interior>2000)
 assert.notDeepEqual(a.data.slice(25*256+20,25*256+100),a.data.slice(25*256+148,25*256+228))
 const p=billowBatch(4),m=p.mesh,attr=m.geometry.attributes.centerRadius.data.array,tex=m.material.uniforms.atlas.value
 assert.equal(m.material.blending,T.NormalBlending);assert(m.material.depthTest&&!m.material.depthWrite)
 assert.equal(m.userData.excludeReflection,true);assert(!m.castShadow)
 const c=new T.Color('#696864')
 for(let t=0;t<300;t++){
   p.begin();assert(p.point(new T.Vector3(1,2,3),.5,c,.3,.7,t/60));p.end()
   assert.equal(m.geometry.instanceCount,1);assert.equal(m.geometry.attributes.centerRadius.data.array,attr);assert.equal(m.material.uniforms.atlas.value,tex)
 }
 let disposed=0;tex.addEventListener('dispose',()=>disposed++);p.dispose();assert.equal(disposed,1)
})
test('billow graph reuses existing native particle pool, legacy smoke still old, one actual billow draw',()=>{
 const scene=new T.Scene(),world=createVfx(scene,{particles:64,segments:64,effects:4,spheres:1,instances:1,near:16,far:30})
 assert.equal(scene.children.some(m=>m.name==='VFX · Organic smoke'),false)
 const old=compileVfx({version:1,components:[{type:'smoke',duration:.4,rate:5}]})
 world.prepare([old]);assert.equal(scene.children.some(m=>m.name==='VFX · Organic smoke'),false)
 const recipe=compileVfx({version:2,id:'test-billow',components:[{id:'puff',type:'billow',duration:1,rate:8,life:2,blend:'alpha',size:.4,turbulence:.1,socket:'source',normal:'up'}]})
 assert.equal(recipe.components[0].type,'smoke');assert.equal(recipe.components[0].op,'billow')
 assert.throws(()=>compileVfx({version:2,id:'bad',components:[{id:'x',type:'billow',blend:'additive'}]}))
 world.prepare([recipe]);const mesh=scene.children.find(m=>m.name==='VFX · Organic smoke'),atlas=mesh.material.uniforms.atlas.value
 const id=world.play(recipe,{sockets:{source:new T.Vector3(),up:new T.Vector3(.1,1,0)}})
 for(let i=0;i<60;i++)world.update(1/60,new T.Vector3(0,1,5))
 assert(id&&world.stats.particles>0&&world.stats.particles<=64);assert.equal(world.stats.drawCalls,1);assert(mesh.visible&&mesh.geometry.instanceCount>0)
 assert.equal(mesh.material.uniforms.atlas.value,atlas)
 for(let i=0;i<180;i++)world.update(1/60,new T.Vector3(0,1,5))
 assert.equal(world.stats.effects,0);assert.equal(world.stats.particles,0);assert.equal(world.stats.drawCalls,0);assert.equal(mesh.visible,false)
 world.dispose();assert.equal(scene.children.length,0)
})
