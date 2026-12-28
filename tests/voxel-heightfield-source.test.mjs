import test from 'node:test'
import assert from 'node:assert/strict'
import {bakeVoxelHeightfieldSource,voxelHeightfieldSource,compileVoxelHeightfieldSource,voxelSourceTransform} from '@travessia/engine/voxel-heightfield-source'
import {bakeSelvaVoxelProof,selvaVoxelCrop} from '../games/divina-comedia/src/selva-voxel-source.js'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {createHash} from 'node:crypto'
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
test('bounded canonical heightfield import bakes only explicit data, rejects malformed/executable/oversized, local signed samples and coordinate roundtrip',()=>{
 const source=bakeVoxelHeightfieldSource({origin:[-4,-2,40],chunks:[1,1,1],cellSize:1,paletteSize:2,deepMaterial:1,heightAt:x=>1+x*.1,materialAt:(x,z)=>z>44?1:0})
 assert.equal(source.heightsQ.length,81);assert.ok(Object.isFrozen(source.heightsQ)&&Object.isFrozen(source.origin))
 assert.deepEqual(voxelHeightfieldSource(JSON.parse(JSON.stringify(source))),source)
 const field=compileVoxelHeightfieldSource(source)
 assert.deepEqual(field.sample(4,3,4),[-1,0]);assert.deepEqual(field.sample(4,1,4),[512,1]);assert.deepEqual(field.sample(4,4,5),[-256,1])
 assert.throws(()=>field.sample(4,9,4))
 const transform=voxelSourceTransform(source);assert.deepEqual(transform.toVoxel([0,1,44]),[0,3,0]);assert.deepEqual(transform.toSource([0,3,0]),[0,1,44])
 for(const malformed of [{...source,bad:1},{...source,version:2},{...source,chunks:[9,1,1]},{...source,heightsQ:[]},{...source,surfaceMaterials:source.surfaceMaterials.map(()=>2)},{...source,heightsQ:source.heightsQ.map(()=>0)},{...source,cellSize:0}])assert.throws(()=>voxelHeightfieldSource(malformed))
 let getter=false;const hostile={...source};Object.defineProperty(hostile,'heightsQ',{enumerable:true,get(){getter=true;return source.heightsQ}})
 assert.throws(()=>voxelHeightfieldSource(hostile));assert.equal(getter,false)
 assert.throws(()=>bakeVoxelHeightfieldSource({origin:[0,0,0],chunks:[1,1,1],cellSize:1,paletteSize:2,deepMaterial:1,heightAt:()=>100,materialAt:()=>0}))
})
test('actual seed-exact Selva bank crop, exact original props and bounded source density quantization',()=>{
 const proof=bakeSelvaVoxelProof(),again=bakeSelvaVoxelProof(),original=layout(0,234890),f=original.field
 assert.deepEqual(proof.source,again.source);assert.deepEqual(proof.objects,again.objects)
 assert.deepEqual(proof.recipe.heightfieldSource,proof.source)
 assert.equal(proof.source.heightsQ.length,625);assert.equal(proof.objects.length,10)
 assert.equal(proof.objects.filter(o=>o.kind==='tree').length,7);assert.equal(proof.objects.filter(o=>o.kind==='torch').length,2)
 assert.equal(proof.objects.filter(o=>o.kind==='rock').length,1);assert.ok(proof.objects.every(o=>o.solid))
 const source=proof.source,compiled=compileVoxelHeightfieldSource(source)
 let maxError=0,minBank=Infinity,min=Infinity,max=-Infinity,maxWalkDifference=0
 for(let iz=0;iz<=24;iz++)for(let ix=0;ix<=24;ix++){
  const x=source.origin[0]+ix,z=source.origin[2]+iz,actual=f.bed(x,z)
  const q=source.heightsQ[iz*25+ix],height=source.origin[1]+q/256
  maxError=Math.max(maxError,Math.abs(height-actual));minBank=Math.min(minBank,f.bank(x,z));min=Math.min(min,actual);max=Math.max(max,actual)
  maxWalkDifference=Math.max(maxWalkDifference,Math.abs(f.height(x,z)-actual))
  const under=compiled.sample(ix,Math.floor(q/256),iz)[0],over=compiled.sample(ix,Math.ceil(q/256)+Number(q%256===0),iz)[0]
  assert.ok(under>=-1&&over<0)
 }
 assert.ok(maxError<=1/512+1e-12);assert.ok(minBank>8);assert.equal(maxWalkDifference,0)
 assert.deepEqual(proof.start,proof.transform.toVoxel([0,f.height(0,43),43]))
 for(const o of proof.objects){
  const sourceObj=original.scenery.find(v=>v.kind===o.kind&&v.x===o.source.x&&v.z===o.source.z)
  assert.ok(sourceObj);assert.equal(o.h,sourceObj.h);assert.equal(o.r,sourceObj.r);assert.equal(o.spin,sourceObj.spin)
  assert.deepEqual([o.x,o.y,o.z],proof.transform.toVoxel([sourceObj.x,sourceObj.y,sourceObj.z]))
 }
 const counts=source.surfaceMaterials.reduce((a,m)=>(a[m]=(a[m]||0)+1,a),{})
 assert.ok(counts[0]>0&&counts[1]>0)
 console.log('Original Selva dry-bank source',JSON.stringify({crop:selvaVoxelCrop,fieldSeed:f.seed,crossing:f.crossing,counts,maxError,minBank,min,max,maxWalkDifference,samples:625,hash:hash(source),objects:proof.objects.length,start:proof.start}))
})
