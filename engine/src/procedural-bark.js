// Real, thin relief on the exact same seeded UV cells as the factory bark.
// No per-tree material, body, collider, or scene object is introduced.
import { Vector3,Vector2,ShapeUtils } from 'three'
import { barkMorphology,barkMorphologyProfile } from './bark-morphology.js'
import { hash } from './pbr-fields.js'

const mod=(x,n)=>((x%n)+n)%n
const read=(data,i)=>new Vector3().fromArray(data,i*5)
const polygonArea=points=>points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1]},0)*.5
const blend=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const epsilon=1e-9
const smoothstep=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
function wearNoise(u,v,nx,fy,seed){const x=mod(u,1)*nx,y=v*fy,i=Math.floor(x),j=Math.floor(y),f=smoothstep(0,1,x-i),g=smoothstep(0,1,y-j),at=(a,b)=>hash(mod(a,nx),b,seed);return (at(i,j)*(1-f)+at(i+1,j)*f)*(1-g)+(at(i,j+1)*(1-f)+at(i+1,j+1)*f)*g}
export function barkWear(u,v,recipe,branch){
 const seed=(recipe.seed+Math.imul(branch+1,0x9e3779b1))>>>0,phase=hash(branch,0,seed)*Math.PI*2,warp=.035*Math.sin(v*2.1+phase)+.02*Math.sin(v*4.7-phase)
 const coarse=wearNoise(u+warp,v,5,.78,seed+301),fine=wearNoise(u+warp,v,9,1.8,seed+303),channel=wearNoise(u+warp,v,14,.47,seed+305),quality=.67*coarse+.22*fine+.11*channel
 const bias=(recipe.age<.86?.035:recipe.age>1.1&&recipe.age<1.2?.065:.025)+(hash(0,branch,seed+307)-.5)*.09
 return smoothstep(.48+bias,.72+bias,quality)
}
export function appendBarkExposure(out,tubes,recipe){
 const [data,,profile]=out,exposure=new Array(data.length/5).fill(0)
 for(const tube of tubes)for(let row=0;row<tube.travel.length;row++)for(let col=0;col<=tube.sides;col++){const i=tube.base+row*(tube.sides+1)+col;exposure[i]=barkWear(col/tube.sides,(tube.wearTravel??tube.travel)[row],recipe,tube.id)}
 for(const [i,ids,w] of profile.graftInterpolations??[])exposure[i]=Math.max(0,Math.min(1,ids.reduce((sum,id,k)=>sum+exposure[id]*w[k],0)))
 for(let k=0;k<(profile.graftUVSeams?.length??0);k+=2)exposure[profile.graftUVSeams[k+1]]=exposure[profile.graftUVSeams[k]]
 profile.barkExposure=exposure;return exposure
}
const sampledExposure=(sample,exposure)=>Math.max(0,Math.min(1,sample.ids.reduce((n,id,j)=>n+exposure[id]*sample.w[j],0)))
function clipPolygon(poly,signed){
 if(!poly.length)return poly
 const out=[]
 for(let k=0;k<poly.length;k++){
  const a=poly[k],b=poly[(k+1)%poly.length],da=signed(a),db=signed(b),inside=da>=-epsilon,next=db>=-epsilon
  if(inside)out.push(a)
  if(inside!==next)out.push(blend(a,b,da/(da-db)))
 }
 return out.filter((p,i)=>{const q=out[(i+out.length-1)%out.length];return Math.hypot(p[0]-q[0],p[1]-q[1])>epsilon})
}
function sampleTube(data,tube,row,globalCol,u,v){
 const col=mod(globalCol,tube.sides),a=tube.base+row*(tube.sides+1)+col,b=a+tube.sides+1
 const s=Math.max(0,Math.min(1,u*tube.sides-globalCol)),t=Math.max(0,Math.min(1,(v-tube.travel[row])/(tube.travel[row+1]-tube.travel[row])))
 const ids=s+t<=1?[a,a+1,b]:[a+1,b+1,b]
 const w=s+t<=1?[1-s-t,s,t]:[1-t,s+t-1,1-s]
 const p=new Vector3()
 for(let k=0;k<3;k++)p.addScaledVector(read(data,ids[k]),w[k])
 const origin=tube.points[row].clone().lerp(tube.points[row+1],t)
 return {p,dir:p.clone().sub(origin).normalize(),uv:[u,v],ids,w,radius:p.distanceTo(origin)}
}
const write=(data,p,uv)=>(data.push(p.x,p.y,p.z,uv[0],uv[1]),data.length/5-1)
function face(indices,a,b,c){indices.push(a,b,c)}
function locate(tube,u,v){
 const row=Math.max(0,Math.min(tube.travel.length-2,tube.travel.findIndex(x=>x>=v)-1))
 return {row,col:Math.floor(u*tube.sides)}
}

// One profile per authored recipe family; the catalogue creates at most
// these two map sets, never one map per individual tree. The seed and all
// detail parameters match the approved factory recipe, the density follows age.
export function treeBarkProfile(recipe,override={}){
 if(!recipe||!Number.isFinite(recipe.age)||recipe.age<.6||recipe.age>1.4||!override||typeof override!=='object'||Array.isArray(override))throw TypeError('Invalid bark profile')
 return barkMorphologyProfile({density:recipe.age<.86?1.15:.85,...override})
}
const outlinesByProfile=new Map()
function morphologyFor(profile){
 const key=JSON.stringify(profile)
 if(!outlinesByProfile.has(key)){
  const field=barkMorphology(profile)
  outlinesByProfile.set(key,{field,outlines:field.outlines({resolution:256,maxPoints:8})})
  if(outlinesByProfile.size>8)outlinesByProfile.delete(outlinesByProfile.keys().next().value)
 }
 const cached=outlinesByProfile.get(key);outlinesByProfile.delete(key);outlinesByProfile.set(key,cached)
 return cached
}

// Clip a texture-cell polygon against every underlying tube triangle. Each
// piece is then lifted along the local radial frame. This ensures that a
// plate crossing a curved ring or UV seam follows actual mesh faces, not a
// chord between points on an unrelated cylinder.
// Generic actual-UV chart for the connected buttress roof. Each record
// references the canonical substrate triangle and shared smoothed normal;
// arbitrary triangle clips reuse the same morphology and plate authority.
function rootSurfaceChart(data,union,radius){
 const tri=[],norm=new Map(),uv=i=>data.slice(i*5+3,i*5+5),key=i=>read(data,i).toArray().map(x=>Math.round(x*1e7)).join(',')
 for(let r=0;r<union.upper.length-1;r++)for(let j=0;j<union.upper[r].length-1;j++){
  const a=union.upper[r][j],b=union.upper[r+1][j],c=union.upper[r][j+1],d=union.upper[r+1][j+1]
  for(const ids of [[a,b,c],[c,b,d]]){
   const p=ids.map(i=>read(data,i)),chart=ids.map(uv),det=polygonArea(chart)*2
   if(Math.abs(det)<1e-10)continue
   const n=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));if(n.lengthSq()<1e-12)continue
   for(const i of ids){const k=key(i);if(!norm.has(k))norm.set(k,new Vector3());norm.get(k).add(n)}
   tri.push({ids,chart,det})
  }
 }
 for(const n of norm.values())n.normalize()
 const lo=Math.min(...tri.flatMap(t=>t.chart.map(p=>p[1]))),hi=Math.max(...tri.flatMap(t=>t.chart.map(p=>p[1])))
 function sample(row,u,v,shift=0){
  const {ids,chart,det}=row,[a,b,c]=chart,x=u-shift-a[0],y=v-a[1],wb=(x*(c[1]-a[1])-y*(c[0]-a[0]))/det,wc=((b[0]-a[0])*y-(b[1]-a[1])*x)/det,w=[1-wb-wc,wb,wc]
  if(w.some(n=>n< -1e-6||n>1.000001))return null
  const p=new Vector3(),dir=new Vector3();for(let j=0;j<3;j++){p.addScaledVector(read(data,ids[j]),w[j]);dir.addScaledVector(norm.get(key(ids[j])),w[j])}
  return {p,dir:dir.normalize(),uv:[u,v],ids,w,radius}
 }
 function at(u,v){for(const row of tri){const s=sample(row,u,v);if(s)return s}return null}
 return {tri,lo,hi,sample,at,rootAt(u){return union.direct[Math.min(union.direct.length-1,Math.round(mod(u,1)*(union.direct.length-1)))]}}
}
function plateGeometry(data,tube,outline,field,tile,variation,thicknessScale,exposure){
 let polygon=outline.contour.map(([u,v])=>[u,v+tile])
 polygon=clipPolygon(polygon,a=>a[1]-(tube.meshChart?.lo??0));polygon=clipPolygon(polygon,a=>(tube.meshChart?.hi??tube.travel.at(-1))-a[1])
 if(polygon.length<3||Math.abs(polygonArea(polygon))<1e-6)return null
 if(polygonArea(polygon)<0)polygon.reverse()
 const samples=[],lookup=new Map(),faces=[],edges=new Map(),incidence=new Map()
 const modelVertex=(uv,row,col,surfaceSample=null)=>{
  const key=Math.round(uv[0]*1e8)+':'+Math.round(uv[1]*1e8)
  if(lookup.has(key))return lookup.get(key)
  const sample=surfaceSample??sampleTube(data,tube,row,col,...uv),m=field.sample(...uv)
  const relief=exposure?Math.min(.023,sample.radius*(.018+.080*variation))*thicknessScale:Math.min(.013,sample.radius*(.032+.036*variation))*thicknessScale
  // The shared fissure oracle also modulates relief; thin tapered rims
  // connect low crack edges to slightly higher weathered interiors.
  sample.exposure=exposure?sampledExposure(sample,exposure):0;sample.thickness=exposure?relief*(.44+.56*Math.min(1,Math.max(0,m.edge)/.20))*(.78+.22*(1-sample.exposure)):relief*(.58+.42*Math.min(1,Math.max(0,m.edge)/.20))
  const index=samples.length
  samples.push(sample);lookup.set(key,index)
  return index
 }
 const pushTriangle=(a,b,c)=>{
  if(a===b||b===c||a===c)return
  const ab=samples[b].p.clone().sub(samples[a].p),ac=samples[c].p.clone().sub(samples[a].p)
  if(ab.cross(ac).lengthSq()<1e-16)return
  faces.push([a,b,c])
  for(const [x,y] of [[a,b],[b,c],[c,a]]){
   const key=x<y?x+':'+y:y+':'+x
   const old=incidence.get(key)??[0,0]
   incidence.set(key,[old[0]+1,old[1]+(x<y?1:-1)])
   if(edges.has(key))edges.delete(key)
   else edges.set(key,[x,y])
  }
 }
 const minU=Math.min(...polygon.map(p=>p[0])),maxU=Math.max(...polygon.map(p=>p[0])),minV=Math.min(...polygon.map(p=>p[1])),maxV=Math.max(...polygon.map(p=>p[1]))
 // Do not extrude a clipped bark platelet directly across a new graft
 // chart seam. Leave 15mm of physical collar before the first true plate;
 // the existing optical bark still covers this transition.
 if(tube.metricUV&&tube.skipBefore){const row=tube.skipBefore,rate=(tube.travel[row+1]-tube.travel[row])/Math.max(.001,tube.points[row+1].distanceTo(tube.points[row]))
  if(minV<=tube.travel[row]+.015*rate)return null
 }
 if(tube.meshChart){
  for(const tri of tube.meshChart.tri)for(let shift=Math.floor(minU);shift<=Math.floor(maxU);shift++){
   const chart=tri.chart.map(([u,v])=>[u+shift,v]),sign=Math.sign(tri.det);let part=polygon
   for(let k=0;k<3;k++){const a=chart[k],b=chart[(k+1)%3];part=clipPolygon(part,p=>sign*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])))}
   if(part.length<3||Math.abs(polygonArea(part))<1e-12)continue
   const samples=part.map(p=>tube.meshChart.sample(tri,...p,shift));if(samples.some(s=>!s))continue
   const verts=part.map((p,i)=>modelVertex(p,0,0,samples[i]))
   for(const t of ShapeUtils.triangulateShape(part.map(p=>new Vector2(...p)),[])){if(Math.sign(polygonArea(t.map(i=>part[i])))!==sign)t.reverse();pushTriangle(...t.map(i=>verts[i]))}
  }
 }else for(let row=0;row<tube.travel.length-1;row++){
  if(row<(tube.skipBefore??0))continue
  const v0=tube.travel[row],v1=tube.travel[row+1]
  if(v1<minV-epsilon||v0>maxV+epsilon)continue
  let strip=clipPolygon(polygon,a=>a[1]-v0);strip=clipPolygon(strip,a=>v1-a[1])
  if(strip.length<3)continue
  for(let col=Math.floor(minU*tube.sides);col<=Math.floor(maxU*tube.sides);col++){
   if(tube.holes?.has(row*tube.sides+mod(col,tube.sides)))continue
   const u0=col/tube.sides,u1=(col+1)/tube.sides
   let cell=clipPolygon(strip,a=>a[0]-u0);cell=clipPolygon(cell,a=>u1-a[0])
   if(cell.length<3)continue
   const diag=a=>(a[0]-u0)*tube.sides+(a[1]-v0)/(v1-v0)-1
   for(const sign of [-1,1]){
    const partition=clipPolygon(cell,a=>sign*diag(a))
    if(partition.length<3||Math.abs(polygonArea(partition))<1e-12)continue
    const verts=partition.map(uv=>modelVertex(uv,row,col))
    for(const tri of ShapeUtils.triangulateShape(partition.map(p=>new Vector2(...p)),[])){
     if(polygonArea(tri.map(i=>partition[i]))<0)tri.reverse()
     pushTriangle(...tri.map(i=>verts[i]))
    }
   }
  }
 }
 if(!faces.length||!edges.size)return null
 // A valid outer shell plate has a single simple degree-two rim and
 // consistently wound shared edges. A pathological simplification/clip
 // can touch itself at one grid vertex; leave that cell optical-only
 // rather than providing ambiguous future physical surface identity.
 let valid=!Array.from(incidence.values()).some(([count,orientation])=>count>2||count===2&&orientation!==0)
 const boundary=[...edges.values()],graph=new Map()
 for(const [a,b] of boundary)for(const [x,y] of [[a,b],[b,a]]){
  if(!graph.has(x))graph.set(x,[])
  graph.get(x).push(y)
 }
 if([...graph.values()].some(adjacent=>adjacent.length!==2))valid=false
 const visited=new Set(),stack=[graph.keys().next().value]
 while(stack.length){const key=stack.pop();if(visited.has(key))continue;visited.add(key);stack.push(...graph.get(key))}
 if(visited.size!==graph.size)valid=false
 const used=[...new Set(faces.flat())].sort((a,b)=>a-b),map=new Map(used.map((k,i)=>[k,i]))
 return {samples:used.map(k=>samples[k]),faces:faces.map(f=>f.map(k=>map.get(k))),boundary:boundary.map(e=>e.map(k=>map.get(k))),valid}
}

// Descriptor IDs are profile, branch, repeat, texture cell and component.
// No independent random morphology; selection only decides which real
// optical plates receive volumetric relief in the near LOD budget.
export function appendBarkShell(out,tubes,recipe,{barkProfile,barkThickness=1,weathered=false,barkPeel=false,barkEdge=false}={}){
 if(typeof barkEdge!=='boolean'||barkEdge&&!barkPeel)throw TypeError('Bark edge detail requires peeling')
 if((![false,true,'subtle','natural'].includes(barkPeel))||barkPeel&&!weathered)throw TypeError('Bark peel requires weathered wood')
 if(!Number.isFinite(barkThickness)||barkThickness<.5||barkThickness>1.5)throw RangeError('Invalid bark thickness')
 if(barkProfile!==undefined&&(!barkProfile||typeof barkProfile!=='object'||Array.isArray(barkProfile)))throw TypeError('Invalid bark profile')
 const [data,indices,profile]=out,panels=[]
 const substrateVertices=data.length/5,substrateTriangles=indices.length/3,morphology=treeBarkProfile(recipe,barkProfile)
 const cache=morphologyFor(morphology),{field,outlines}=cache
 const detailed=barkEdge?(cache.detailed??=new Map(field.outlines({resolution:256,maxPoints:16}).map(o=>[o.id+':'+o.component,o]))):null
 const exposure=weathered?(profile.barkExposure??appendBarkExposure(out,tubes,recipe)):null
 // Keep generous optical coverage but build close geometrical relief only
 // for selected existing fissure cells. Shared mesh data remains small.
 const budget=(recipe.age<.86?1500:1800)-(weathered?40:0)
 const candidates=[[],[],[]]
 for(const tube of tubes){
  const {branch,id,travel}=tube
  if(branch.level>1)continue
  const length=travel.at(-1),trunk=id===0,root=branch.level===0&&!trunk,category=trunk?0:root?1:2
  for(let tile=-1;tile<=Math.ceil(length);tile++)for(const outline of outlines){
   const [u,v]=outline.center,siteV=v+tile
   if(siteV<0||siteV>length)continue
   const {row,col}=locate(tube,u,siteV)
   // Physical exposure/relief zone is unchanged by the denser optical
   // chart, so a thinner tip does not drag the bark shell toward its base.
   const physical=tube.wearTravel??travel,ratio=(siteV-travel[row])/(travel[row+1]-travel[row]),physicalV=tube.wearTravel?physical[row]+(physical[row+1]-physical[row])*ratio:siteV
   if(!trunk&&physicalV>physical.at(-1)*(root?.70:.34))continue
   const sample=sampleTube(data,tube,row,col,u,siteV),r=sample.radius,wear=exposure?sampledExposure(sample,exposure):0;if(exposure&&wear>.31)continue
   if(r<.035)continue
   const rarity=hash(outline.id+tile*257,id+outline.component*409,recipe.seed+173)
   const cover=trunk?(recipe.age<.86?.32:.40):root?.23:.16
   if(rarity>cover*(exposure ? .68+.78*(1-wear) : 1)||outline.area<.00015)continue
   // Gentle lower-trunk priority, not ring/cell enumeration order. Other
   // limbs always have a separate budget, so never all relief is at base.
   candidates[category].push({tube,outline,tile,priority:rarity+(trunk?.10*siteV/length:0)})
  }
 }
 if(profile.rootUnion){
  const chart=rootSurfaceChart(data,profile.rootUnion,tubes[0].branch.r0*.45)
  for(let tile=Math.floor(chart.lo)-1;tile<=Math.ceil(chart.hi);tile++)for(const outline of outlines){
   const [u,v]=outline.center,siteV=v+tile,root=chart.rootAt(u),sample=chart.at(mod(u,1),siteV)
   if(!sample||root.weight<.45||outline.area<.00015||exposure&&sampledExposure(sample,exposure)>.38)continue
   const id=root.root,rarity=hash(outline.id+tile*257,id+outline.component*409,recipe.seed+173)
   candidates[1].push({tube:{id,meshChart:chart,travel:[chart.lo,chart.hi]},outline,tile,priority:rarity})
  }
 }
 const budgets=[Math.floor(budget*.76),Math.floor(budget*.09),Math.floor(budget*.15)]
 let added=0,reserved=0,edgeAdded=0
 const edgeBudget=barkEdge?144:0
 for(const [category,items] of candidates.entries()){
  items.sort((a,b)=>a.priority-b.priority||a.tube.id-b.tube.id||a.tile-b.tile||a.outline.id-b.outline.id||a.outline.component-b.outline.component)
  let categoryAdded=0,categoryReserved=0
  const deferred=[]
  const append=({tube,outline,tile,local,triangleCount})=>{
   const id=tube.id,baseTriangles=triangleCount,localSeed=recipe.seed+1179,cell=outline.id+tile*257,site=id+outline.component*409
   const selected=barkPeel&&hash(cell,site,localSeed)<.38
   const strength=hash(site,cell,localSeed+3)
   // Refine only a rare existing selected platelet using its measured
   // same-field contour. Reserve a separate bounded near budget, never
   // replace an original ID or change the original selection order.
   const clippedCollar=tube.skipBefore&&local.samples.some(s=>Math.abs(s.uv[1]-tube.travel[tube.skipBefore])<1e-7)
   if(detailed&&selected&&strength>.70&&!clippedCollar){
    const richer=detailed.get(outline.id+':'+outline.component)
    if(richer&&richer.contour.length>outline.contour.length){
     const refinement=plateGeometry(data,tube,richer,field,tile,hash(outline.id+tile*127,tube.id,recipe.seed+919),barkThickness*(weathered?(recipe.age<.86?.86:1.15):1),exposure)
     const cost=refinement?refinement.faces.length+refinement.boundary.length*2-triangleCount:Infinity
     if(refinement?.valid&&!refinement.samples.some(s=>s.exposure>.38)&&cost>=0&&cost<=52&&edgeAdded+cost<=edgeBudget){
      outline=richer;local=refinement;triangleCount+=cost;edgeAdded+=cost
     }
    }
   }
   const {samples,faces,boundary}=local
   const firstVertex=data.length/5,firstTriangle=indices.length/3
   // Lift one irregular terminal lip of selected existing cells only.
   // The other end stays buried in the trunk. UV and plate identity remain
   // exact; the natural option gently tapers the exposed terminal rim.
   let lifts=samples.map(()=>0),tapers=samples.map(()=>0)
   if(selected){
    const us=samples.map(s=>s.uv[0]),vs=samples.map(s=>s.uv[1]),u0=Math.min(...us),v0=Math.min(...vs),du=Math.max(...us)-u0,dv=Math.max(...vs)-v0
    const theta=(.2+.6*hash(site,cell,localSeed+1))*Math.PI
    let sign=hash(cell,site,localSeed+2)<.5?-1:1
    const fence=barkEdge&&tube.skipBefore? tube.travel[tube.skipBefore]:null
    const q=samples.map(s=>sign*(Math.cos(theta)*(s.uv[0]-u0)/Math.max(1e-8,du)+Math.sin(theta)*(s.uv[1]-v0)/Math.max(1e-8,dv)))
    const lo=Math.min(...q),range=Math.max(...q)-lo
    const subtle=barkPeel==='subtle'
    const amplitude=subtle?(strength>.84?1.55+3*(strength-.84):.66+.58*strength):(strength>.84?2.25+5.6*(strength-.84):.84+.66*strength)
    lifts=samples.map((s,k)=>Math.min(subtle?.026:.050,s.radius*(subtle?.12:.20),s.thickness*amplitude)*smoothstep(.57,.95,(q[k]-lo)/Math.max(1e-8,range)))
    if(barkPeel==='natural'){
     // An irregular free edge curls across the width, not as a rigid plank.
     // The seeded notch rolls one sector inward; another stays raised.
     // Radial offsets only: no contour expansion across a neighboring cell.
     const cross=samples.map(s=>sign*(-Math.sin(theta)*(s.uv[0]-u0)/Math.max(1e-8,du)+Math.cos(theta)*(s.uv[1]-v0)/Math.max(1e-8,dv)))
     const minCross=Math.min(...cross),spanCross=Math.max(...cross)-minCross
     const notchAt=.24+.52*hash(cell,site,localSeed+4),phase=hash(site,cell,localSeed+5)*Math.PI*2
     const notchWidth=.12+.055*hash(site,cell,localSeed+6)
     lifts=samples.map((s,k)=>{
      const t=(q[k]-lo)/Math.max(1e-8,range),side=(cross[k]-minCross)/Math.max(1e-8,spanCross)
      const notch=Math.exp(-(((side-notchAt)/notchWidth)**2))
      const ripple=.5+.5*Math.sin(2*Math.PI*side+phase)
      const curl=smoothstep(.56+.075*notch,.95+.045*notch,t)
      const amount=Math.min(.050,s.radius*.20,s.thickness*amplitude)
      return amount*curl*(.78+.22*ripple-.27*notch)
     })
     tapers=samples.map((s,k)=>{
      const detail=field.sample(...s.uv)
      return s.thickness*(.30+.18*detail.rupture)*smoothstep(.2,.82,lifts[k]/s.thickness)
     })
    }
    // A clipped chart collar is not a natural fracture. Never create a
    // detached sheet along that straight artificial edge.
    if(fence!==null)for(let k=0;k<samples.length;k++){
     const collar=smoothstep(0,.035,Math.abs(samples[k].uv[1]-fence))
     lifts[k]*=collar;tapers[k]*=collar
    }
   }
   const top=samples.map((s,k)=>{const i=write(data,s.p.clone().addScaledVector(s.dir,s.thickness+lifts[k]-tapers[k]),s.uv);if(exposure)exposure[i]=s.exposure;return i})
   for(const [a,b,c] of faces)face(indices,top[a],top[b],top[c])
   const rimMap=new Map(),rim=[]
   const buried=k=>{
    if(!rimMap.has(k)){
     const s=samples[k],index=write(data,s.p.clone().addScaledVector(s.dir,-s.thickness*.38+lifts[k]),s.uv)
     // Newly visible inner lip uses the already-owned exposed-wood map.
     // No new material, attribute, texture, or simulation state.
     if(exposure)exposure[index]=Math.max(s.exposure,.82*smoothstep(.38,.90,lifts[k]/s.thickness));rimMap.set(k,index);rim.push(Object.freeze({top:top[k],bottom:index}))
    }
    return rimMap.get(k)
   }
   for(const [a,b] of boundary){const x=buried(a),y=buried(b);face(indices,top[b],top[a],x);face(indices,top[b],x,y)}
   panels.push(Object.freeze({id:`${id}:${tile}:${outline.id}:${outline.component}`,branch:id,tile,cell:outline.id,component:outline.component,firstVertex,topVertexCount:top.length,vertexCount:data.length/5-firstVertex,firstTriangle,topTriangleCount:faces.length,triangleCount,
    ...(tube.meshChart?{surface:'buttress'}:{}),outline:Object.freeze(outline.contour.map(p=>Object.freeze([p[0],p[1]+tile]))),rim:Object.freeze(rim),
    substrate:Object.freeze(samples.map(s=>Object.freeze({vertices:Object.freeze(s.ids),weights:Object.freeze(s.w)})))}))
   added+=baseTriangles;categoryAdded+=baseTriangles
  }
  for(const {tube,outline,tile} of items){
   const local=plateGeometry(data,tube,outline,field,tile,hash(outline.id+tile*127,tube.id,recipe.seed+919),barkThickness*(weathered?(recipe.age<.86?.86:1.15):1),exposure)
   if(!local||exposure&&local.samples.some(s=>s.exposure>.38))continue
   const triangleCount=local.faces.length+local.boundary.length*2,item={tube,outline,tile,local,triangleCount}
   if(reserved+triangleCount>budget||categoryReserved+triangleCount>budgets[category]){if(local.valid)deferred.push(item);continue}
   // Reserve the deterministic original slot even when its topology is
   // rejected. This preserves all other selected plates and their IDs.
   reserved+=triangleCount;categoryReserved+=triangleCount
   if(local.valid)append(item)
  }
  // Only replace the discarded slot with the first legal unselected
  // optical cell that fits; never reorder or displace a valid plate.
  if(categoryAdded<categoryReserved)for(const item of deferred){
   if(added+item.triangleCount<=budget&&categoryAdded+item.triangleCount<=budgets[category])append(item)
  }
 }
 profile.bark=Object.freeze({version:2,morphology,thicknessScale:barkThickness,substrateVertices,substrateTriangles,panels:Object.freeze(panels),maxExtraTriangles:budget+edgeBudget,...(barkEdge?{edgeExtraTriangles:edgeAdded}:{})})
 return profile.bark
}
// Low LODs carry only an envelope sampled from real near trunk plate
// heights. The same coarse tube indices, UVs and seams stay in place; no
// detached lip geometry/wood maps are copied to distant meshes.
export function carryBarkSilhouette(out,tubes,near,lod,peel){
 const bark=near?.[2]?.bark,source=near?.[0],tube=tubes.find(t=>t.id===0)
 if(!bark||!tube||!source||lod<1)return
 const samples=[]
 for(const panel of bark.panels){
  if(panel.branch!==0||panel.surface==='buttress')continue
  for(let k=0;k<panel.topVertexCount;k++){
   const i=panel.firstVertex+k,{vertices,weights}=panel.substrate[k],base=new Vector3()
   for(let j=0;j<3;j++)base.addScaledVector(read(source,vertices[j]),weights[j])
   const height=read(source,i).distanceTo(base)
   samples.push([source[i*5+3],source[i*5+4],height])
  }
 }
 const [data]=out
 for(let row=2;row<tube.travel.length-1;row++){
  // The shared ground collar and tips stay put. Filter a local footprint
  // at the existing grid spacing; amplitude is bounded by the near shell.
  const widthU=.9/tube.sides,widthV=.55*Math.max(tube.travel[row]-tube.travel[row-1],tube.travel[row+1]-tube.travel[row])
  for(let col=0;col<tube.sides;col++){
   const i=tube.base+row*(tube.sides+1)+col,u=col/tube.sides,v=tube.travel[row]
   let height=0
   for(const [su,sv,h] of samples){
    const du=Math.abs(mod(u-su+.5,1)-.5),dv=Math.abs(v-sv),q=Math.hypot(du/widthU,dv/Math.max(.001,widthV))
    height=Math.max(height,h*(1-smoothstep(0,1,q)))
   }
   const p=read(data,i),radial=p.clone().sub(tube.points[row]),shift=Math.min(radial.length()*(peel==='subtle'?.09:.12),height*(peel==='subtle'?(lod===1?.66:.48):(lod===1?.78:.62)))
   if(shift>0){p.addScaledVector(radial.normalize(),shift);data.splice(i*5,3,p.x,p.y,p.z)}
   if(col===0)for(let j=0;j<3;j++)data[(i+tube.sides)*5+j]=data[i*5+j]
  }
 }
}

export function barkPlateAtTriangle(wood,triangle){
 const bark=wood?.[2]?.bark
 if(!bark||!Number.isInteger(triangle)||triangle<bark.substrateTriangles)return null
 let start=0,end=bark.panels.length
 while(start<end){
  const mid=(start+end)>>1,panel=bark.panels[mid]
  if(triangle<panel.firstTriangle)end=mid
  else if(triangle>=panel.firstTriangle+panel.triangleCount)start=mid+1
  else return panel
 }
 return null
}
