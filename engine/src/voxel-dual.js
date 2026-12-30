import { hermite } from './voxel-qef.js'

// One primal edge belongs to the half-open chunk containing its lower
// endpoint. Its four cubes may include a neighbor's halo. All QEF arithmetic
// is cube-local, including the order in which Hermite data enter the solve.
const axes=[0,1,2]
const corners=Array.from({length:8},(_,k)=>axes.map(j=>(k>>j)&1))
const edges=corners.flatMap((c,i)=>axes.filter(j=>!c[j]).map(j=>[i,i+(1<<j),j]))
const faces=axes.flatMap(j=>[0,1].map(side=>({j,ids:edges.flatMap(([a,b],k)=>
  corners[a][j]===side && corners[b][j]===side?[k]:[])})))
const unit=v=>{const n=Math.hypot(...v);return n>1e-10?v.map(x=>x/n):null}
const sumNorm=hits=>unit(axes.map(j=>hits.reduce((s,h)=>s+h.n[j],0)))??hits[0].n
const zero=[0,0,0]
const quad=[0,1,3,2]
function coord(p,i,v){const q=p.slice();q[i]+=v;return q}
function area(a,b,c,u,v){
 return (b.p[u]-a.p[u])*(c.p[v]-a.p[v])-(c.p[u]-a.p[u])*(b.p[v]-a.p[v])
}
export function dualChunk(chunk,sample,position,dims,materialCount,side=8){
 const start=chunk.map(k=>k*side),stop=start.map(k=>k+side)
 const cache=new Map(),nodes=new Map(),crossings=new Map(),buckets=Array.from({length:materialCount},()=>[])
 const stride=dims[0]+1,plane=stride*(dims[1]+1)
 const id=([x,y,z])=>x+y*stride+z*plane
 const density=p=>p.some((v,i)=>v<0||v>dims[i])?-256:sample(...p)[0]
 function vertex(p){
  const k=id(p)
  if(!cache.has(k)){
   const [d,m]=sample(...p)
   cache.set(k,{p,d,m})
  }
  return cache.get(k)
 }
 const grad=a=>a.n??=axes.map(j=>density(coord(a.p,j,-1))-density(coord(a.p,j,1)))
 function crossing(a,b,j){
  const k=id(a.p)*3+j
  if(crossings.has(k))return crossings.get(k)
  const sign=a.d>0?1:-1,t=a.d/(a.d-b.d),solid=sign>0?a:b
  let n=unit(grad(a).map((v,i)=>v*(1-t)+grad(b)[i]*t))
  if(!n||n[j]*sign<.01)n=coord(zero,j,sign)
  const edge={k,j,n,t,sign,p:a.p,owner:solid.p,m:solid.m}
  crossings.set(k,edge)
  return edge
 }
 let components=0,splitCubes=0,ambiguous=0
 function cell(p){
  const values=corners.map(c=>vertex([p[0]+c[0],p[1]+c[1],p[2]+c[2]]))
  if(values.every(a=>(a.d>0)===(values[0].d>0)))return
  const hits=edges.map(([a,b,j],k)=>{
   if((values[a].d>0)===(values[b].d>0))return null
   const edge=crossing(values[a],values[b],j)
   return {k,edge,n:edge.n,q:coord(corners[a],j,edge.t),arcs:[]}
  })
  const root=h=>h.parent?root(h.parent):h
  const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)b.parent=a}
  for(const {ids,j} of faces){
   const active=ids.map(k=>hits[k]).filter(Boolean)
   if(active.length===2)join(...active)
   if(active.length!==4)continue
   // A checkerboard face never connects diagonally touching solids.
   // Split each arc as well: two cube components can reconnect on the
   // other five faces. A shared arc vertex prevents a four-use dual edge.
   ambiguous++
   for(let i=0;i<4;i++)for(let l=0;l<i;l++){
    const a=active[i],b=active[l]
    if(a.edge.owner!==b.edge.owner)continue
    join(a,b)
    const arc={p:a.q.map((x,k)=>p[k]+(x+b.q[k])*.5),n:sumNorm([a,b])}
    a.arcs[j]=b.arcs[j]=arc
   }
  }
  const groups=new Map(),links=new Map()
  for(const h of hits)if(h){
   const key=root(h)
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(h)
  }
  if(groups.size>1)splitCubes++
  for(const hs of groups.values()){
   const mean=axes.map(j=>hs.reduce((a,h)=>a+h.q[j],0)/hs.length)
   const solved=hermite(hs,mean,zero,.035)
   const q=sample.constrain&&groups.size===1?sample.constrain(p,solved):solved
   const node={p:q.map((x,j)=>p[j]+(groups.size>1?.3*x+.7*mean[j]:x)),n:sumNorm(hs)}
   for(const h of hs)links.set(h.edge.k,{node,arcs:h.arcs})
   components++
  }
  nodes.set(id(p),links)
 }
 for(let z=Math.max(0,start[2]-1);z<stop[2];z++)
  for(let y=Math.max(0,start[1]-1);y<stop[1];y++)
   for(let x=Math.max(0,start[0]-1);x<stop[0];x++)cell([x,y,z])
 for(const e of crossings.values()){
  if(e.p.some((v,j)=>v<start[j]||v>=stop[j]))continue
  const u=(e.j+1)%3,v=(e.j+2)%3
  const ring=quad.map(mask=>{
   const p=e.p.slice()
   if(mask&1)p[u]--
   if(mask&2)p[v]--
   const h=nodes.get(id(p))?.get(e.k)
   if(!h)throw Error('Incomplete dual halo')
   return h
  })
  const [a,b,c,d]=ring.map(r=>r.node)
  const arcs=ring.map((r,i)=>r.arcs[i%2?v:u])
  const put=(a,b,c)=>buckets[e.m].push({points:e.sign>0?[a,b,c]:[a,c,b],edge:e})
  const ac=Math.min(area(a,b,c,u,v),area(a,c,d,u,v))
  const bd=Math.min(area(a,b,d,u,v),area(b,c,d,u,v))
  if(arcs.some(Boolean)||Math.max(ac,bd)<1e-6){
   const center={p:coord(e.p,e.j,e.t),n:e.n}
   for(let i=0;i<4;i++){
    const p=ring[i].node,q=ring[(i+1)%4].node
    if(arcs[i]){put(center,p,arcs[i]);put(center,arcs[i],q)}
    else put(center,p,q)
   }
  }else if(ac>=bd){put(a,b,c);put(a,c,d)}
  else {put(a,b,d);put(b,c,d)}
 }
 const vertices=[],normals=[],uv=[],indices=[],groups=[],cells=[]
 const weld=new Map()
 for(const [materialIndex,faces] of buckets.entries()){
  const start=indices.length
  for(const {points,edge} of faces){
   for(const node of points){
    let index=weld.get(node)
    if(index===undefined){
     index=vertices.length/3
     const point=position(...node.p)
     vertices.push(...point)
     normals.push(...node.n)
     uv.push(point[0],point[2])
     weld.set(node,index)
    }
    indices.push(index)
   }
   cells.push(...edge.owner,(edge.j+1)*edge.sign)
  }
  if(indices.length>start)groups.push({materialIndex,start,count:indices.length-start})
 }
 if(indices.length>side**3*12*3)throw RangeError('Dual geometry budget exceeded')
 return {vertices:Float32Array.from(vertices),normals:Float32Array.from(normals),
  uv:Float32Array.from(uv),indices:Uint32Array.from(indices),groups,triangles:indices.length/3,
  cells:Int32Array.from(cells),stats:{components,splitCubes,ambiguous,extractor:'dual'}}
}
