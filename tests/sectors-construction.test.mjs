import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {sectors} from '../engine/src/sectors.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'

// Independent original definition: walk every input triangle corner in its
// authored order. The optimized builder must produce the exact same boxes
// and active index stream; no assumptions about canonical vertex topology.
function originalTiles(geo,columns,rows,dx,dz,columnMajor,padding){
 const tiles=[],pos=geo.attributes.position,point=new T.Vector3(),src=geo.index.array
 for(let z=0;z<rows;z+=dz)for(let x=0;x<columns;x+=dx){
  const bounds=new T.Box3(),ids=[]
  for(let j=z;j<Math.min(rows,z+dz);j++)for(let k=x;k<Math.min(columns,x+dx);k++){
   const index=(columnMajor?k*rows+j:j*columns+k)*6
   for(let t=0;t<6;t++){const id=src[index+t];bounds.expandByPoint(point.fromBufferAttribute(pos,id));ids.push(id)}
  }
  bounds.expandByScalar(padding);tiles.push({bounds,ids})
 }
 return tiles
}
const boxValues=b=>[...b.min.toArray(),...b.max.toArray()]
function camera(radius=300,x=0,z=0){
 const c=new T.OrthographicCamera(-radius,radius,radius,-radius,.1,1000)
 c.position.set(x,220,z);c.lookAt(x,0,z);c.updateMatrixWorld(true);return c
}
const frustum=c=>new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
function expected(tiles,view,lights,hidden=()=>false){
 const rows=tiles.map(({bounds,ids})=>({bounds,ids,visible:!view.intersectsBox(bounds)||hidden(bounds)?0:lights&&!lights.intersectsBox(bounds)?2:1}))
 const bounds=new T.Box3(),indices=[],groups=[]
 for(let pass=1;pass<=(lights?2:1);pass++){
  const first=indices.length
  for(const tile of rows)if(tile.visible===pass){indices.push(...tile.ids);bounds.union(tile.bounds)}
  if(lights&&indices.length>first)groups.push({start:first,count:indices.length-first,materialIndex:pass-1})
 }
 return {indices,groups,bounds}
}
function actual(geo,visible){
 return {indices:Array.from(geo.index.array.subarray(0,geo.drawRange.count)),groups:geo.groups.map(g=>({...g})),bounds:boxValues(visible)}
}
function check(actualValue,expectedValue){
 assert.deepEqual(actualValue.indices,expectedValue.indices)
 assert.deepEqual(actualValue.groups,expectedValue.groups)
 assert.deepEqual(actualValue.bounds,boxValues(expectedValue.bounds))
}
test('real 192×192 terrain surface: exact bounds and native index groups with 73.96% fewer vertex reads',()=>{
 const n=192,heights=Float32Array.from({length:(n+1)**2},(_,i)=>Math.sin((i%n)*.03)*2+Math.cos(i*.01))
 const geo=finishSteps(terrainSurfaceSteps({field:{resolution:n,heights},extent:144,resolution:n,maskAt:(_x,_z,ny,s)=>{s[0]=ny;s[1]=1;s[2]=1}}))
 try{
  const pos=geo.attributes.position,attributes=Object.fromEntries(Object.entries(geo.attributes).map(([k,a])=>[k,a.array.slice()]))
  const original=originalTiles(geo,n,n,4,4,false,.06),readX=pos.getX.bind(pos);let reads=0
  pos.getX=i=>{reads++;return readX(i)}
  const mesh=new T.Mesh(geo,new T.MeshPhongMaterial()),visible=new T.Box3(),lights={intersectsBox:b=>b.min.x<0}
  const choose=sectors(mesh,n,n,4,4,false,.06,lights,visible)
  assert.equal(original.reduce((s,t)=>s+t.ids.length,0),221184)
  assert.equal(reads,57600);assert.equal(reads,original.reduce((s,t)=>s+new Set(t.ids).size,0))
  const main=camera(),seen=[]
  choose(main,null,b=>{seen.push(boxValues(b));return false})
  assert.deepEqual(seen,original.map(t=>boxValues(t.bounds)))
  const mainReceipt=expected(original,frustum(main),lights)
  check(actual(geo,visible),mainReceipt)
  const mirror=frustum(camera(68,20,-18)),restore=choose.reflected(mirror)
  check(actual(geo,visible),expected(original,mirror,lights))
  restore();check(actual(geo,visible),mainReceipt)
  choose.enableGridPositionEdits()
  const id=4*(n+1)+4;pos.setY(id,220);choose.refreshPositions([id])
  // Recreate independent original index topology, not the compacted buffer.
  const copy=new T.PlaneGeometry(288,288,n,n).rotateX(-Math.PI/2)
  copy.attributes.position.array.set(pos.array)
  const updated=originalTiles(copy,n,n,4,4,false,.06);copy.dispose()
  // A different mask forces the existing aggregate visibleBounds compact
  // path. Refreshing aggregate bounds without a mask change is a separate
  // pre-existing issue, not part of construction (reproduced on baseline).
  choose(camera(20),null,()=>false)
  choose(main,null,()=>false);check(actual(geo,visible),expected(updated,frustum(main),lights))
  for(const [name,a] of Object.entries(geo.attributes))if(name!=='position')assert.deepEqual(a.array,attributes[name])
 }finally{geo.dispose()}
})
test('partial column-major tiles and arbitrary repeated/cross-tile indices preserve original bounds and order',()=>{
 const columns=7,rows=5,dx=3,dz=2,padding=.4
 const v=[],ids=[]
 for(let x=0;x<=columns;x++)for(let z=0;z<=rows;z++)v.push(x-3,Math.sin(x)*z,z-2)
 // A noncanonical extreme referenced from a tile and a repeated index;
 // the same index identity can be reused across different tile epochs.
 v.push(45,12,-40);const extreme=v.length/3-1
 for(let x=0;x<columns;x++)for(let z=0;z<rows;z++){
  const a=x*(rows+1)+z,b=a+rows+1
  ids.push(a,b,a+1,b,b+1,a+1)
 }
 ids[0]=ids[1]=extreme;ids[6*(3*rows+1)+2]=extreme
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setIndex(ids)
 try{
  const original=originalTiles(geo,columns,rows,dx,dz,true,padding),p=geo.attributes.position,readX=p.getX.bind(p);let reads=0
  p.getX=i=>{reads++;return readX(i)}
  const visible=new T.Box3(),mesh=new T.Mesh(geo,new T.MeshBasicMaterial()),choose=sectors(mesh,columns,rows,dx,dz,true,padding,null,visible)
  assert.equal(reads,original.reduce((s,t)=>s+new Set(t.ids).size,0))
  const main=camera(),seen=[];choose(main,null,b=>{seen.push(boxValues(b));return false})
  assert.deepEqual(seen,original.map(t=>boxValues(t.bounds)))
  check(actual(geo,visible),expected(original,frustum(main),null))
  const small=frustum(camera(2,1,0)),restore=choose.reflected(small)
  check(actual(geo,visible),expected(original,small,null))
  restore();check(actual(geo,visible),expected(original,frustum(main),null))
 }finally{geo.dispose()}
})
test('large sparse position stream keeps exact per-tile identity at bounded dense scratch threshold',()=>{
 const positions=new Float32Array(262145*3),far=262144
 positions.set([-5,7,-2],0);positions.set([3,-3,5],3);positions.set([45,12,-40],far*3)
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3))
 geo.setIndex([0,0,far,far,1,0,far,far,1,1,0,far])
 try{
  const reference=originalTiles(geo,2,1,1,1,false,.1),p=geo.attributes.position,readX=p.getX.bind(p);let reads=0
  p.getX=i=>{reads++;return readX(i)}
  const visible=new T.Box3(),mesh=new T.Mesh(geo,new T.MeshBasicMaterial()),choose=sectors(mesh,2,1,1,1,false,.1,null,visible)
  assert.equal(reads,6);const eye=camera()
  choose(eye);check(actual(geo,visible),expected(reference,frustum(eye),null));mesh.material.dispose()
 }finally{geo.dispose()}
})
test('oversized sparse tile falls back to exact repeated corner reads without unbounded dense scratch',()=>{
 const columns=3000,rows=1,positions=new Float32Array(262145*3),far=262144
 positions.set([-5,7,-2],0);positions.set([3,-3,5],3);positions.set([45,12,-40],far*3)
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(positions,3))
 geo.setIndex(new T.BufferAttribute(Uint32Array.from({length:columns*rows*6},(_,i)=>[0,far,1][i%3]),1))
 try{
  const reference=originalTiles(geo,columns,rows,columns,rows,false,0),p=geo.attributes.position,readX=p.getX.bind(p);let reads=0
  p.getX=i=>{reads++;return readX(i)}
  const visible=new T.Box3(),mesh=new T.Mesh(geo,new T.MeshBasicMaterial()),choose=sectors(mesh,columns,rows,columns,rows,false,0,null,visible)
  assert.equal(reads,columns*rows*6)
  const eye=camera();choose(eye);check(actual(geo,visible),expected(reference,frustum(eye),null));mesh.material.dispose()
 }finally{geo.dispose()}
})
