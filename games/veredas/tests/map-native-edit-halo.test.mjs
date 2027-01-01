import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three'
import {voxelGeometry} from '@travessia/engine/voxel-world'
import {openWorld,generate} from '../src/world.js'
import {createMapWaterAuthority,createMiniMapRaster,paintValleyMap} from '../src/local-map.js'
import {riverSurfaceAt} from '../src/land.js'
const sky={source:{sampleAt:()=>({rain:0})}}
const green='#95ad69',rock='#737965'
function material(w,x,z,mat){
 const meshes=[...w.active.values()].filter(p=>!p.lod).map(p=>new Mesh(voxelGeometry(p.mesh),[mat,mat,mat]))
 try{
  const hits=new Raycaster(new Vector3(x,8,z),new Vector3(0,-1,0)).intersectObjects(meshes,false).filter(h=>h.face.normal.y>0)
  assert.equal(hits.length,1,'one actual upward material, not a seam tie')
  return {id:hits[0].face.materialIndex,y:hits[0].point.y}
 }finally{meshes.forEach(m=>m.geometry.dispose())}
}
function chart(w,a){
 const cells=[],t=performance.now()
 paintValleyMap({fillRect(x,y){cells[x/4*80+y/4]=this.fillStyle},beginPath(){},arc(){},fill(){},stroke(){}},
  {land:w.land,player:w.player,markers:[],sky,authority:a})
 return {cells,pixel:cells[58*80+42],ms:performance.now()-t}
}
for(const seed of [1,4172])test('native dry chart observes material at the actual dirty halo beyond rounded two cells: '+seed,async()=>{
 const w=await openWorld(generate(seed)),mat=new MeshBasicMaterial({side:DoubleSide});let reopened
 try{
  await w.settle()
  for(let i=0;i<30;i++)assert(w.step(0,0))
  // Real KCC reaches the fractional chart sample; no test pose injection.
  const px=seed===1?3.30:3.375,pz=3.12508
  for(let i=0;i<100;i++){
   const dx=px-w.player.x,dz=pz-w.player.z,d=Math.hypot(dx,dz)
   if(d<1e-7)break
   assert(w.step(dx*Math.min(d,.025)/d,dz*Math.min(d,.025)/d))
  }
  assert(w.player.grounded)
  const x=w.player.x-1,z=w.player.z+1,center=w.top(1.5,2.25).center
  assert.deepEqual(center,[2,4,3])
  assert.equal(riverSurfaceAt(w.land,x,z),null)
  // The old rounded radius excluded this real sample.
  assert(Math.round(z/.75)-center[2]>2)
  let dryCalls=0
  const adapter={land:w.land,active:w.active,pages:w.pages,get changed(){return w.changed},
   surface(x,z){if(riverSurfaceAt(w.land,x,z)===null)dryCalls++;return w.surface(x,z)}}
  const a=createMapWaterAuthority(adapter),r=createMiniMapRaster(),mini=()=>r(w.land,w.player.x,w.player.z,a)
  const initial=chart(w,a),before=material(w,x,z,mat),first=mini(),old=w.snapshot()
  assert.equal(before.id,1);assert.equal(initial.pixel,green);assert.equal(a.token(x,z),'')
  assert.equal(mini(),first);assert.equal(dryCalls,0)
  const request={mode:'dig',center,revision:w.pages.revision,workBudget:1e5}
  assert.deepEqual(w.pages.prepare(request).keys,['-1,0','0,0'])
  function edited(world,authority){
   const hit=material(world,x,z,mat),c=chart(world,authority)
   assert.equal(hit.id,2);assert.equal(c.pixel,rock);assert.match(authority.token(x,z),/^m:/)
   assert(Math.abs(world.surface(x,z).y-hit.y)<.002)
   return {hit,c}
  }
  assert.throws(()=>w.atomic(()=>{w.edit(request);edited(w,a)},()=>{throw Error('quota')}),/quota/)
  assert.deepEqual(w.snapshot(),old)
  assert.deepEqual(material(w,x,z,mat),before);assert.equal(chart(w,a).pixel,green);assert.equal(a.token(x,z),'')
  const lot=w.edit(request),after=edited(w,a),changed=mini()
  assert.equal(mini(),changed);assert(changed.samples<first.samples/4)
  const nativeDry=Array.from({length:120},(_,i)=>Array.from({length:80},(_,j)=>a.token(w.player.x+(i-60)*.5,w.player.z+(j-40)*.5).startsWith('m:')))
   .flat().filter(Boolean).length
  assert(nativeDry>56&&nativeDry<=169,'bounded local chart halo, not all resident tiles')
  assert.equal(dryCalls,0,'edited dry chart must not issue redundant native physical casts')
  const saved=w.snapshot();reopened=await openWorld(JSON.parse(JSON.stringify(saved)));await reopened.settle()
  assert.deepEqual(reopened.snapshot(),saved)
  assert.deepEqual(edited(reopened,createMapWaterAuthority(reopened)).hit,after.hit)
  await w.settle({x:-90,z:80})
  assert.equal(a.token(x,z),'');assert.equal(chart(w,a).pixel,green)
  await w.settle();assert.deepEqual(edited(w,a).hit,after.hit)
  w.edit({mode:'fill',center,revision:w.pages.revision,ticket:lot.ticket,workBudget:1e5})
  assert.deepEqual(w.pages.snapshot().deltas,[]);assert.deepEqual(material(w,x,z,mat),before)
  assert.equal(a.token(x,z),'');assert.deepEqual(chart(w,a).cells,initial.cells)
  assert.deepEqual(mini().tiles,first.tiles)
  console.log('GE63_MAP_HALO',JSON.stringify({seed,x,z,before,after:after.hit,oldColor:initial.pixel,newColor:after.c.pixel,
   initialMs:initial.ms,editedMs:after.c.ms,nativeDry,changedColors:after.c.cells.filter((v,i)=>v!==initial.cells[i]).length,
   miniSamples:changed.samples,initialSamples:first.samples,dryCalls,rollback:true,reopen:true,restored:true}))
 }finally{reopened?.dispose();w.dispose();mat.dispose()}
})
