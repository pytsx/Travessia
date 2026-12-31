// Presentation-only seam between the existing outer bark and its edge.
// Each closed rim uses one metric ribbon, with a UV seam at its closure.
// Collision vertices, plate IDs, source UVs, topology and material do not move.
import {BufferAttribute,Vector3,Vector2} from 'three'
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export function applyBarkRimCharts(geometry,bark){
 const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),normal=geometry.getAttribute('normal'),idx=Array.from(geometry.index.array),original=pos.count
 const copies=[],overrides=new Map(),metric=[],read=i=>new Vector3().fromBufferAttribute(pos,i),readUV=i=>new Vector2().fromBufferAttribute(uv,i)
 for(const panel of bark.panels){
  const start=panel.firstTriangle+panel.topTriangleCount,end=panel.firstTriangle+panel.triangleCount
  // AppendBarkShell uses two triangles per directed rim edge. Reconstruct
  // the closed cycle from those authoritative indices, never guess ordering.
  const edges=new Map(),bottoms=new Map(panel.rim.map(({top,bottom})=>[top,bottom]))
  for(let k=start;k<end;k+=2){
   const [b,a,x,c,y,z]=idx.slice(k*3,k*3+6)
   if(b!==c||x!==y||bottoms.get(a)!==x||bottoms.get(b)!==z||edges.has(a))throw Error('Invalid bark rim chart topology')
   edges.set(a,{b,k})
  }
  const first=edges.keys().next().value,ring=[];let i=first
  while(!ring.includes(i)){if(!edges.has(i))throw Error('Open bark rim');ring.push(i);i=edges.get(i).b}
  if(i!==first||ring.length!==edges.size||ring.length<3)throw Error('Non-simple bark rim')
  const lengths=[0];let uvLength=0
  for(let j=0;j<ring.length;j++){
   const a=ring[j],b=ring[(j+1)%ring.length]
   lengths.push(lengths.at(-1)+read(a).distanceTo(read(b)))
   uvLength+=readUV(a).distanceTo(readUV(b))
  }
  const scale=clamp(uvLength/Math.max(1e-8,lengths.at(-1)),.55,8),origin=readUV(first)
  // Physical side normals only: the top's original normals are untouched.
  // Duplicated seam ends get the same normal, avoiding a lighting seam.
  const sideNormals=new Map()
  for(const a of ring){sideNormals.set(a,new Vector3());sideNormals.set(bottoms.get(a),new Vector3())}
  for(let k=start;k<end;k++){
   const face=idx.slice(k*3,k*3+3),[a,b,c]=face.map(read),n=b.sub(a).cross(c.sub(a))
   for(const id of face)sideNormals.get(id).add(n)
  }
  for(const [id,n] of sideNormals)if(n.lengthSq()<1e-16)n.fromBufferAttribute(normal,id);else n.normalize()
  const pairs=[]
  for(let j=0;j<=ring.length;j++){
   const top=ring[j%ring.length],bottom=bottoms.get(top),u=origin.x+lengths[j]*scale,v=origin.y,thickness=read(top).distanceTo(read(bottom))*scale
   if(!(thickness>1e-8))throw Error('Degenerate physical bark lip')
   const t=original+copies.length;copies.push({source:top,u,v,n:sideNormals.get(top),inside:false})
   const lower={source:bottom,u,v:v+thickness,n:sideNormals.get(bottom),inside:true}
   // Lower vertices belong only to side quads. Reuse them in the render
   // mesh, duplicating a lower vertex solely at the chart's closure.
   let b
   if(j<ring.length){b=bottom;overrides.set(bottom,lower)}
   else{b=original+copies.length;copies.push(lower)}
   pairs.push([t,b])
  }
  for(let j=0;j<ring.length;j++){
   const {k}=edges.get(ring[j]),[a,x]=pairs[j],[b,y]=pairs[j+1]
   idx.splice(k*3,6,b,a,x,b,x,y)
  }
  metric.push({id:panel.id,edges:ring.length,scale,length:lengths.at(-1)})
 }
 for(const [name,attr] of Object.entries(geometry.attributes)){
  const size=attr.itemSize,array=new attr.array.constructor((original+copies.length)*size);array.set(attr.array)
  const present=(q,id)=>{
   const at=id*size
   if(name==='uv'){array[at]=q.u;array[at+1]=q.v}
   if(name==='normal'){array[at]=q.n.x;array[at+1]=q.n.y;array[at+2]=q.n.z}
   // Same existing exposed-wood blend, not a new material or sampler.
   // The inside of the bark thickness is more exposed than the outer lip.
   if(name==='barkExposure')array[at]=Math.max(array[at],q.inside?.58:.18)
  }
  for(const [id,q] of overrides)present(q,id)
  for(let j=0;j<copies.length;j++){
   const q=copies[j],at=(original+j)*size,from=q.source*size
   array.set(attr.array.subarray(from,from+size),at);present(q,original+j)
  }
  const next=new BufferAttribute(array,size,attr.normalized);next.name=attr.name;next.setUsage(attr.usage);next.gpuType=attr.gpuType;geometry.setAttribute(name,next)
 }
 geometry.setIndex(idx)
 geometry.userData.barkRimChart={originalVertices:original,renderVertices:original+copies.length,duplicateVertices:copies.length,triangles:idx.length/3,panels:metric}
 return geometry
}
