// One water footprint authority for placement and save admission.
// No generator, terrain material, crop water budget or flood simulation.
import {cell,water,riverHalfWidth,riverWaves} from './land.js'
// Value noise along one axis: derivative <= 2*1.5 per lattice unit.
// river(z)=constant+4*noise(0,z/21)+1.8*sin(z/13).
export const riverSlopeBound=12/21+1.8/13
// Existing climate envelope: swell=1+.14*rain+.23*storm, both in [0,1].
// Use exactly the existing Float32 wave coefficients and crest bound.
const coefficients=riverWaves.coefficients()
export const riverHighWater=water+(1+.14+.23)*Array.from({length:coefficients.length/4},(_,i)=>Math.abs(coefficients[4*i+3])).reduce((a,b)=>a+b,0)
const finite=Number.isFinite
const validBox=({x,z,halfX,halfZ})=>[x,z,halfX,halfZ].every(finite)&&halfX>0&&halfZ>0
const envelope=(land,z0,z1)=>{
 const mid=(z0+z1)/2,r=riverHalfWidth+riverSlopeBound*(z1-z0)/2
 return [land.river(mid)-r,land.river(mid)+r]
}
// A proven disjoint box must stay outside the authored strip over the
// entire Z interval, not merely at its midpoint. Refine the same native
// Lipschitz envelope when the coarse test is inconclusive; uncertainty
// remains potential water. Keep coarse-disjoint separate: a refined dry
// result still owes the native mesh coverage previously required here.
function footprintStatus(land,box){
 if(!validBox(box))return 'invalid'
 const {x,z,halfX,halfZ}=box,left=x-halfX,right=x+halfX,z0=z-halfZ,z1=z+halfZ
 if(![left,right,z0,z1].every(finite))return 'invalid'
 const stack=[[z0,z1,0]]
 while(stack.length){
  const [a,b,depth]=stack.pop(),mid=a+(b-a)/2,center=land.river(mid),r=riverHalfWidth+riverSlopeBound*(b-a)/2
  if(!finite(center)||!finite(r))return 'invalid'
  // Tiny numerical reserve avoids admitting a tangential contact from
  // rounding alone. Eight binary levels bound work to 511 samples.
  const epsilon=1e-9+8*Number.EPSILON*Math.max(1,Math.abs(center),Math.abs(left),Math.abs(right),r)
  if(right<center-r-epsilon||left>center+r+epsilon){if(!depth)return 'coarse-dry';continue}
  if(right>=center-riverHalfWidth-epsilon&&left<=center+riverHalfWidth+epsilon)return 'possible'
  if(depth>=8||b-a<=.005||mid===a||mid===b)return 'possible'
  stack.push([mid,b,depth+1],[a,mid,depth+1])
 }
 return 'refined-dry'
}
export function riverFootprintMayOverlap(land,box){
 const status=footprintStatus(land,box)
 return status!=='coarse-dry'&&status!=='refined-dry'
}
// Legacy saves already accepted global base heights >= rest water (floor
// deck strictly > rest). Never retroactively reject such records. New
// lower records cannot be admitted spatially in a possible river footprint.
export function savedDryElevation(land,box,y,{deck=false}={}){
 if(!finite(y)||!validBox(box))return false
 if(deck?y>water:y>=water)return true
 return (deck?y>cell:y>=cell)&&!riverFootprintMayOverlap(land,box)
}
const clip=(polygon,axis,bound,positive)=>{
 const result=[]
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length]
  const da=(a[axis]-bound)*(positive?1:-1),db=(b[axis]-bound)*(positive?1:-1)
  if(da>=0)result.push(a)
  if((da>=0)!==(db>=0)){
   const t=da/(da-db),p=a.map((v,j)=>v+(b[j]-v)*t)
   p[axis]=bound;result.push(p)
  }
 }
 return result
}
const clipRect=(p,x0,x1,z0,z1)=>clip(clip(clip(clip(p,0,x0,true),0,x1,false),2,z0,true),2,z1,false)
function area(p){
 let n=0
 for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];n+=a[0]*b[2]-b[0]*a[2]}
 return Math.abs(n)*.5
}
export function nativeDryFootprint(world,box,clearance=0){
 if(!validBox(box)||!finite(clearance)||clearance<0)return false
 const {x,z,halfX,halfZ}=box,x0=x-halfX,x1=x+halfX,z0=z-halfZ,z1=z+halfZ
 // The entire footprint must have native authority. Keep actual floor
 // checks, never infer height from the unedited procedural generator.
 for(const sx of [x0,x,x1])for(const sz of [z0,z,z1]){
  const p=world.surface(sx,sz)
  if(!p||!finite(p.y)||p.y<cell)return false
 }
 const status=footprintStatus(world.land,box)
 if(status==='invalid')return false
 if(status==='coarse-dry')return true
 const possible=status==='possible',high=riverHighWater+clearance
 let coverage=0
 // Native triangle mesh is the same registered with Rapier. Clip all
 // overlapping upward triangles to the actual placement footprint. The
 // local river envelope is conservative over each clipped Z interval;
 // a low vertex outside the footprint cannot falsely veto construction.
 for(const page of world.active.values()){
  if(page.lod)continue
  const {vertices:v,indices:idx}=page.mesh
  for(let i=0;i<idx.length;i+=3){
   const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3
   if(Math.max(v[a],v[b],v[c])<x0||Math.min(v[a],v[b],v[c])>x1||
      Math.max(v[a+2],v[b+2],v[c+2])<z0||Math.min(v[a+2],v[b+2],v[c+2])>z1)continue
   const up=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2])
   if(!(up>1e-10))continue
   const polygon=clipRect([a,b,c].map(j=>[v[j],v[j+1],v[j+2]]),x0,x1,z0,z1)
   const projected=area(polygon)
   if(projected<=1e-10)continue
   coverage+=projected
   if(possible){
    const zs=polygon.map(p=>p[2]),[left,right]=envelope(world.land,Math.min(...zs),Math.max(...zs))
    if(!finite(left)||!finite(right))return false
    const possiblyWet=clip(clip(polygon,0,left,true),0,right,false)
    if(possiblyWet.some(p=>!finite(p[1])||p[1]<high))return false
   }
  }
 }
 // Fail closed for uncovered or ambiguous projected surfaces (overhangs
 // or streamed seams that are not a single reliable upward support layer).
 const expected=4*halfX*halfZ
 return Math.abs(coverage-expected)<=Math.max(1e-6,expected*1e-4)
}
