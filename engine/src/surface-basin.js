// Research: bounded, volume-conserving surface water on the SAME native
// triangulated terrain used by a host collider. Optional finite soil reservoirs. No river, rain,
// groundwater, momentum, swimming, or hidden terrain mutation.
import {equilibrateHydrostatic} from './surface-basin-hydrostatic.js'
const HYDROSTATIC='hydrostatic-spill-v1', DIFFUSIVE='diffusive-v1'
const EPS=1e-9, EDGE=1e-6, FLOW_EPS=1e-12, MAX_TRIANGLES=2048, MAX_VOLUME=32, MAX_OPERATIONS=1024
const beds=new WeakSet()
const MAX_SOIL=256
const req=(ok,why)=>{if(!ok)throw RangeError('Surface basin: '+why)}
const finite=Number.isFinite, integer=n=>Number.isSafeInteger(n)&&n>=0
export const surfaceBasinLimits=Object.freeze({triangles:MAX_TRIANGLES,vertices:MAX_TRIANGLES*6,volumeM3:MAX_VOLUME,operations:MAX_OPERATIONS})
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
const norm=n=>Object.is(n,-0)?0:n
const cross=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
const signedArea=p=>{let a=0;for(let i=1;i+1<p.length;i++)a+=cross(p[0],p[i],p[i+1]);return a*.5}
const area=p=>Math.abs(signedArea(p))
const bbox=p=>[Math.min(...p.map(q=>q[0])),Math.max(...p.map(q=>q[0])),Math.min(...p.map(q=>q[2])),Math.max(...p.map(q=>q[2]))]
const intersects=(a,b)=>a[1]>b[0]+EPS&&b[1]>a[0]+EPS&&a[3]>b[2]+EPS&&b[3]>a[2]+EPS
const pointKey=p=>Math.round(p[0]/EDGE)+','+Math.round(p[2]/EDGE)
const key3=p=>JSON.stringify(p.map(norm))
const close=(a,b)=>Math.abs(a[0]-b[0])<EPS&&Math.abs(a[1]-b[1])<EPS&&Math.abs(a[2]-b[2])<EPS
function clip(poly,distance){
 const out=[]
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=distance(a),db=distance(b)
  const inside=da>=-EPS,other=db>=-EPS
  if(inside)out.push(a)
  if(inside!==other){const t=clamp(da/(da-db));out.push(a.map((v,j)=>v+(b[j]-v)*t))}
 }
 return out.filter((p,i)=>!close(p,out[(i+out.length-1)%out.length]))
}
const clipRect=(p,b)=>clip(clip(clip(clip(p,q=>q[0]-b[0]),q=>b[1]-q[0]),q=>q[2]-b[2]),q=>b[3]-q[2])
function overlap(a,b){
 if(!intersects(a.box,b.box))return []
 let p=a.points
 for(let i=0;i<3&&p.length;i++)p=clip(p,q=>cross(b.points[i],b.points[(i+1)%3],q))
 return p
}
function token(points){return points.map(key3).sort().join(';')}
function triangle(points){
 if(cross(...points)<0)points=[points[0],points[2],points[1]]
 const A=area(points),y=points.map(p=>p[1]).sort((a,b)=>a-b)
 return {points,area:A,y,mean:(y[0]+y[1]+y[2])/3,box:bbox(points),key:token(points)}
}
export function triangleVolumeAt(cell,h){
 const [a,b,c]=cell.y,A=cell.area
 if(h<=a)return 0
 if(h>=c)return A*(h-cell.mean)
 if(h<=b&&b>a)return A*(h-a)**3/(3*(b-a)*(c-a))
 return Math.max(0,A*(h-cell.mean)+A*(c-h)**3/(3*(c-a)*(c-b)))
}
export function triangleLevelAt(cell,v){
 req(finite(v)&&v>=0,'volume')
 const [a,b,c]=cell.y,A=cell.area
 if(v===0)return a
 const full=A*(c-cell.mean)
 if(v>=full)return cell.mean+v/A
 const low=triangleVolumeAt(cell,b)
 if(v<=low&&low>0)return a+Math.cbrt(v*3*(b-a)*(c-a)/A)
 let lo=b,hi=c
 for(let i=0;i<40;i++){const mid=(lo+hi)/2;if(triangleVolumeAt(cell,mid)<v)lo=mid;else hi=mid}
 return (lo+hi)/2
}
// Only exact SINGLE upward terrain layer. Missing pages, overlap/cave floor,
// unpaired interior edges or discontinuous wall heights fail closed. Meshes
// are borrowed read-only; caller must use resident full native colliders.
export function createSurfaceWaterBed({bounds,revision,meshes}={}){
 req(Array.isArray(bounds)&&bounds.length===4&&bounds.every(finite)&&bounds[1]>bounds[0]&&bounds[3]>bounds[2]&&bounds[1]-bounds[0]<=12&&bounds[3]-bounds[2]<=12&&integer(revision)&&Array.isArray(meshes)&&meshes.length>0&&meshes.length<=16,'bed bounds/revision')
 const cells=[],vertical=[]
 for(const {vertices:v,indices:ix} of meshes){
  req(v?.length%3===0&&ix?.length%3===0&&v.length<=2000000&&ix.length<=2000000,'native mesh')
  for(let k=0;k<ix.length;k+=3){
   const points=[ix[k],ix[k+1],ix[k+2]].map(i=>{req(Number.isInteger(i)&&i>=0&&i*3+2<v.length,'mesh index');return [v[i*3],v[i*3+1],v[i*3+2]]})
   req(points.flat().every(finite),'native vertex')
   // Native winding has positive upward normal when projected cross<0.
   const projected=cross(...points),box=bbox(points)
   if(Math.abs(projected)<=EPS&&box[1]>=bounds[0]-EPS&&box[0]<=bounds[1]+EPS&&box[3]>=bounds[2]-EPS&&box[2]<=bounds[3]+EPS){req(vertical.length<4096,'vertical wall budget');vertical.push(points)}
   if(projected>=-EPS||!intersects(box,bounds))continue
   const poly=clipRect(points,bounds)
   if(poly.length<3)continue
   for(let j=1;j+1<poly.length;j++){
    const t=triangle([poly[0],poly[j],poly[j+1]])
    if(t.area<=EPS)continue
    req(cells.length<MAX_TRIANGLES,'triangle budget')
    cells.push(t)
   }
  }
 }
 cells.sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0)
 const expected=(bounds[1]-bounds[0])*(bounds[3]-bounds[2]),tol=Math.max(1e-7,expected*1e-6)
 req(cells.length>0,'missing terrain')
 let total=0
 for(let i=0;i<cells.length;i++){const a=cells[i];total+=a.area;for(let j=0;j<i;j++)req(area(overlap(a,cells[j]))<=EPS,'overlapping upward surface')}
 req(Math.abs(total-expected)<=tol,'incomplete terrain coverage')
 const byEdge=new Map(),edges=[]
 for(let i=0;i<cells.length;i++)for(let k=0;k<3;k++){
  const p=cells[i].points[k],q=cells[i].points[(k+1)%3],a=pointKey(p),b=pointKey(q)
  req(a!==b,'degenerate edge')
  const key=a<b?a+';'+b:b+';'+a,ends=a<b?[p,q]:[q,p],entry={i,ends}
  const list=byEdge.get(key)??[];req(list.length<2,'nonmanifold edge');list.push(entry);byEdge.set(key,list)
 }
 const onBoundary=([p,q])=>[0,1,2,3].some(side=>{const axis=side<2?0:2;return Math.abs(p[axis]-bounds[side])<=EDGE&&Math.abs(q[axis]-bounds[side])<=EDGE})
 const pending=[]
 for(const list of byEdge.values()){
  if(list.length===1){if(!onBoundary(list[0].ends))pending.push(list[0]);continue}
  const [a,b]=list
  if(!a.ends.every((v,j)=>Math.abs(v[1]-b.ends[j][1])<=EDGE*2)){pending.push(a,b);continue}
  const [p,q]=a.ends,length=Math.hypot(p[0]-q[0],p[2]-q[2]),lo=Math.max(Math.min(p[1],q[1]),Math.min(...b.ends.map(v=>v[1]))),hi=Math.max(p[1],q[1],...b.ends.map(v=>v[1]))
  edges.push(Object.freeze({a:a.i,b:b.i,length,lo,hi,wall:false}))
 }
 // Native vertical faces have zero horizontal projection. Two adjacent
 // upward contours may therefore describe a real step with a T-junction.
 // Pair only collinear, opposite-side intervals and certify its actual
 // vertical wall area before allowing overflow above the HIGH crest.
 const line=entry=>{
  const [p,q]=entry.ends,len=Math.hypot(q[0]-p[0],q[2]-p[2]),ux=(q[0]-p[0])/len,uz=(q[2]-p[2])/len
  const project=r=>(r[0]-p[0])*ux+(r[2]-p[2])*uz,offset=r=>(r[0]-p[0])*uz-(r[2]-p[2])*ux
  const center=cells[entry.i].points.reduce((s,v)=>v.map((n,k)=>s[k]+n/3),[0,0,0])
  return {...entry,p,q,len,project,offset,side:Math.sign(offset(center)),covered:[],height:t=>p[1]+(q[1]-p[1])*t/len}
 }
 const partial=pending.map(line);let wallSegments=0
 for(let i=0;i<partial.length;i++)for(let j=0;j<i;j++){
  const a=partial[i],b=partial[j]
  if(a.i===b.i||a.side===0||b.ends.some(p=>Math.abs(a.offset(p))>EDGE)||Math.sign(a.offset(cells[b.i].points.reduce((s,v)=>v.map((n,k)=>s[k]+n/3),[0,0,0])))!==-a.side)continue
  const t0=a.project(b.p),t1=a.project(b.q),l=Math.max(0,Math.min(t0,t1)),r=Math.min(a.len,Math.max(t0,t1))
  if(r-l<=EDGE)continue
  const bh=t=>b.p[1]+(b.q[1]-b.p[1])*(t-t0)/(t1-t0),ah=a.height
  const split=[l,r],dl=ah(l)-bh(l),dr=ah(r)-bh(r)
  if(dl*dr<0)split.splice(1,0,l+(r-l)*dl/(dl-dr))
  a.covered.push([l,r]);const z0=(l-t0)/(t1-t0)*b.len,z1=(r-t0)/(t1-t0)*b.len;b.covered.push([Math.min(z0,z1),Math.max(z0,z1)])
  for(let k=0;k+1<split.length;k++){
   const min=split[k],max=split[k+1],span=max-min
   if(span<=EPS)continue
   const top=t=>Math.max(ah(t),bh(t)),bottom=t=>Math.min(ah(t),bh(t)),wallArea=span*((top(min)-bottom(min))+(top(max)-bottom(max)))/2
   if(wallArea>EDGE*span){
    let covered=0;const polygons=[]
    for(const face of vertical){
     if(face.some(p=>Math.abs(a.offset(p))>EDGE))continue
     let poly=face.map(p=>[a.project(p),0,p[1]])
     poly=clip(clip(clip(clip(poly,p=>p[0]-min),p=>max-p[0]),p=>p[2]-bottom(p[0])),p=>top(p[0])-p[2])
     const A=area(poly);if(A<=EPS)continue
     if(signedArea(poly)<0)poly.reverse()
     for(const prev of polygons){let overlapPoly=poly;for(let s=0;s<prev.length&&overlapPoly.length;s++)overlapPoly=clip(overlapPoly,p=>cross(prev[s],prev[(s+1)%prev.length],p));req(area(overlapPoly)<=EPS,'overlapping wall faces')}
     polygons.push(poly);covered+=A
    }
    req(Math.abs(covered-wallArea)<=Math.max(1e-7,wallArea*1e-5),'uncertified vertical wall')
    wallSegments++
   }
   edges.push(Object.freeze({a:a.i,b:b.i,length:span,lo:Math.min(top(min),top(max)),hi:Math.max(top(min),top(max)),wall:wallArea>EDGE*span}))
  }
 }
 for(const a of partial){
  a.covered.sort((x,y)=>x[0]-y[0]);let end=0
  for(const [l,r] of a.covered){req(Math.abs(l-end)<=EDGE*2,'unpaired or overlapping interior interval');end=r}
  req(Math.abs(end-a.len)<=EDGE*2,'unpaired interior terrain edge')
 }
 req(edges.length<=MAX_TRIANGLES*6,'edge budget')
 const freeze=cell=>Object.freeze({...cell,points:Object.freeze(cell.points.map(p=>Object.freeze(p))),y:Object.freeze(cell.y),box:Object.freeze(cell.box)})
 const key=JSON.stringify([bounds,cells.map(c=>c.key)])
 const bed=Object.freeze({revision,bounds:Object.freeze(bounds.slice()),key,cells:Object.freeze(cells.map(freeze)),edges:Object.freeze(edges),wallSegments});beds.add(bed);return bed
}
function polygonVolume(poly,level){
 const p=clip(poly,q=>level-q[1]);let v=0
 if(p.length<3)return 0
 for(let i=1;i+1<p.length;i++){const t=[p[0],p[i],p[i+1]];v+=area(t)*Math.max(0,level-(t[0][1]+t[1][1]+t[2][1])/3)}
 return v
}
const sum=a=>a.reduce((s,v)=>s+v,0)
const idOK=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:-]{1,80}$/.test(s)
const tolerance=v=>Math.max(1e-9,v*1e-8)
// A top-down point query owns the highest native upward support at a
// certified vertical seam. The sorted first triangle remains exact for an
// interior point or a continuous shared edge; only a genuine height break
// needs the bounded incident-triangle scan.
function groundAt(c,x,z){
 const [a,b,d]=c.points,den=cross(a,b,d)
 const wb=cross(a,[x,0,z],d)/den,wc=cross(a,b,[x,0,z])/den
 return a[1]+wb*(b[1]-a[1])+wc*(d[1]-a[1])
}
function locate(bed,x,z){
 const point=[x,0,z],inside=c=>c.points.every((p,i)=>cross(p,c.points[(i+1)%3],point)>=-EPS)
 const first=bed.cells.findIndex(inside)
 if(first<0)return first
 // Covered bed edges are certified by native wall geometry. A bed with
 // no walls cannot have distinct-height incident upward supports.
 if(!bed.wallSegments)return first
 const c=bed.cells[first]
 if(c.points.every((p,i)=>cross(p,c.points[(i+1)%3],point)>EPS))return first
 let best=first,top=groundAt(c,x,z)
 for(let i=first+1;i<bed.cells.length;i++)if(inside(bed.cells[i])){
  const h=groundAt(bed.cells[i],x,z)
  // Equal/continuous height within the native edge certification tolerance
  // keeps the original deterministic key and its existing volume.
  if(h>top+2*EDGE){best=i;top=h}
 }
 return best
}
// Validate the complete source/cargo ledger even if the native bed is not
// resident yet. Geometry/capacity witnesses still require the actual bed.
function readSurfaceLedger(s,cargoCapacityM3,soilEnabled=false,boundaryEnabled=false,flowMode=DIFFUSIVE){
 const hydrostatic=flowMode===HYDROSTATIC
 req(flowMode===DIFFUSIVE||hydrostatic&&!soilEnabled&&!boundaryEnabled&&cargoCapacityM3===0,'flow mode')
 const allowed=hydrostatic?s?.version===5&&s.flowMode===HYDROSTATIC:boundaryEnabled?s?.version===4&&soilEnabled&&cargoCapacityM3===0:(s?.version===1||((s?.version===2||s?.version===3&&soilEnabled)&&cargoCapacityM3>0&&s.cargoCapacityM3===cargoCapacityM3))
 req(finite(cargoCapacityM3)&&cargoCapacityM3>=0&&cargoCapacityM3<=MAX_VOLUME&&
  allowed&&
  typeof s.bedKey==='string'&&integer(s.revision)&&integer(s.tick)&&finite(s.poured)&&s.poured>=0&&s.poured<=MAX_VOLUME&&
  Array.isArray(s.volumes)&&s.volumes.length>0&&s.volumes.length<=MAX_TRIANGLES&&s.volumes.every(v=>finite(v)&&v>=0)&&
  Array.isArray(s.receipts)&&s.receipts.length<=MAX_OPERATIONS&&s.receipts.every(r=>Array.isArray(r)&&r.length===2&&idOK(r[0])&&finite(r[1])&&r[1]>=EPS)&&
  new Set(s.receipts.map(r=>r[0])).size===s.receipts.length&&Math.abs(sum(s.receipts.map(r=>r[1]))-s.poured)<=tolerance(s.poured),'checkpoint ledger')
 // Legacy diffusive ledgers can also be admitted while their native bed is
 // absent. A hole (even in a dry cell) becomes NaN when copied to Float64Array.
 // Preserve all valid dense V1–4 ledgers and reject only absent own volume slots.
 if(!hydrostatic)for(let i=0;i<s.volumes.length;i++)req(Object.hasOwn(s.volumes,i),'checkpoint dense volume')
 // V5 admits a parked ledger before a native bed is resident. Array
 // methods skip holes (and may read inherited elements); a sparse zero
 // volume must not look conserved until restore discovers the missing slot.
 // V5 additionally makes every receipt vector explicit.
 if(hydrostatic){
  const dense=a=>{for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))return false;return true}
  req(dense(s.volumes)&&dense(s.receipts)&&s.receipts.every(dense),'checkpoint dense arrays')
 }
 const seen=new Map(s.receipts),transfers=new Map(),soil=new Map(),direct=new Map();let cargo=0,exported=0
 if(s.version===2||s.version===3||s.version===4){
  const rows=boundaryEnabled?s.boundaryReceipts:s.transfers
  req(Array.isArray(rows)&&rows.length<=MAX_OPERATIONS&&(boundaryEnabled?
    s.cargoM3===undefined&&s.cargoCapacityM3===undefined&&s.transfers===undefined&&finite(s.exportedM3)&&s.exportedM3>=0&&s.exportedM3<=MAX_VOLUME:
    s.boundaryReceipts===undefined&&s.exportedM3===undefined&&finite(s.cargoM3)&&s.cargoM3>=0&&s.cargoM3<=cargoCapacityM3+EPS),'cargo checkpoint')
  let lastTransferTick=0,lastTransferRevision=0,imported=0
  for(const row of rows){
   req(Array.isArray(row)&&(row.length===7&&(boundaryEnabled?['collect','deposit']:['source','collect','deposit']).includes(row[1])||(s.version===3||s.version===4)&&row.length===8&&row[1]==='irrigate'&&idOK(row[7]))&&idOK(row[0])&&finite(row[2])&&row[2]>=EPS&&row[2]<=(boundaryEnabled?MAX_VOLUME:cargoCapacityM3)+EPS&&integer(row[3])&&row[3]<=s.tick&&integer(row[4])&&row[4]<=s.revision&&finite(row[5])&&finite(row[6])&&!transfers.has(row[0]),'cargo receipt')
   const [id,kind,amount,at,rev,x,z,receiver]=row
   req(at>=lastTransferTick&&rev>=lastTransferRevision,'cargo receipt order');lastTransferTick=at;lastTransferRevision=rev
   req((boundaryEnabled?kind!=='collect':kind==='source')?seen.get(id)===amount:!seen.has(id),'cargo source identity')
   if(boundaryEnabled){
    if(kind==='collect')exported+=amount;else imported+=amount
    req(exported<=imported+EPS&&imported<=MAX_VOLUME+EPS,'boundary receipt balance')
   }else{
    cargo+=kind==='deposit'||kind==='irrigate'?-amount:amount
    req(cargo>=-EPS&&cargo<=cargoCapacityM3+EPS,'cargo receipt balance')
   }
   if(kind==='irrigate')direct.set(receiver,(direct.get(receiver)??0)+amount)
   transfers.set(id,row.slice(1))
  }
  if(boundaryEnabled){
   req(Math.abs(imported-s.poured)<=tolerance(s.poured)&&Math.abs(exported-s.exportedM3)<=tolerance(s.poured)&&s.receipts.length===rows.filter(r=>r[1]!=='collect').length,'boundary checkpoint balance')
   exported=s.exportedM3
  }else{req(Math.abs(cargo-s.cargoM3)<=EPS,'cargo checkpoint balance');cargo=s.cargoM3}
 }else req(s.cargoM3===undefined&&s.transfers===undefined&&s.cargoCapacityM3===undefined&&s.boundaryReceipts===undefined&&s.exportedM3===undefined,'unexpected cargo')
 let soilTick=s.tick,surfaceEvaporated=0
 if(s.version===3||s.version===4){
  req(integer(s.soilTick)&&s.soilTick===s.tick&&finite(s.surfaceEvaporatedM3)&&s.surfaceEvaporatedM3>=0&&s.surfaceEvaporatedM3<=MAX_VOLUME&&Array.isArray(s.soil)&&s.soil.length<=MAX_SOIL,'soil checkpoint')
  soilTick=s.soilTick;surfaceEvaporated=s.surfaceEvaporatedM3
  for(const row of s.soil){
   req(Array.isArray(row)&&row.length===7&&idOK(row[0])&&!soil.has(row[0])&&row.slice(1).every(v=>finite(v)&&v>=0&&v<=MAX_VOLUME),'soil row')
   const [id,capacity,stored,infiltrated,evaporated,drained,uptake]=row
   req(capacity>=EPS&&stored<=capacity+EPS&&Math.abs(stored+evaporated+drained+uptake-(direct.get(id)??0)-infiltrated)<=tolerance(s.poured),'soil balance')
   soil.set(id,row.slice(1))
  }
  req([...direct.keys()].every(id=>soil.has(id)),'missing irrigated soil')
 }else req(s.soil===undefined&&s.soilTick===undefined&&s.surfaceEvaporatedM3===undefined,'unexpected soil')
 req(Math.abs(sum(s.volumes)+cargo+soilAccounted(soil)+surfaceEvaporated+exported-s.poured)<=tolerance(s.poured),'total checkpoint conservation')
 return {cargo,seen,transfers,soil,soilTick,surfaceEvaporated,exported}
}
// Soil rows retain independent cumulative physical outputs; no source is
// invented by normalized meteorological moisture or crop hydration.
const soilAccounted=rows=>sum([...rows.values()].map(([,stored,,evaporated,drained,uptake])=>stored+evaporated+drained+uptake))
const soilTotals=rows=>{const totals={soilM3:0,infiltratedM3:0,evaporatedM3:0,drainedM3:0,uptakeM3:0};for(const [,stored,infiltrated,evaporated,drained,uptake] of rows.values()){totals.soilM3+=stored;totals.infiltratedM3+=infiltrated;totals.evaporatedM3+=evaporated;totals.drainedM3+=drained;totals.uptakeM3+=uptake}return totals}
function validateReceiver(r){
 req(r&&idOK(r.id)&&finite(r.capacityM3)&&r.capacityM3>=EPS&&r.capacityM3<=MAX_VOLUME&&finite(r.roomM3)&&r.roomM3>=0&&r.roomM3<=r.capacityM3&&(r.minTransferM3===undefined||finite(r.minTransferM3)&&r.minTransferM3>=EPS&&r.minTransferM3<=r.capacityM3),'soil receiver')
}
function soilRow(rows,r){
 validateReceiver(r)
 const existing=rows.get(r.id)
 req(!existing||existing[0]===r.capacityM3,'soil capacity identity')
 req(existing||rows.size<MAX_SOIL,'soil quota')
 return existing?.slice()??[r.capacityM3,0,0,0,0,0]
}
export function validateSurfaceBasinLedger(checkpoint,{cargoCapacityM3=0,soilEnabled=false,boundaryEnabled=false,flowMode=DIFFUSIVE}={}){
 readSurfaceLedger(checkpoint,cargoCapacityM3,soilEnabled,boundaryEnabled,flowMode);return true
}
export function createSurfaceBasin({bed,stepTicks=6,conductance=.32,maxDepth=.62,checkpoint=null,cargoCapacityM3=0,soilEnabled=false,boundaryEnabled=false,flowMode=DIFFUSIVE}={}){
 const hydrostatic=flowMode===HYDROSTATIC
 req(flowMode===DIFFUSIVE||hydrostatic&&!soilEnabled&&!boundaryEnabled&&cargoCapacityM3===0,'flow mode')
 const equilibrate=(terrain,values,maxLevel=Infinity)=>equilibrateHydrostatic(terrain,values,maxDepth,{triangleVolumeAt,triangleLevelAt,maxLevel})
 req(beds.has(bed)&&integer(stepTicks)&&stepTicks>=1&&stepTicks<=15&&finite(conductance)&&conductance>0&&conductance<=1&&finite(maxDepth)&&maxDepth>0&&maxDepth<=2&&finite(cargoCapacityM3)&&cargoCapacityM3>=0&&cargoCapacityM3<=MAX_VOLUME&&typeof soilEnabled==='boolean'&&typeof boundaryEnabled==='boolean'&&(boundaryEnabled?soilEnabled&&cargoCapacityM3===0:!soilEnabled||cargoCapacityM3>0),'configuration')
 let current=bed,vol=new Float64Array(bed.cells.length),tick=0,poured=0,seen=new Map(),generation=0,cargo=0,transfers=new Map(),soil=new Map(),soilTick=0,surfaceEvaporated=0,exported=0
 const conserved=(v,carried=cargo,total=poured,rows=soil,evaporated=surfaceEvaporated,exited=exported)=>Math.abs(sum(v)+carried+soilAccounted(rows)+evaporated+exited-total)<=tolerance(total)
 if(checkpoint!==null){
  const s=checkpoint,ledger=readSurfaceLedger(s,cargoCapacityM3,soilEnabled,boundaryEnabled,flowMode)
  req(s.bedKey===bed.key&&s.revision===bed.revision&&s.stepTicks===stepTicks&&s.conductance===conductance&&s.maxDepth===maxDepth&&
   s.volumes.length===vol.length&&s.volumes.every((v,i)=>v<=triangleVolumeAt(bed.cells[i],bed.cells[i].y[0]+maxDepth)+EPS),'checkpoint geometry')
  if(hydrostatic){const restored=equilibrate(bed,s.volumes);req(restored.ok&&restored.unchanged,'checkpoint hydrostatic equilibrium')}
  vol.set(s.volumes);tick=s.tick;poured=s.poured;({cargo,seen,transfers,soil,soilTick,surfaceEvaporated,exported}=ledger)
 }
 function pour({id,revision,atTick,x,z,volumeM3}){
  req(!boundaryEnabled&&idOK(id)&&revision===current.revision&&atTick===tick&&finite(x)&&finite(z)&&finite(volumeM3)&&volumeM3>=1e-9,'pour receipt')
  const i=locate(current,x,z)
  if(seen.has(id)||transfers.has(id))return {status:'duplicate',admittedM3:0}
  req(i>=0&&poured+volumeM3<=MAX_VOLUME&&seen.size<MAX_OPERATIONS,'pour bounds/budget')
  if(vol[i]+volumeM3>triangleVolumeAt(current.cells[i],current.cells[i].y[0]+maxDepth)+EPS)return {status:'capacity',admittedM3:0}
  let hydrostaticReceipt
  if(hydrostatic){
   // Deposit and equilibrium form one transaction. No intermediate
   // disconnected/high water state is published, even on a refused outlet.
   const candidate=vol.slice();candidate[i]+=volumeM3
   const result=equilibrate(current,candidate)
   if(!result.ok)return {status:'hydrostatic-review',reason:result.reason,admittedM3:0}
   req(conserved(result.volumes,cargo,poured+volumeM3),'hydrostatic conservation')
   vol=Float64Array.from(result.volumes)
   hydrostaticReceipt={ops:result.ops,spills:result.spills,merges:result.merges,witness:result.witness??[]}
  }else vol[i]+=volumeM3
  poured+=volumeM3;seen.set(id,volumeM3);generation++
  return {status:'committed',admittedM3:volumeM3,cell:i,tick,...(hydrostatic?{hydrostatic:hydrostaticReceipt}:{})}
 }
 function step(next,receivers,surfaceEvaporation){
  req(integer(next)&&next===tick+stepTicks&&(!soilEnabled?receivers===undefined&&surfaceEvaporation===undefined:soilTick===tick&&Array.isArray(receivers)&&(surfaceEvaporation===undefined||typeof surfaceEvaporation==='function'||finite(surfaceEvaporation)&&surfaceEvaporation>=0&&surfaceEvaporation<=1)),'fixed step')
  // Basin-only hydrostatic mode has no momentum or unmetered sources.
  // Keep the same fixed clock and transaction generation; no re-solve in a settled tick.
  if(hydrostatic){tick=next;generation++;return {tick,movedM3:0,edges:0,volumeM3:sum(vol)}}
  const n=vol.length,levels=Array.from(vol,(v,i)=>triangleLevelAt(current.cells[i],v)),out=new Float64Array(n),incoming=new Float64Array(n),outLimit=new Float64Array(n),inLimit=new Float64Array(n),flux=[]
  const dt=stepTicks/60
  for(const e of current.edges){
   const a=levels[e.a]>levels[e.b]?e.a:e.b,b=a===e.a?e.b:e.a,hi=levels[a],lo=levels[b]
   const head=hi-Math.max(lo,e.lo),depth=hi-e.lo
   if(!(head>EPS&&depth>EPS&&vol[a]>0))continue
   const span=e.hi-e.lo,wet=span>EPS?clamp(depth/span):1,section=e.length*wet*(depth-span*wet*.5)
   // Conservative diffusive orifice-like edge flux, no momentum claim.
   // Pair midpoint and a simultaneous donor/receiver limit avoid overshoot.
   const midpoint=Math.max(e.lo,(hi+lo)*.5),limitOut=Math.max(0,vol[a]-triangleVolumeAt(current.cells[a],midpoint)),limitIn=Math.max(0,triangleVolumeAt(current.cells[b],Math.min(midpoint,current.cells[b].y[0]+maxDepth))-vol[b])
   const q=Math.min(conductance*section*Math.sqrt(2*9.81*head)*dt,limitOut,limitIn)
   if(q>FLOW_EPS){flux.push({a,b,q});out[a]+=q;incoming[b]+=q;outLimit[a]=Math.max(outLimit[a],limitOut);inLimit[b]=Math.max(inLimit[b],limitIn)}
  }
  const nextVol=vol.slice();let moved=0
  for(const {a,b,q} of flux){const d=q*Math.min(1,outLimit[a]/out[a],inLimit[b]/incoming[b]);if(d<=FLOW_EPS)continue;nextVol[a]-=d;nextVol[b]+=d;moved+=d}
  // Floating roundoff can never silently remove a water lot.
  req(nextVol.every(v=>finite(v)&&v>=-EPS),'negative flux')
  for(let i=0;i<n;i++)if(nextVol[i]<0){const d=-nextVol[i],j=nextVol.findIndex(v=>v>=d);req(j>=0,'roundoff balance');nextVol[i]=0;nextVol[j]-=d}
  req(conserved(nextVol)&&nextVol.every((v,i)=>v<=triangleVolumeAt(current.cells[i],current.cells[i].y[0]+maxDepth)+EPS),'conservation/depth')
  // The following soil transfer is staged against the same post-flow
  // volumes. Invalid receivers fail before publishing either phase.
  const nextSoil=soilEnabled?advanceSoil(receivers,nextVol):soil
  let nextEvaporated=surfaceEvaporated
  if(soilEnabled&&surfaceEvaporation)for(let i=0;i<nextVol.length;i++){
   if(nextVol[i]<=FLOW_EPS)continue
   const cell=current.cells[i],level=triangleLevelAt(cell,nextVol[i]),poly=clip(cell.points,p=>level-p[1])
   const wetArea=area(poly)
   if(wetArea<=EPS)continue
   const center=poly.reduce((q,p)=>[q[0]+p[0]/poly.length,q[1]+p[2]/poly.length],[0,0])
   const rate=typeof surfaceEvaporation==='function'?surfaceEvaporation(...center):surfaceEvaporation
   req(finite(rate)&&rate>=0&&rate<=1,'surface evaporation')
   const amount=Math.min(nextVol[i],rate*wetArea*dt)
   if(amount>0){nextVol[i]-=amount;nextEvaporated+=amount}
  }
  req(conserved(nextVol,cargo,poured,nextSoil,nextEvaporated),'coupled step conservation')
  vol=nextVol;soil=nextSoil;surfaceEvaporated=nextEvaporated;tick=next;if(soilEnabled)soilTick=next;generation++
  return {tick,movedM3:moved,edges:flux.length,volumeM3:sum(vol),...(soilEnabled?{...soilTotals(soil),surfaceEvaporatedM3:surfaceEvaporated}:{})}
 }
 // The portable compartment (v2/v3) and measured local boundary
 // exchange (v4) use one geometric transaction. In v4 the host owns all
 // portable custody and external sources. Local imports/exports are
 // internal network exchanges, not new external river admissions.
 const stageCargo=request=>stageTransfer(request,false)
 const stageBoundary=request=>stageTransfer(request,true)
 function stageTransfer({id,kind,revision,atTick,x,z,volumeM3,maxLevel=Infinity,receiver}={},boundary){
  const limit=boundary?MAX_VOLUME:cargoCapacityM3,kindOK=(boundary?['collect','deposit']:['source','collect','deposit']).includes(kind)||soilEnabled&&kind==='irrigate'
  req(boundary===boundaryEnabled&&limit>0&&idOK(id)&&kindOK&&revision===current.revision&&atTick===tick&&finite(x)&&finite(z)&&finite(volumeM3)&&volumeM3>=EPS&&volumeM3<=limit&&(maxLevel===Infinity||finite(maxLevel)),'cargo request')
  if(seen.has(id)||transfers.has(id))return {status:'duplicate'}
  req(transfers.size<MAX_OPERATIONS,'cargo receipt budget')
  const receiverId=kind==='irrigate'?receiver?.id:null
  const oldVol=vol,oldCargo=cargo,oldPoured=poured,oldGeneration=generation,oldBed=current,oldSoil=soil,oldExported=exported
  const nextVol=vol.slice(),nextSoil=new Map(soil);let nextCargo=cargo,nextPoured=poured,nextExported=exported,amount,i=-1
  // Imported water is constrained by the global host's already owned
  // volume (the requested amount), and the local cumulative input budget.
  const available=boundary?Math.min(volumeM3,Math.max(0,MAX_VOLUME-poured)):Math.min(volumeM3,cargo)
  if(kind==='source'){
   req(seen.size<MAX_OPERATIONS,'source receipt budget')
   amount=Math.min(volumeM3,cargoCapacityM3-cargo,MAX_VOLUME-poured)
   if(amount<EPS)return {status:'capacity'}
   nextCargo+=amount;nextPoured+=amount
  }else if(kind==='irrigate'){
   validateReceiver(receiver)
   if(locate(current,x,z)<0)return {status:'outside'}
   if(!boundary&&cargo<EPS)return {status:'empty'}
   const row=soilRow(soil,receiver),minimum=receiver.minTransferM3??EPS
   amount=Math.min(available,Math.max(0,receiver.roomM3-row[1]))
   if(boundary&&available<minimum)return {status:'precision'}
   if(amount<minimum)return {status:'saturated'}
   row[1]+=amount;nextSoil.set(receiver.id,row)
   if(boundary)nextPoured+=amount;else nextCargo-=amount
  }else{
   const point=sample(x,z)
   if(!point)return {status:'outside'}
   i=point.i
   if(kind==='collect'){
    if(point.depth<.002)return {status:'dry'}
    amount=Math.min(volumeM3,vol[i],boundary?MAX_VOLUME-exported:cargoCapacityM3-cargo)
    if(amount<EPS)return {status:'capacity'}
    nextVol[i]-=amount
    if(boundary)nextExported+=amount;else nextCargo+=amount
   }else{
    if(!boundary&&cargo<EPS)return {status:'empty'}
    const cell=current.cells[i],capacity=triangleVolumeAt(cell,Math.min(maxLevel,cell.y[0]+maxDepth))
    amount=Math.min(available,Math.max(0,capacity-vol[i]))
    if(amount<EPS)return {status:'capacity'}
    nextVol[i]+=amount
    if(boundary)nextPoured+=amount;else nextCargo-=amount
   }
  }
  req(nextCargo>=0&&nextCargo<=cargoCapacityM3+EPS&&nextVol.every(v=>finite(v)&&v>=0)&&conserved(nextVol,nextCargo,nextPoured,nextSoil,surfaceEvaporated,nextExported),'cargo conservation')
  const ingress=boundary?kind!=='collect':kind==='source'
  let applied=false,closed=false
  return Object.freeze({status:'ready',amountM3:amount,
   commit(){req(!closed&&!applied&&generation===oldGeneration&&current===oldBed&&vol===oldVol&&cargo===oldCargo&&poured===oldPoured&&soil===oldSoil&&exported===oldExported,'stale cargo stage')
    vol=nextVol;cargo=nextCargo;poured=nextPoured;soil=nextSoil;exported=nextExported
    if(ingress)seen.set(id,amount)
    transfers.set(id,[kind,amount,tick,current.revision,x,z,...(kind==='irrigate'?[receiverId]:[])]);generation++;applied=true
    const local=sum(vol)+soilAccounted(soil)+surfaceEvaporated
    return {status:'committed',id,kind,amountM3:amount,cell:i,tick,revision:current.revision,x,z,
     ...(boundary?{importedM3:poured,exportedM3:exported,localAccountedM3:local}:{cargoM3:cargo,totalM3:local+cargo}),
     volumeM3:sum(vol),...(kind==='irrigate'?{receiver:receiverId,soilM3:soil.get(receiverId)[1]}:{})}
   },
   rollback(){if(closed)return false;if(applied){req(generation===oldGeneration+1&&current===oldBed&&vol===nextVol&&cargo===nextCargo&&poured===nextPoured&&soil===nextSoil&&exported===nextExported,'stale cargo rollback')
    vol=oldVol;cargo=oldCargo;poured=oldPoured;soil=oldSoil;exported=oldExported;transfers.delete(id);if(ingress)seen.delete(id);generation++}
    closed=true;return applied}
  })
 }
 // A fixed following phase of the surface step. The host supplies actual
 // rooted footprints and permeability, not water. Every withdrawal is
 // bounded both by the wetted intersection and remaining pore capacity.
 function advanceSoil(receivers,next){
  req(soilEnabled&&Array.isArray(receivers)&&receivers.length<=MAX_SOIL,'soil receivers')
  const keys=new Set(),rows=new Map(soil),dt=stepTicks/60
  for(const r of [...receivers].sort((a,b)=>String(a?.id)<String(b?.id)?-1:String(a?.id)>String(b?.id)?1:0)){
   validateReceiver(r)
   req(!keys.has(r.id)&&Array.isArray(r.bounds)&&r.bounds.length===4&&r.bounds.every(finite)&&r.bounds[1]>r.bounds[0]&&r.bounds[3]>r.bounds[2]&&r.bounds[1]-r.bounds[0]<=12&&r.bounds[3]-r.bounds[2]<=12&&
      (r.minWaterSurfaceY===undefined||finite(r.minWaterSurfaceY))&&(r.rootSurfaceY===undefined||finite(r.rootSurfaceY)&&finite(r.minWaterSurfaceY)&&r.rootSurfaceY>r.minWaterSurfaceY)&&[r.infiltrationMPerSecond,r.evaporationM3PerSecond,r.drainageM3PerSecond,r.uptakeM3PerSecond].every(v=>finite(v)&&v>=0&&v<=1),'soil rates/bounds')
   keys.add(r.id)
   const row=soilRow(rows,r),was=rows.has(r.id)
   // Rain/legacy watering are not quantified sources. A smaller external
   // room only drains surplus previously-accounted litres.
   const overflow=Math.max(0,row[1]-r.roomM3),drain=Math.min(row[1]-overflow,r.drainageM3PerSecond*dt)
   row[1]-=overflow+drain;row[4]+=overflow+drain
   const evaporate=Math.min(row[1],r.evaporationM3PerSecond*dt);row[1]-=evaporate;row[3]+=evaporate
   const uptake=Math.min(row[1],r.uptakeM3PerSecond*dt);row[1]-=uptake;row[5]+=uptake
   for(let i=0;i<next.length&&row[1]<r.roomM3-EPS;i++){
    if(next[i]<=FLOW_EPS)continue
    const cell=current.cells[i]
    if(!intersects(cell.box,r.bounds))continue
    const level=triangleLevelAt(cell,next[i])
    if(r.minWaterSurfaceY!==undefined&&level<r.minWaterSurfaceY)continue
    const poly=clip(clipRect(cell.points,r.bounds),p=>level-p[1]),wetArea=area(poly)
    if(wetArea<=EPS)continue
    const available=polygonVolume(poly,level)
    const lift=r.rootSurfaceY===undefined?1:clamp((level-r.minWaterSurfaceY)/(r.rootSurfaceY-r.minWaterSurfaceY))
    const amount=Math.min(next[i],available,r.infiltrationMPerSecond*wetArea*lift*dt,r.roomM3-row[1])
    if(amount<=FLOW_EPS)continue
    row[1]+=amount;row[2]+=amount;next[i]-=amount
   }
   if(was||row[1]>0)rows.set(r.id,row)
  }
  req(next.every(v=>finite(v)&&v>=0)&&conserved(next,cargo,poured,rows),'soil step conservation')
  return rows
 }
 // Refit the same bounded domain only after the host has a committed native
 // remesh. Remap every old wet column through exact projected intersections;
 // the new ground may raise/lower its surface, not consume the water.
 function stageRebase(next,{revision,maxLevel=Infinity}={}){
  req(revision===current.revision&&beds.has(next)&&next.revision>current.revision&&JSON.stringify(next.bounds)===JSON.stringify(current.bounds)&&(maxLevel===Infinity||finite(maxLevel)),'terrain revision/domain')
  const oldBed=current,oldVol=vol,oldGeneration=generation,staged=new Float64Array(next.cells.length);let roundoffM3=0
  for(let i=0;i<vol.length;i++){
   const amount=vol[i];if(!(amount>0))continue
   const old=current.cells[i],h=triangleLevelAt(old,amount),shares=[],overlaps=[];let total=0,covered=0
   for(let j=0;j<next.cells.length;j++){
    const poly=overlap(old,next.cells[j]),A=area(poly);if(A<=EPS)continue
    covered+=A;overlaps.push(j);const water=polygonVolume(poly,h);if(water>0){shares.push([j,water]);total+=water}
   }
   req(Math.abs(covered-old.area)<=Math.max(1e-7,old.area*1e-6),'remap coverage')
   // At sub-nanolitre precision a wet cap can be smaller than the native
   // coordinate ULP. Keep this tiny volume at the actual lowest vertex,
   // in an overlapping new cell; account for the approximation explicitly.
   if(!(total>0)&&amount<=FLOW_EPS){
    const p=old.points.slice().sort((a,b)=>a[1]-b[1])[0],j=overlaps.find(i=>next.cells[i].points.every((q,k)=>cross(q,next.cells[i].points[(k+1)%3],p)>=-EPS))
    req(j!==undefined,'roundoff location');staged[j]+=amount;roundoffM3+=amount;continue
   }
   req(total>0&&Math.abs(total-amount)<=tolerance(amount),'remap volume')
   let remaining=amount
   for(let k=0;k<shares.length;k++){const [j,weight]=shares[k],share=k===shares.length-1?remaining:Math.min(remaining,amount*weight/total);staged[j]+=share;remaining-=share}
  }
  req(conserved(staged)&&roundoffM3<=1e-9&&staged.every((v,i)=>v<=triangleVolumeAt(next.cells[i],Math.min(maxLevel,next.cells[i].y[0]+maxDepth))+EPS),'terrain conservation/depth')
  if(hydrostatic){const result=equilibrate(next,staged,maxLevel);req(result.ok&&conserved(result.volumes),'hydrostatic terrain review');staged.set(result.volumes)}
  let applied=false,closed=false
  return Object.freeze({
   commit(){req(!closed&&!applied&&generation===oldGeneration&&current===oldBed&&vol===oldVol,'stale terrain stage')
    current=next;vol=staged;generation++;applied=true
    return {revision:current.revision,volumeM3:sum(vol),cells:vol.length,roundoffM3}},
   rollback(){if(closed)return false;if(applied){req(generation===oldGeneration+1&&current===next&&vol===staged,'stale terrain rollback');current=oldBed;vol=oldVol;generation++}closed=true;return applied},
  })
 }
 function rebase(next,options){return stageRebase(next,options).commit()}
 // Explicitly consume an unobserved/unloaded gap without inventing flow.
 // Only after the host reacquires the exact complete native terrain.
 function resume(atTick,residentBed){req(integer(atTick)&&atTick>=tick&&beds.has(residentBed)&&residentBed.revision===current.revision&&residentBed.key===current.key,'resume authority/clock');if(atTick===tick)return false;tick=atTick;if(soilEnabled)soilTick=atTick;generation++;return true}
 function sample(x,z){
  req(finite(x)&&finite(z),'sample')
  const i=locate(current,x,z);if(i<0)return null
  const c=current.cells[i],h=triangleLevelAt(c,vol[i]),[a,b,d]=c.points,den=cross(a,b,d)
  const wb=cross(a,[x,0,z],d)/den,wc=cross(a,b,[x,0,z])/den,ground=a[1]+wb*(b[1]-a[1])+wc*(d[1]-a[1])
  return {i,ground,surface:Math.max(ground,h),depth:vol[i]>0?Math.max(0,h-ground):0}
 }
 // Diagnostic presentation data from the SAME conserved control volumes.
 // Wet polygons are horizontal per cell; changing levels may be visibly
 // stepped in transit. This does not smooth or invent fluid coverage.
 function surfaceInto(position,depth){
  req(position instanceof Float32Array&&depth instanceof Float32Array&&position.length>=current.cells.length*18&&depth.length>=current.cells.length*6,'surface buffer')
  let count=0,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  const push=(p,h)=>{const q=[p[0],h,p[2]];position.set(q,count*3);depth[count]=Math.max(0,h-p[1]);for(let k=0;k<3;k++){min[k]=Math.min(min[k],q[k]);max[k]=Math.max(max[k],q[k])}count++}
  for(let i=0;i<vol.length;i++){
   if(vol[i]<=FLOW_EPS)continue
   const c=current.cells[i],h=triangleLevelAt(c,vol[i]),poly=clip(c.points,p=>h-p[1])
   for(let j=1;j+1<poly.length;j++)if(area([poly[0],poly[j],poly[j+1]])>EPS){push(poly[0],h);push(poly[j+1],h);push(poly[j],h)}
  }
  return {count,bounds:count?[...min,...max]:null,generation,tick}
 }
 return Object.freeze({pour,step,stageCargo,...(boundaryEnabled?{stageBoundary}:{}),...(soilEnabled?{soilAt:id=>soil.get(id)?.[1]??0}:{}),stageRebase,rebase,resume,sample,surfaceInto,
  checkpoint(){return {version:hydrostatic?5:boundaryEnabled?4:soilEnabled?3:cargoCapacityM3?2:1,...(hydrostatic?{flowMode}:{}),...(boundaryEnabled?{exportedM3:exported,boundaryReceipts:[...transfers].map(([id,row])=>[id,...row])}:{}),...(soilEnabled?{soilTick,surfaceEvaporatedM3:surfaceEvaporated,soil:[...soil].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([id,row])=>[id,...row])}:{}),...(cargoCapacityM3?{cargoCapacityM3,cargoM3:cargo,transfers:[...transfers].map(([id,row])=>[id,...row])}:{}),revision:current.revision,bedKey:current.key,stepTicks,conductance,maxDepth,tick,poured,volumes:[...vol],receipts:[...seen].sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0)}},
  get accounting(){const freeM3=sum(vol),totals=soilTotals(soil);return {freeM3,...totals,surfaceEvaporatedM3:surfaceEvaporated,localAccountedM3:freeM3+soilAccounted(soil)+surfaceEvaporated,importedM3:poured,exportedM3:exported}},get hasSurfaceWater(){return sum(vol)>EPS},get cargoM3(){return cargo},get transferCount(){return transfers.size},get sourceM3(){return boundaryEnabled?0:poured},get importedM3(){return boundaryEnabled?poured:0},get exportedM3(){return exported},get generation(){return generation},get tick(){return tick},get stats(){return {tick,generation,revision:current.revision,cells:vol.length,wet:vol.filter(v=>v>EPS).length,volumeM3:sum(vol),...(boundaryEnabled?{localAccountedM3:sum(vol)+soilAccounted(soil)+surfaceEvaporated,importedM3:poured,exportedM3:exported,operations:transfers.size}:{}),...(cargoCapacityM3?{cargoM3:cargo,cargoCapacityM3,totalM3:sum(vol)+cargo+soilAccounted(soil)+surfaceEvaporated,sourceM3:poured,operations:transfers.size}:{}),...(soilEnabled?{...soilTotals(soil),surfaceEvaporatedM3:surfaceEvaporated}:{}),maxDepth:Math.max(...Array.from(vol,(v,i)=>triangleLevelAt(current.cells[i],v)-current.cells[i].y[0]))}},
 })
}
