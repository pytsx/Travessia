// A bounded, actual-height root pose. Geometry is authored once; each
// instance supplies 21 scalar vertical offsets, with 3 reserved zeros.
// No terrain simulation, per-tree mesh, bodies or renderer ownership.
const ZERO=21,COUNT=24,finite=x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x)),f=Math.fround
export const rootGroundingCount=COUNT
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const pos=(d,i)=>d.slice(i*5,i*5+3)
function weights(a,ids,w,allowExtra=false){
 const map=new Map()
 for(let k=0;k<ids.length;k++){const i=ids[k]*3,x=a[i],y=a[i+1],t=a[i+2]
  map.set(x,(map.get(x)??0)+w[k]*(1-t));map.set(y,(map.get(y)??0)+w[k]*t)}
 const rows=[...map.entries()].filter(([,w])=>w>1e-7).sort((a,b)=>a[0]-b[0])
 if(rows.length>2){
  if(!allowExtra||rows.length>4)throw Error('Root interpolation spans unrelated terrain anchors')
  const sum=rows.reduce((n,r)=>n+r[1],0),a=rows.slice(0,2),b=rows.slice(2),sa=a[0][1]+a[1][1],sb=sum-sa
  return {primary:[a[0][0],a[1][0],a[1][1]/sa],extra:[b[0][0],b.at(-1)[0],b.length===1?0:b[1][1]/sb,sb/sum]}
 }
 if(!rows.length)return [ZERO,ZERO,0];if(rows.length===1)return [rows[0][0],rows[0][0],0]
 return [rows[0][0],rows[1][0],clamp(rows[1][1]/(rows[0][1]+rows[1][1]),0,1)]
}
// Canonical site identities are independent of LOD/resampling. The
// occasional real bark plate follows the same barycentric root motion.
export function bindRootGrounding(wood,tubes){
 const [data,,profile]=wood,a=new Float32Array(data.length/5*3),slopes=new Float32Array(data.length/5*2),extra=profile.rootUnion?new Float32Array(data.length/5*4):null
 for(let k=0;k<a.length;k+=3)a[k]=a[k+1]=ZERO
 const trunk=tubes[0],stem=[]
 for(let c=0;c<=trunk.sides;c++){const id=trunk.base+c;a.set([0,0,0],id*3);if(c<trunk.sides)stem.push(pos(data,id))}
 const roots=[]
 for(const tube of tubes.filter(t=>t.id>=1&&t.id<=5&&t.branch.level===0)){
  const b=tube.branch;if(b.points.length!==4||tube.parameters.length!==tube.points.length)throw Error('Expected four canonical buttress knots')
  const sites=b.points.map((p,k)=>{const row=tube.parameters.indexOf(k),ring=row<0?null:Array.from({length:tube.sides},(_,c)=>pos(data,tube.base+row*(tube.sides+1)+c));return {position:p.toArray(),radius:b.r0+(b.r1-b.r0)*(k/3)**.8,ring}})
  roots.push({id:tube.id,sites})
  for(let row=0;row<tube.parameters.length;row++){const param=tube.parameters[row],n=Math.min(2,Math.floor(param)),t=param-n,x=1+(tube.id-1)*4+n,y=x+1
   const d=b.points[n+1].clone().sub(b.points[n]),l=Math.max(1e-6,d.x*d.x+d.z*d.z)
   for(let c=0;c<=tube.sides;c++){const i=tube.base+row*(tube.sides+1)+c;a.set([x,y,t],i*3);slopes.set([d.x/l,d.z/l],i*2)}}
 }
 if(roots.length!==5)throw Error('Expected five buttress roots')
 const slope=(ids,w)=>[0,1].map(k=>ids.reduce((s,id,j)=>s+slopes[id*2+k]*w[j],0))
 for(const [i,ids,w] of profile.graftInterpolations??[]){a.set(weights(a,ids,w),i*3);slopes.set(slope(ids,w),i*2)}
 for(let k=0;k<(profile.graftUVSeams?.length??0);k+=2){const x=profile.graftUVSeams[k],y=profile.graftUVSeams[k+1];a.set(a.subarray(x*3,x*3+3),y*3);slopes.set(slopes.subarray(x*2,x*2+2),y*2)}
 if(profile.rootUnion)for(const [i,x,y,t] of profile.rootUnion.weights)a.set([x,y,t],i*3)
 for(const panel of profile.bark?.panels??[]){
  for(let k=0;k<panel.topVertexCount;k++){const {vertices,weights:w}=panel.substrate[k],i=panel.firstVertex+k,value=weights(a,vertices,w,panel.surface==='buttress');a.set(value.primary??value,i*3);if(value.extra)extra.set(value.extra,i*4);slopes.set(slope(vertices,w),i*2)}
  for(const {top,bottom} of panel.rim){a.set(a.subarray(top*3,top*3+3),bottom*3);if(extra)extra.set(extra.subarray(top*4,top*4+4),bottom*4);slopes.set(slopes.subarray(top*2,top*2+2),bottom*2)}
 }
 if(profile.rootUnion){
  const union=profile.rootUnion,grad=new Float32Array(data.length/5*8)
  const edges=new Map(),key=i=>pos(data,i).map(x=>Math.round(x*1e7)).join(','),add=(i,j)=>{const k=key(i);if(!edges.has(k))edges.set(k,new Set());edges.get(k).add(j)}
  for(let j=union.firstTriangle;j<union.firstTriangle+union.triangleCount;j++){const tri=wood[1].slice(j*3,j*3+3);for(let i=0;i<3;i++){add(tri[i],tri[(i+1)%3]);add(tri[i],tri[(i+2)%3])}}
  const gradients=(i,p,neighbors)=>{
   const near=neighbors.map(j=>{const q=pos(data,j);return {j,x:q[0]-p[0],z:q[2]-p[2]}}).filter(v=>Math.hypot(v.x,v.z)>1e-6)
   let best=null;for(const u of near)for(const v of near){const det=u.x*v.z-u.z*v.x,score=Math.abs(det);if(score>1e-8&&(!best||score>best.score))best={u,v,det,score}}
   if(!best)return
   const pack=(j,x,z)=>[1+a[j*3]*32+a[j*3+1],a[j*3+2],x,z],{u,v,det}=best
   grad.set(pack(u.j,v.z/det,-v.x/det),i*8);grad.set(pack(v.j,-u.z/det,u.x/det),i*8+4)
  }
  for(const i of [...union.weights.map(v=>v[0]),...union.inner])gradients(i,pos(data,i),[...(edges.get(key(i))??[])])
  for(const panel of profile.bark?.panels??[]){if(panel.surface!=='buttress')continue
   for(let k=0;k<panel.topVertexCount;k++){const {vertices,weights:w}=panel.substrate[k],p=[0,1,2].map(j=>vertices.reduce((s,i,l)=>s+data[i*5+j]*w[l],0));gradients(panel.firstVertex+k,p,vertices)}
   for(const {top,bottom} of panel.rim)grad.set(grad.subarray(top*8,top*8+8),bottom*8)
  }
  profile.rootGroundGradient=grad;profile.rootGroundExtra=extra
 }
 profile.rootGround=a;profile.rootGroundSlope=slopes;profile.rootGroundAnchors={stem,roots,...(profile.rootUnion?{supports:profile.rootUnion.supports}:{})}
}
function transform(v,m){return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12],m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]]}
export function scaleRootGroundAnchors(anchors,factor){
 if(!anchors||!finite(factor)||factor<=0)throw TypeError('Root ground scale')
 const scale=p=>p.map(v=>v*factor)
 return {stem:anchors.stem.map(scale),...(anchors.supports?{supports:anchors.supports.map(s=>({...s,position:scale(s.position)}))}:{}),roots:anchors.roots.map(r=>({id:r.id,sites:r.sites.map(s=>({position:scale(s.position),radius:s.radius*factor,ring:s.ring?.map(scale)??null}))}))}
}
// Height sampler is the actual owning terrain, already in world metres.
// Lowest perimeter support is sampled at quarter-edge spacing. Only the
// bottom trunk ring extends down; higher stem/crown remain upright.
// Intermediate root center is partly embedded; terminal tip is buried.
export function solveRootGrounding(anchors,matrix,height,{maxOffset=8,burial=.04}={}){
 if(!anchors?.stem?.length||anchors.roots?.length!==5||matrix?.length!==16||!Array.from(matrix).every(finite)||typeof height!=='function'||!finite(maxOffset)||maxOffset<=0||maxOffset>16||!finite(burial)||burial<=0||burial>.15)throw TypeError('Root ground owner')
 const m=Array.from(matrix,f),offsets=new Float32Array(COUNT),stem=anchors.stem.map(p=>transform(p,m)),samples=[]
 const terrain=p=>{const y=height(p[0],p[2]);if(!finite(y))throw TypeError('Non-finite root terrain sample');return y}
 let low=0
 for(let i=0;i<stem.length;i++){const a=stem[i],b=stem[(i+1)%stem.length];for(const t of [0,.25,.5,.75]){const p=a.map((x,k)=>x+(b[k]-x)*t);low=Math.min(low,terrain(p)-p[1]-burial)}}
 offsets[0]=f(low)
 const verticalScale=Math.hypot(m[4],m[5],m[6])
 for(const root of anchors.roots){if(root.id<1||root.id>5||root.sites.length!==4)throw Error('Invalid root anchor')
  const rings=root.sites.map(s=>s.ring?.map(p=>transform(p,m)))
  if(rings.some(r=>!r||r.length!==rings[0].length))throw TypeError('Root solver requires canonical near knots')
  const start=1+(root.id-1)*4
  for(let j=0;j<4;j++){const s=root.sites[j],p=transform(s.position,m),ground=terrain(p),radius=s.radius*verticalScale,id=start+j
   const contact=rings[j].map(p=>terrain(p)-p[1]-burial)
   const desired=j===0?0:j===3?Math.min(ground-p[1]-Math.max(burial,radius*.65),...contact):Math.min(ground+radius*.20-p[1],Math.max(...contact))
   offsets[id]=f(desired);samples.push({id,root:root.id,knot:j,position:p,ground,radius,target:p[1]+desired,offset:offsets[id]})
  }
  // A narrow soil dip between knots must not turn the underside into a
  // suspended beam. Constrain sampled ring cross-sections, preserving
  // the rooted first knot and lowering the two affected offsets only.
  for(let pass=0;pass<2;pass++)for(let j=0;j<3;j++)for(const t of [.25,.50,.75]){
   if(j===0&&t===.25)continue
   let clearance=Infinity
   for(let c=0;c<rings[j].length;c++){const a=rings[j][c],b=rings[j+1][c],p=a.map((v,k)=>v+(b[k]-v)*t);p[1]+=offsets[start+j]*(1-t)+offsets[start+j+1]*t;clearance=Math.min(clearance,p[1]-terrain(p))}
   if(clearance>-.02){const correction=clearance+.02;if(j)offsets[start+j]=f(offsets[start+j]-correction);offsets[start+j+1]=f(offsets[start+j+1]-correction/(j?1:t))}
  }
  for(const s of samples.filter(s=>s.root===root.id)){s.offset=offsets[s.id];s.target=s.position[1]+s.offset}
 }
 if(anchors.supports)for(let pass=0;pass<2;pass++)for(const s of anchors.supports){const p=transform(s.position,m),[a,b]=s.sites,t=s.weight,delta=p[1]+offsets[a]*(1-t)+offsets[b]*t-terrain(p)+burial;if(delta<=0)continue;const id=t>.5?b:a,weight=Math.max(t,1-t);offsets[id]=f(offsets[id]-delta/weight)}
 const maxAbs=Math.max(...offsets.map(Math.abs))
 if(maxAbs>maxOffset)return null
 return {offsets,maxAbs,baseOffset:offsets[0],samples}
}
export function rootGroundOffset(attribute,at,offsets,extra=null){
 if(!offsets)return 0
 const a=attribute[at],b=attribute[at+1],t=attribute[at+2]
 const primary=offsets[a]*(1-t)+offsets[b]*t;if(!extra)return primary;const i=at/3*4,x=extra[i],y=extra[i+1],w=extra[i+2],mix=extra[i+3];return mix?primary*(1-mix)+(offsets[x]*(1-w)+offsets[y]*w)*mix:primary
}
