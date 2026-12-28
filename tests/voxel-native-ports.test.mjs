import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {rigidWorld,createTerrainPortGroup} from '@travessia/engine/rigid-bodies'
import {createVoxelEditAdmission} from '@travessia/engine/voxel-edit-admission'
await prepareCharacters()
const datum={height:()=>0,step:1,resolution:24}
const geometry=(wall=true)=>({vertices:Float32Array.from([-6,0,-6,-6,0,6,6,0,6,6,0,-6,...(wall?[0,0,-4,0,0,4,0,3,4,0,3,-4]:[])]),
 indices:Uint32Array.from([0,1,2,0,2,3,...(wall?[4,5,6,4,6,7]:[])])})
const a={x:-3,y:1,z:0},b={x:3,y:1,z:0}
const bounds=(x,y,z)=>({min:[x-.3,y-.3,z-.3],max:[x+.3,y+.3,z+.3]})
test('existing native ports share actual streamed geometry, opt-in ray immediately and no legacy LOS changes',()=>{
 const char=characterWorld(datum,{streamedTerrain:true,terrainOcclusion:true})
 const rigid=rigidWorld(datum,{streamedTerrain:true,terrainOcclusion:true})
 const legacy=characterWorld(datum,{streamedTerrain:true})
 const group=createTerrainPortGroup([char,rigid,legacy])
 try{
  const g=geometry();group.addTerrain('a',g.vertices,g.indices)
  assert.equal(char.clearSegment(a,b),false);assert.equal(rigid.clearSegment(a,b),false)
  assert.equal(legacy.clearSegment(a,b),true)
  char.sync([]);legacy.sync([])
  assert.equal(char.toolOcclusion(a,b,.04)?.blocking,true)
  const body={x:-2,y:0,z:0,r:.3,vx:0,vz:0,vy:0,grounded:false}
  rigid.add({id:1,shape:'ball',x:-2,y:2,z:1,r:.3,height:.6,dynamic:true,solid:true})
  for(let i=0;i<120;i++){char.step(body,1/60,{dx:.04,dz:0});rigid.step()}
  assert.ok(body.x<-.25&&body.grounded,JSON.stringify(body))
  assert.ok(rigid.pose(1).y<.05&&rigid.pose(1).y>-.05,JSON.stringify(rigid.pose(1)))
  const oldPose=rigid.pose(1),oldBody={...body}
  const empty=geometry(false);group.addTerrain('b',empty.vertices,empty.indices);group.removeTerrain('a')
  assert.equal(char.clearSegment(a,b),true);assert.equal(rigid.clearSegment(a,b),true)
  assert.deepEqual(rigid.pose(1),oldPose);assert.deepEqual(body,oldBody)
  assert.equal(char.terrainCount,1);assert.equal(rigid.terrainCount,1)
  for(let i=0;i<100;i++){char.step(body,1/60,{dx:.04,dz:0});rigid.step()}
  assert.ok(body.x>2&&body.grounded,JSON.stringify(body))
  assert.ok(rigid.pose(1).y<.05&&rigid.pose(1).y>-.05)
 }finally{group.dispose();char.dispose();rigid.dispose();legacy.dispose()}
})
test('conservative edit admission uses current absolute actor feet and live exact rigid shape query',()=>{
 const rigid=rigidWorld(datum,{streamedTerrain:true,terrainOcclusion:true})
 try{
  rigid.add({id:1,shape:'ball',x:0,y:2,z:0,r:.4,height:.8,dynamic:true,solid:true})
  rigid.add({id:2,shape:'box',x:4,y:0,z:0,halfX:.4,halfZ:.5,height:2,sensor:true})
  let actors=[{x:2,y:0,z:0,r:.3,height:1.8}]
  const allow=createVoxelEditAdmission({actors:()=>actors,rigidWorld:rigid})
  function req(bounds,mode='fill'){return allow({bounds,mode})}
  assert.equal(req(bounds(2,1,0)),false);assert.equal(req(bounds(0,2.4,0)),false)
  assert.equal(req(bounds(4,1,0)),true);assert.equal(req(bounds(-4,1,0)),true)
  assert.equal(req(bounds(2,1,0),'dig'),false)
  actors=[{x:-4,y:0,z:0,r:.3,height:1.8}]
  assert.equal(req(bounds(2,1,0)),true);assert.equal(req(bounds(-4,1,0)),false)
  assert.equal(createVoxelEditAdmission({actors:()=>actors,rigidWorld:null})({mode:'fill',bounds:bounds(2,1,0)}),true)
  assert.equal(req({min:[0,1,2],max:[0,2,4]}),false)
  assert.throws(()=>createVoxelEditAdmission({actors:()=>[]}))
  rigid.step();assert.equal(rigid.occupiesBounds(bounds(0,2.4,0)),true)
 }finally{rigid.dispose()}
})
