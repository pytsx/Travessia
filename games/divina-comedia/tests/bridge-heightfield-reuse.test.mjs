import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from '../src/mundo.js'
import {campaignChapterField,bridgeTerrainMesh,bridgeDestinationTerrainGuard,CAMPAIGN_LINKS} from '../src/campaign-bridge-layout.js'
import {prepareCharacters,prepareHeightfieldRows,discardPreparedHeightfield,rapierTerrain,characterWorld} from '../../../engine/src/character-controller.js'
const extent=72,resolution=288
await prepareCharacters()
function receipt(field,guard=bridgeDestinationTerrainGuard(field),res=resolution,offset=-260){
 const rows=prepareHeightfieldRows(field,extent,res,guard)
 for(let z=0;z<res;z+=12)assert.ok(rows.addRows(bridgeTerrainMesh(field,offset,res,z,Math.min(res,z+12)).vertices,z,Math.min(res,z+12),offset))
 return rows.finish()
}
function compare(a,b){
 assert.equal(a.shape.nrows,b.shape.nrows);assert.equal(a.shape.ncols,b.shape.ncols)
 assert.deepEqual(a.shape.scale,b.shape.scale);assert.equal(a.shape.flags,b.shape.flags)
 assert.deepEqual(Buffer.from(a.shape.heights.buffer),Buffer.from(b.shape.heights.buffer))
}
test('prepared destination grid is byte-identical on all seven actual native chapter links',()=>{
 for(const link of CAMPAIGN_LINKS){
  const field=campaignChapterField(layout(link.to,234891+link.from).field,link.to)
  const token=receipt(field)
  assert.ok(token,link.id)
  compare(rapierTerrain(field,extent,resolution,token),rapierTerrain(field,extent,resolution))
 }
})
test('rows transpose, one-shot, changed guard, seam/offset/transform invalidation and disposal',()=>{
 let count=0,valid=true
 const f={height(x,z){count++;return x*.1+z*.02+x*z*.0005}}
 let tok=receipt(f,()=>valid,4);count=0
 const result=rapierTerrain(f,extent,4,tok);assert.equal(count,0)
 compare(result,rapierTerrain(f,extent,4,tok));assert.equal(count,25)
 tok=receipt(f,()=>valid,4);valid=false;count=0
 rapierTerrain(f,extent,4,tok);assert.equal(count,25);valid=true
 tok=receipt(f,()=>valid,4);assert.equal(discardPreparedHeightfield(tok),true);count=0
 rapierTerrain(f,extent,4,tok);assert.equal(count,25)
 const tile=(a,b,offset=-260)=>bridgeTerrainMesh(f,offset,4,a,b).vertices
 for(const corruption of ['seam','offset','x','missing']){
  const rows=prepareHeightfieldRows(f,extent,4,()=>true)
  assert.ok(rows.addRows(tile(0,2),0,2,-260))
  const next=tile(2,4,corruption==='offset'?-261:-260)
  if(corruption==='seam')next[1]+=1
  if(corruption==='x')next[0]+=1
  if(corruption!=='missing')assert.equal(rows.addRows(next,2,4,corruption==='offset'?-261:-260),false)
  assert.equal(rows.finish(),null)
 }
 tok=receipt(f,()=>true,4);const other={height:f.height};count=0
 rapierTerrain(other,extent,4,tok);assert.equal(count,25)
 tok=receipt(f,()=>true,4);count=0;rapierTerrain(f,extent,3,tok);assert.equal(count,16)
})
test('underlying delegated grid change invalidates destination receipt and resamples native authority',()=>{
 const base=layout(2,957834).field,field=campaignChapterField(base,2),guard=bridgeDestinationTerrainGuard(field)
 const token=receipt(field,guard),i=963,prior=base.heights[i]
 assert.equal(bridgeDestinationTerrainGuard(base),null);assert.equal(guard(),true)
 try{base.heights[i]+=.5;assert.equal(guard(),false);compare(rapierTerrain(field,extent,resolution,token),rapierTerrain(field,extent,resolution))}
 finally{base.heights[i]=prior}
 const fn=base.height
 try{base.height=(x,z)=>fn(x,z)+1;assert.equal(bridgeDestinationTerrainGuard(field),null)}
 finally{base.height=fn}
})
test('exact native movement and contact replay from prepared destination mouth',()=>{
 const field=campaignChapterField(layout(2,234892).field,2)
 const options={extent,resolution,bounds:{x:extent,z:extent},height:1.8,splitSupport:true}
 const a=characterWorld(field,options),b=characterWorld(field,{...options,preparedTerrain:receipt(field)})
 assert.equal(a.terrainPrepared,false);assert.equal(b.terrainPrepared,true)
 const p={x:0,z:60,y:field.height(0,60),r:.38,vx:0,vz:0,vy:0,grounded:true,support:0},q={...p}
 try{
  for(const [x,z] of [[0,60],[0,35],[3,50],[12,3],[-24,-26],[42,12]]){
   const y=field.height(x,z),from={x,z,y:y+3},to={x,z,y:y-3}
   const aa=a.sweepHeightfieldContact(from,to,.04),bb=b.sweepHeightfieldContact(from,to,.04)
   assert.ok(aa?.contactPoint);assert.deepEqual(aa,bb)
  }
  for(let n=0;n<180;n++){a.step(p,1/60,{dx:0,dz:-.06});b.step(q,1/60,{dx:0,dz:-.06});assert.deepEqual(p,q)}
  assert.ok(p.z<52,'actual movement')
 }finally{a.dispose();b.dispose()}
})
