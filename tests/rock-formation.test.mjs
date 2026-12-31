import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three'
import {rockFormation,rockHistoryAt,rockTypes} from '@travessia/engine/rock-formation'
import {rockGeometry,rockSurfaceSteps} from '@travessia/engine/rock-surface'
import {surfaceBakeCache,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {sweepSolidContact} from '@travessia/engine/character-controller'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

const input={seed:241,radius:2,height:3,type:'shale',resolution:18,yaw:.734}
const bare=rockHistoryAt(null,1,2)
const record={...bare,age:630,water:.32,rock:.44,exposure:.89,weathering:.8,sediment:.026,
 rainWear:.076,riverWear:.103,windWear:.033,wear:.212,windX:.61,windZ:-.12}
function geometry(m){
 const vertices=m.vertices,faces=m.indices,edges=new Map(),delta=new Map()
 const point=k=>new Vector3().fromArray(vertices,faces[k]*3)
 let volume=0
 for(let i=0;i<faces.length;i+=3){
  const a=point(i),b=point(i+1),c=point(i+2)
  volume+=a.dot(b.clone().cross(c))/6
  assert.ok(b.sub(a).cross(c.sub(a)).length()>0)
  for(let j=0;j<3;j++){
   const x=faces[i+j],y=faces[i+(j+1)%3],key=Math.min(x,y)+':'+Math.max(x,y)
   edges.set(key,(edges.get(key)??0)+1)
   delta.set(key,(delta.get(key)??0)+(x>y?1:-1))
  }
 }
 for(const [key,n] of edges){assert.equal(n,2);assert.equal(delta.get(key),0)}
 assert.ok(volume>0)
 for(let i=0;i<vertices.length;i+=3){
  assert.ok(Math.abs(vertices[i+1])<=m.half+1e-6)
  assert.ok(Math.hypot(vertices[i],vertices[i+2])<=m.r)
  assert.ok(Math.abs(new Vector3().fromArray(m.normals,i).length()-1)<1e-5)
 }
 return volume
}

test('sealed, oriented rock hulls including saddle arcs and decor resolutions',()=>{
 for(const type of Object.keys(rockTypes)){
  for(const [seed,resolution] of [[12,11],[18,30]]){
   const source={...input,seed,type,resolution}
   const a=rockFormation(source),b=rockFormation({...source,history:record})
   assert.ok(geometry(a)>geometry(b))
   assert.notDeepEqual(a.indices,b.indices)
  }
 }
})

test('static structure consumes historical fields independently and preserves protected sites',()=>{
 const at=row=>rockHistoryAt({surfaceMaterialAt:()=> 'stone',genesis:{age:630,sampleAt(x,z){
   assert.deepEqual([x,z],[2,7]);return {...row,windLoadX:row.windX,windLoadZ:row.windZ}
 }}},2,7)
 assert.deepEqual(at(record),record)
 const a=rockFormation({...input,history:record})
 for(const k of ['rainWear','riverWear','windWear','windX','windZ','exposure','water','wear','sediment','rock','age','weathering']){
  assert.notDeepEqual(rockFormation({...input,history:{...record,[k]:0}}).vertices,a.vertices,k)
 }
 const locked=at({...record,reserve:1})
 assert.equal(locked.wear+locked.windWear+locked.rainWear+locked.riverWear+locked.sediment,0)
 assert.deepEqual(rockFormation({...input,history:locked}).vertices,rockFormation(input).vertices)
 assert.deepEqual(at({...record,rain:.5,moisture:.81,moss:.72}),record)
 const b=rockFormation({...input,history:Object.fromEntries(Object.entries(record).reverse())})
 assert.equal(a.id,b.id)
 assert.deepEqual(a.vertices,b.vertices)
 assert.notDeepEqual(rockFormation({...input,type:'tuff'}).vertices,rockFormation(input).vertices)
 assert.notDeepEqual(rockFormation({...input,seed:242}).vertices,rockFormation(input).vertices)
 assert.equal(rockTypes.shale,materialCatalogue['split-shale'].recipe)
 for(const diff of [{type:'__proto__'},{resolution:41},{height:0},{seed:1.1},{history:{...record,wear:NaN}}])
  assert.throws(()=>rockFormation({...input,...diff}),RangeError)
})

test('renderer and native Rapier witness agree through cavities and yaw',()=>{
 for(const type of Object.keys(rockTypes)){
  const m=rockFormation({...input,type,history:record})
  const s=m.solid(12,7,-4),mesh=new Mesh(rockGeometry(m),new MeshBasicMaterial())
  assert.equal(mesh.geometry.attributes.position.array,s.mesh.vertices)
  assert.equal(mesh.geometry.index.array,s.mesh.indices)
  mesh.position.set(s.x,(s.bottom+s.top)/2,s.z);mesh.rotation.y=s.yaw
  mesh.updateMatrixWorld(true)
  for(let i=0;i<32;i++){
   const axis=new Vector3(Math.cos(i),.65*Math.sin(i*4),Math.sin(i)).normalize()
   const from=mesh.position.clone().addScaledVector(axis,6),to=mesh.position
   const visible=new Raycaster(from,axis.negate()).intersectObject(mesh)[0]
   const hit=sweepSolidContact(from,to,[m],0,()=>s)
   assert.ok(hit&&visible&&visible.point.distanceTo(hit)<.0001)
  }
  mesh.geometry.dispose();mesh.material.dispose()
 }
})

test('optical updates retain maps, geometry and leases with exact warm bakes',()=>{
 const cache=surfaceBakeCache(),m=rockFormation(input)
 function palette(){
  const it=rockSurfaceSteps({types:['shale','shale'],quality:0,bakeCache:cache})
  let r;do r=it.next();while(!r.done)
  return r.value
 }
 const a=palette(),b=palette()
 assert.equal(cache.stats.hits,1)
 assert.equal(a.stats.bytes,surfaceBytes(0))
 const {mesh,update}=a.create(m,{})
 const shader={uniforms:{},fragmentShader:'void main() {}',vertexShader:''}
 mesh.material.onBeforeCompile(shader)
 const old=mesh.geometry.index.array.slice()
 update({moisture:.89,sediment:.3,rain:.5,wear:.7,moss:.55})
 assert.equal(shader.uniforms.habitat.value,.55)
 assert.equal(shader.uniforms.stoneSite.value.x,.89)
 assert.deepEqual(mesh.geometry.index.array,old)
 assert.equal(shader.uniforms.stoneMap.value,a.resources[2])
 assert.deepEqual(a.resources[2].image.data,b.resources[2].image.data)
 assert.notEqual(a.resources[2],b.resources[2])
 mesh.material.dispose();mesh.geometry.dispose()
 a.dispose();a.dispose()
 assert.equal(a.stats.bytes,0)
 assert.throws(()=>a.create(m,{}))
 b.dispose();cache.dispose()
})
