import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {torchSmokePresenter,torchSmokeRequested} from '../src/torch-smoke.js'
import {createVfxFlames} from '@travessia/engine/vfx'
test('optional torch smoke uses real visible anchor, continuous bounded shared pool and retires resources',()=>{
 assert(torchSmokeRequested(''));assert(torchSmokeRequested('?torchSmoke=0'));assert(torchSmokeRequested('?hotAir=1'));assert(torchSmokeRequested('',true));assert(!torchSmokeRequested('?torchSmoke=0',true));assert.equal(torchSmokePresenter(new T.Scene(),[],1),null)
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,16/9,.05,300),fires=[]
 for(let i=0;i<8;i++){const halo=new T.Group();halo.position.set(i*.25,1,-5-i);scene.add(halo);fires.push({halo,x:i*.25,y:.86,z:-5-i,combustionY:.60})}
 assert.equal(torchSmokePresenter(scene,fires,0),null)
 const p=torchSmokePresenter(scene,fires,1),root=p.root,mesh=root.children.find(m=>m.name==='VFX · Organic smoke'),geometry=mesh.geometry,atlas=mesh.material.uniforms.atlas.value
 const flames=createVfxFlames(scene,fires,0xff6f1c),matrix=new T.Matrix4()
 flames.mesh.getMatrixAt(0,matrix);assert(Math.abs(matrix.elements[13]-fires[0].combustionY)<1e-6)
 assert.equal(root.userData.excludeReflection,true);assert(root.renderOrder<flames.mesh.renderOrder);flames.dispose()
 for(let i=0;i<15;i++)p.update(1/60,cam,1)
 const pos=geometry.attributes.centerRadius
 const tint=geometry.attributes.tint
 assert(geometry.instanceCount>0)
 for(let i=0;i<geometry.instanceCount;i++){
  assert(pos.getY(i)>=.55&&pos.getY(i)<1.1,'fresh smoke starts at fuel not upper halo')
  assert(tint.getW(i)>.10,'new smoke already visible around fuel edge')
  const source=fires.reduce((a,b)=>Math.hypot(pos.getX(i)-b.x,pos.getZ(i)-b.z)<Math.hypot(pos.getX(i)-a.x,pos.getZ(i)-a.z)?b:a)
  const radius=Math.hypot(pos.getX(i)-source.x,pos.getZ(i)-source.z)
  assert(radius>.08&&radius<.32,'fuel rim emission, not central high halo')
 }
 for(let i=0;i<2050;i++){
  p.update(1/60,cam,i>900?2:1)
  assert(p.stats.sources<=3&&p.stats.particles<=90&&p.stats.effects<=6&&p.stats.drawCalls<=1)
 }
 assert.equal(p.stats.sources,3);assert(p.stats.drawCalls===1&&p.stats.particles>10)
 assert.equal(mesh.geometry,geometry);assert.equal(mesh.material.uniforms.atlas.value,atlas)
 assert.equal(p.stats.droppedEffects,0);assert.equal(p.stats.droppedParticles,0)
 p.update(1/60,cam,1,false);assert.equal(p.stats.particles,0);assert.equal(p.stats.sources,0);assert.equal(mesh.visible,false)
 for(const f of fires)f.halo.visible=false
 p.update(1/60,cam,1,true);assert.equal(p.stats.sources,0)
 p.dispose();assert(!scene.children.includes(root))
})
