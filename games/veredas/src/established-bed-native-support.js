// Established crop support, not crop biology or placement admission.
// These named dimensions match plot()'s actual first native soil block in
// art.js (1.22 × .094 × 1.17, center Y .012). Native test compares its Box3.
// Keep this neutral physical descriptor out of renderer/actor asset imports.
import {cell,size} from './land.js'
export const bedSupportShape=Object.freeze({halfX:.61,halfZ:.585,bottom:.012-.094/2})
const halo=cell+.012,stencil=4*cell+.012
function footprint(b){
 if(!b||![b.x,b.y,b.z].every(Number.isFinite))throw TypeError('Invalid crop support')
 return {x0:b.x-bedSupportShape.halfX,x1:b.x+bedSupportShape.halfX,z0:b.z-bedSupportShape.halfZ,z1:b.z+bedSupportShape.halfZ,bottom:b.y+bedSupportShape.bottom}
}
function owners({x0,x1,z0,z1},margin=0){
 const out=[]
 for(let z=Math.floor((z0-margin)/size);z<=Math.floor((z1+margin)/size);z++)
  for(let x=Math.floor((x0-margin)/size);x<=Math.floor((x1+margin)/size);x++)out.push(x+','+z)
 return out
}
const native=p=>p&&!p.lod&&p.meshLod===0
const clip=(p,side)=>{
 const out=[]
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],da=side(a),db=side(b);if(da>=0)out.push(a);if((da>=0)!==(db>=0)){const t=da/(da-db);out.push(a.map((v,j)=>v+(b[j]-v)*t))}}
 return out
}
const rect=(p,b)=>clip(clip(clip(clip(p,q=>q[0]-b.x0),q=>b.x1-q[0]),q=>q[2]-b.z0),q=>b.z1-q[2])
const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
function signedArea(p){
 if(p.length<3)return 0
 let a=0;for(let i=1;i+1<p.length;i++)a+=cross(p[0],p[i],p[i+1])
 return a*.5
}
const area=p=>Math.abs(signedArea(p))
function overlap(a,b){
 let p=a;const sign=Math.sign(signedArea(b))
 for(let i=0;i<b.length&&p.length;i++){const u=b[i],v=b[(i+1)%b.length];p=clip(p,q=>sign*cross(u,v,q))}
 return area(p)
}
// Exact projected native triangle footprint. Reject ambiguity rather than
// calling two overlapping upward layers a single continuously supported bed.
export function measureEstablishedBedSupport(world,b){
 const box=footprint(b),needed=owners(box),pages=owners(box,halo),missing=pages.some(k=>!native(world.active.get(k)))
 if(needed.some(k=>!native(world.active.get(k))))return {state:'unavailable'}
 const expected=(box.x1-box.x0)*(box.z1-box.z0),eps=Math.max(1e-6,expected*1e-4)
 let coverage=0,unsupported=0,ambiguous=false;const polys=[]
 for(const k of pages){
  const p=world.active.get(k);if(!native(p))continue
  const {vertices:v,indices:idx}=p.mesh
  for(let i=0;i<idx.length;i+=3){
   const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
   if(Math.max(v[a],v[b],v[c])<box.x0||Math.min(v[a],v[b],v[c])>box.x1||
      Math.max(v[a+2],v[b+2],v[c+2])<box.z0||Math.min(v[a+2],v[b+2],v[c+2])>box.z1)continue
   const up=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2])
   if(!(up>1e-10))continue
   const polygon=rect([a,b,c].map(j=>[v[j],v[j+1],v[j+2]]),box),A=area(polygon)
   if(A<=1e-10)continue
   coverage+=A;unsupported+=area(clip(polygon,q=>box.bottom-1e-6-q[1]))
   if(!ambiguous&&polys.some(other=>overlap(polygon,other)>eps))ambiguous=true
   polys.push(polygon)
  }
 }
 let state
 if(ambiguous||coverage>expected+eps)state='ambiguous'
 else if(coverage<expected-eps)state=missing?'unavailable':'partial'
 else state=unsupported>eps?'partial':'full'
 return {state,coverage,unsupported,expected}
}
function possible(box,centers){
 return centers.some(c=>{
  const x=c[0]*cell,z=c[2]*cell
  return Math.max(box.x0-x,x-box.x1,box.z0-z,z-box.z1,0)<=stencil
 })
}
// One bounded mesher stencil and its incident page halo, only for this
// action. No global native scan or persistent bed state, no per-frame work.
export function captureEstablishedBeds(world,beds,keys,centers){
 if(!beds.length||!keys.length)return []
 const dirty=new Set(keys),established=[]
 for(const bed of beds){
  const box=footprint(bed)
  if(!possible(box,centers)||!owners(box,halo).some(k=>dirty.has(k)))continue
  const before=measureEstablishedBedSupport(world,bed)
  if(before.state==='unavailable')throw Error('Região indisponível para verificar o apoio do canteiro')
  // Known legacy partial or ambiguous footprints were not certified.
  // Preserve them, no automatic relocation, harvest or new slope policy.
  if(before.state==='full')established.push(bed)
 }
 return established
}
export function verifyEstablishedBeds(world,beds){
 for(const bed of beds){
  const after=measureEstablishedBedSupport(world,bed)
  if(after.state==='unavailable')throw Error('Região indisponível para verificar o apoio do canteiro')
  if(after.state!=='full')throw Error('O apoio do canteiro mudou')
 }
}
