import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {rigidWorld,createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {prototypePhysicalMaterials} from '@travessia/engine/physical-materials'
await prepareCharacters()
const sand=prototypePhysicalMaterials['river-sand'],soil=prototypePhysicalMaterials['dry-loam'],stone=prototypePhysicalMaterials['fractured-scree'],legacy={...soil,friction:.65,restitution:0}
const datum={height:()=>0,step:1,resolution:24}
const patch=(left,right)=>({vertices:Float32Array.from([left,0,-4,left,0,4,right,0,4,right,0,-4]),indices:Uint32Array.from([0,1,2,0,2,3])})
function fixture(left,right,f){
 const c=characterWorld(datum,{streamedTerrain:true,terrainOcclusion:true}),r=rigidWorld(datum,{streamedTerrain:true,terrainOcclusion:true})
 const ports=createTerrainPortGroup([c,r])
 try{
  for(const [id,g,p] of [['left',patch(-12,0),left],['right',patch(0,12),right]])ports.addTerrain(id,g.vertices,g.indices,p)
  c.sync([]);assert.equal(ports.terrainCount,2)
  for(const [id,profile] of [['left',left],['right',right]]){
   const actual=r.terrainMaterial(id);assert.equal(actual.mode,profile?'mechanical':'uniform-fallback')
   assert.deepEqual(actual.profile,profile??null);assert.ok(Object.isFrozen(actual))
   assert.ok(Math.abs(actual.friction-(profile?.friction??.65))<1e-6)
   assert.ok(Math.abs(actual.restitution-(profile?.restitution??0))<1e-6)
  }
  return f(c,r)
 }finally{ports.dispose();assert.equal(c.terrainCount,0);assert.equal(r.terrainCount,0);c.dispose();r.dispose()}
}
function box(r,x){r.add({id:1,shape:'box',x,y:0,z:0,halfX:.3,halfZ:.3,height:.6,mass:1,friction:.6,restitution:.8,dynamic:true,solid:true})}
function slide(left,right,x){
 return fixture(left,right,(_c,r)=>{
  box(r,x);for(let i=0;i<40;i++)r.step()
  const before=r.pose(1).x;assert.equal(r.impulse(1,4,0),true)
  for(let i=0;i<120;i++)r.step()
  return r.pose(1).x-before
 })
}
function bounce(profile){
 return fixture(profile,profile,(_c,r)=>{
  r.add({id:1,shape:'ball',x:3,y:2.7,z:0,r:.3,height:.6,mass:1,friction:.6,restitution:.8,dynamic:true})
  let prior=0,landed=false,peak=0,maxRiseSpeed=0
  for(let i=0;i<180;i++){r.step();const s=r.capture(1),vy=s.linear.y;if(prior<0&&vy>0)landed=true;if(landed){peak=Math.max(peak,s.translation.y);maxRiseSpeed=Math.max(maxRiseSpeed,vy)}prior=vy}
  return {peak,maxRiseSpeed}
 })
}
function seam(left,right){
 return fixture(left,right,(c,r)=>{
  box(r,-1.5);for(let i=0;i<40;i++)r.step();r.impulse(1,9,0)
  const rigid=[],kcc=[],actor={x:-1,y:0,z:0,r:.36,vx:0,vz:0,vy:0,grounded:true}
  for(let i=0;i<120;i++){
   if(i<24){r.step();rigid.push(r.capture(1))}
   c.step(actor,1/60,{dx:.025,dz:0,onSupport:n=>kcc.push(n)})
  }
  assert.ok(actor.x>1.9&&actor.grounded&&kcc.filter(Boolean).every(n=>n.y>.999))
  assert.equal(c.clearSegment({x:0,y:2,z:0},{x:0,y:-1,z:0}),false)
  assert.equal(r.clearSegment({x:0,y:2,z:0},{x:0,y:-1,z:0}),false)
  const before={...actor},adopt=c.probeAdoption(actor,1/60,{dx:.02,dz:0});assert.ok(adopt?.grounded);assert.deepEqual(actor,before)
  const seam=rigid.filter(s=>Math.abs(s.translation.x)<.65),worstY=Math.max(...seam.map(s=>Math.abs(s.translation.y-.3)))
  assert.ok(seam.length>=5&&rigid.at(-1).translation.x>.65)
  assert.ok(seam.every((s,i)=>!i||s.translation.x>seam[i-1].translation.x))
  return {rigid,actor,kcc,adopt,worstY}
 })
}
test('actual native homogeneous terrain port supports canonical sand/soil/stone and unchanged legacy physics',()=>{
 const s=slide(sand,stone,-8),g=slide(soil,soil,-8),t=slide(sand,stone,4)
 assert.ok(s>g&&g>t,JSON.stringify({s,g,t}))
 assert.equal(slide(undefined,undefined,-8),slide(legacy,legacy,-8))
 const soft=bounce(soil),hard=bounce(stone),old=bounce(undefined)
 assert.ok(hard.maxRiseSpeed>soft.maxRiseSpeed&&hard.peak>soft.peak)
 assert.equal(old.maxRiseSpeed,0)
 const a=seam(undefined,undefined),b=seam(legacy,legacy),mixed=seam(sand,stone)
 assert.deepEqual(a,b,'explicit original coefficients preserve exact entire native trace')
 assert.deepEqual(mixed.actor,a.actor);assert.deepEqual(mixed.kcc,a.kcc);assert.deepEqual(mixed.adopt,a.adopt)
 assert.ok(mixed.worstY<=a.worstY+.002)
 console.log('Native wrapper terrain mechanics',JSON.stringify({sand:s,soil:g,stone:t,soft,hard,old,legacySeam:a.worstY,mixedSeam:mixed.worstY}))
})
test('optional profile validates before any registration and rejected native second port rolls back',()=>{
 const r=rigidWorld(datum,{streamedTerrain:true}),g=patch(-6,6)
 let calls=0,received
 const refusing={addTerrain(_id,v,i,p){calls++;assert.equal(v,g.vertices);assert.equal(i,g.indices);received=p;throw Error('second port refuses')},removeTerrain(){throw Error('unregistered port removal')}}
 const group=createTerrainPortGroup([r,refusing])
 try{
  assert.throws(()=>group.addTerrain('bad',g.vertices,g.indices,{...sand,roughness:.4}),/Invalid mechanical/)
  assert.equal(calls,0);assert.equal(r.terrainCount,0);assert.equal(group.terrainCount,0)
  assert.throws(()=>r.addTerrain('bad',g.vertices,g.indices,{...sand,friction:5}),/Invalid mechanical/)
  assert.equal(r.terrainCount,0)
  assert.throws(()=>group.addTerrain('a',g.vertices,g.indices,sand),/second port refuses/)
  assert.equal(calls,1);assert.deepEqual(received,sand);assert.ok(Object.isFrozen(received))
  assert.equal(group.failed,null);assert.equal(group.pendingCleanup,0);assert.equal(group.terrainCount,0);assert.equal(r.terrainCount,0)
  r.addTerrain('a',g.vertices,g.indices,stone)
  assert.throws(()=>r.addTerrain('a',g.vertices,g.indices,sand),/Invalid streamed/)
  assert.equal(r.terrainCount,1);assert.equal(r.removeTerrain('a'),true);assert.equal(r.terrainMaterial('a'),null)
 }finally{group.dispose();r.dispose()}
})
