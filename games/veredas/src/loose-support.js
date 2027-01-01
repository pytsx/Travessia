// Static loose-resource placement on the same committed native terrain.
// No integration clock or new rigid body: a changed ground contact may
// reseat an existing authored item vertically, with its identity/yaw intact.
import {Box3,Vector3} from '@travessia/engine/three'
import {loose} from './item-models.js'
import {cell,size} from './land.js'

const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
const yAt=(t,p)=>(t[0][1]*cross(t[1],t[2],p)+t[1][1]*cross(t[2],t[0],p)+t[2][1]*cross(t[0],t[1],p))/cross(...t)
function clip(poly,distance){
 const out=[]
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],u=distance(a),v=distance(b)
  if(u>=0)out.push(a)
  if((u>=0)!==(v>=0)){const t=u/(u-v);out.push(a.map((p,j)=>p+t*(b[j]-p)))}
 }
 return out
}
function footprint(q){
 const root=loose(q),triangles=[]
 root.position.set(q.x,0,q.z);root.rotation.y=q.yaw;root.updateMatrixWorld(true)
 const box=new Box3().setFromObject(root)
 root.traverse(m=>{
  if(!m.isMesh)return
  const p=m.geometry.attributes.position,idx=m.geometry.index
  for(let i=0;i<(idx?.count??p.count);i+=3){
   const t=[0,1,2].map(j=>new Vector3().fromBufferAttribute(p,idx?idx.getX(i+j):i+j).applyMatrix4(m.matrixWorld).toArray())
   if(Math.abs(cross(...t))>1e-10)triangles.push(t)
  }
 })
 return {box,triangles}
}
// A triangle pair's affine height difference attains its maximum at an
// overlap vertex. Checking the actual object, not only its center or box,
// avoids lowering a long bundle through a surviving bank.
function firstContact({box,triangles},meshes){
 let top=-Infinity
 for(const {vertices:v,indices:idx} of meshes)for(let i=0;i<idx.length;i+=3){
  const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
  if(Math.max(v[a],v[b],v[c])<box.min.x||Math.min(v[a],v[b],v[c])>box.max.x||
     Math.max(v[a+2],v[b+2],v[c+2])<box.min.z||Math.min(v[a+2],v[b+2],v[c+2])>box.max.z||
     Math.max(v[a+1],v[b+1],v[c+1])<cell)continue
  const t=[a,b,c].map(k=>[v[k],v[k+1],v[k+2]])
  if(cross(...t)>=-1e-10)continue
  for(const m of triangles){
   let p=m
   for(let j=0;j<3&&p.length;j++)p=clip(p,q=>-cross(t[j],t[(j+1)%3],q))
   if(!p.length)continue
   p=clip(p,q=>yAt(t,q)-cell)
   for(const q of p)top=Math.max(top,yAt(t,q)-yAt(m,q))
  }
 }
 return top
}
function keysIn(minX,maxX,minZ,maxZ){
 const keys=[]
 for(let x=Math.floor(minX/size);x<=Math.floor(maxX/size);x++)
  for(let z=Math.floor(minZ/size);z<=Math.floor(maxZ/size);z++)keys.push(x+','+z)
 return keys
}
// Match cell-mesh dirty reach: dual stencil/incidence/gradient + one
// adjacent centre for a changed excavation grade. Conservative symmetric
// radius is used only to decide whether to compare, never as support.
function affected(deltas){
 const columns=new Map()
 for(const [id] of deltas){
  const [x,,z]=id.split(',').map(Number)
  let row=columns.get(x);if(!row)columns.set(x,row=new Set())
  row.add(z)
 }
 return columns
}
// Observe only an item's actual footprint intersecting the bounded native
// dependency, not every item in a broadly dirty six-metre chunk.
function touches(columns,minX,maxX,minZ,maxZ){
 const halo=4,loX=Math.ceil(minX/cell-halo),hiX=Math.floor(maxX/cell+halo),
  loZ=Math.ceil(minZ/cell-halo),hiZ=Math.floor(maxZ/cell+halo)
 for(let x=loX;x<=hiX;x++){const row=columns.get(x);if(!row)continue
  for(let z=loZ;z<=hiZ;z++)if(row.has(z))return true
 }
 return false
}
const sameMeshes=(a,b)=>a?.length===b.length&&a.every((m,i)=>m===b[i])
export function looseSupport(pages){
 const originals=new Map(),dirtyBySnapshot=new WeakMap()
 function base(key){
  if(!originals.has(key)){
   const [x,z]=key.split(',').map(Number)
   originals.set(key,pages.mesh(x,z,0,new Map()))
   if(originals.size>24)originals.delete(originals.keys().next().value)
  }
  return originals.get(key)
 }
 // Called only at native residency/mesh publication, never from render or
 // pickup queries. Existing rows remain immutable through transaction undo.
 function prepare(active,previous,snapshot,prior){
  let dirty=dirtyBySnapshot.get(snapshot)
  if(!dirty){dirty=affected(snapshot.deltas);dirtyBySnapshot.set(snapshot,dirty)}
  const out=new Map()
  if(!dirty.size)return out
  for(const page of active.values())if(!page.lod)for(const q of page.items){
   if(q.kind==='tree')continue
   // All existing fixed-scale loose models fit within one cell of their
   // root. The exact model footprint below is the final locality test.
   if(!touches(dirty,q.x-cell,q.x+cell,q.z-cell,q.z+cell))continue
   const old=previous.get(q.id),shape=old?.shape??footprint(q),b=shape.box
   if(!touches(dirty,b.min.x,b.max.x,b.min.z,b.max.z))continue
   // Dual faces are owned by a lattice edge and can extend into a
   // neighboring chunk. Include the incident cube's full native halo.
   const keys=keysIn(b.min.x-cell,b.max.x+cell,b.min.z-cell,b.max.z+cell)
   const owners=keys.map(k=>active.get(k))
   if(!owners.every(p=>p&&!p.lod&&p.meshLod===0)){
    // Incomplete streaming is not a proof of absent ground. Keep a
    // previously certified visual pose; defer new interaction until ready.
    const published=prior?.get(page.key)
    const pose=old?old.pose:published&&!published.lod&&published.items.some(p=>p.id===q.id)?q:null
    out.set(q.id,{shape,ready:false,pose})
    continue
   }
   const meshes=owners.map(p=>p.mesh)
   if(old?.ready&&sameMeshes(old.meshes,meshes)){out.set(q.id,old);continue}
   const original=firstContact(shape,keys.map(base)),current=firstContact(shape,meshes)
   // Only loss of actual support beneath the original pose is this
   // capability's remit. Tiny perturbations or a terrain rise cannot
   // reposition a previously authored, still-contacting resource. Keep
   // the original clearance when geometry did not worsen it.
   const lost=Number.isFinite(original)&&current<Math.min(q.y,original)-1e-6
   out.set(q.id,{shape,meshes,ready:true,pose:!lost?q:Number.isFinite(current)?Object.freeze({...q,y:current}):null})
  }
  return out
 }
 return {prepare,dispose(){originals.clear()}}
}
export function loosePose(state,q,interactive=false){
 const row=state.get(q.id)
 return !row?q:interactive&&!row.ready?null:row.pose
}
