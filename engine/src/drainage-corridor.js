import {noise} from './physics.js'
import {smooth,unit,distanceToStroke,validateTerritory} from './territorial-intent.js'

// Surface runoff in descending order. A depression retains water locally.
// A flat cell with no lower neighbour keeps its local input.
export function runoff(height,n){
 const amount=new Float32Array(n*n).fill(1)
 const order=Array.from(amount.keys()).sort((a,b)=>height[b]-height[a])
 for(const i of order){
  let min=height[i],sink=-1
  for(const offset of [-n,-1,1,n]){
   const j=i+offset
   if(j<0||j>=height.length||Math.abs(j%n-i%n)>1)continue
   if(height[j]<min){min=height[j];sink=j}
  }
  if(sink>=0)amount[sink]+=amount[i]
 }
 return amount
}

// The hand sets the corridor and two anchors. Minimize length, deviation
// and uphill work in the existing heightfield. A second search connects
// the outlet to a boundary or to a lower, already established channel.
function route(s,map,field,blocked,taken,policy){
 const {width:w,extent}=map,n=Math.min(160,Math.ceil(2*extent/Math.min(1.5,w)))
 const cell=2*extent/n,at=i=>(i+.5)*cell-extent
 const idx=v=>Math.max(0,Math.min(n-1,Math.floor((v+extent)/cell)))
 const key=([x,z])=>idx(x)+idx(z)*n
 const start=key(s.points[0]),end=key(s.points.at(-1))
 const h=new Float32Array(n*n),cost=new Float32Array(n*n),dist=new Float32Array(n*n)
 const used=new Set()
 for(let i=0;i<n*n;i++){
  const x=at(i%n),z=at(Math.floor(i/n))
  h[i]=field.height(x,z)
  cost[i]=blocked(x,z,s.radius+cell*.6)?Infinity:1
  dist[i]=distanceToStroke(x,z,s)
 }
 function walk(a,extension){
  const g=new Float64Array(n*n).fill(Infinity),prev=new Int32Array(n*n).fill(-1)
  const queue=[]
  function push(i,v){
   let p=queue.length
   while(p>0){const up=(p-1)>>1;if(queue[up][0]<=v)break;queue[p]=queue[up];p=up}
   queue[p]=[v,i]
  }
  function pop(){
   const item=queue[0],last=queue.pop()
   if(queue.length){
    let p=0
    for(let c=1;c<queue.length;c=2*p+1){
     if(c+1<queue.length&&queue[c+1][0]<queue[c][0])c++
     if(queue[c][0]>=last[0])break
     queue[p]=queue[c];p=c
    }
    queue[p]=last
   }
   return item
  }
  if(cost[a]===Infinity)throw Error('A nascente ou a saída invade uma proteção. Afaste a ponta do traço.')
  g[a]=0;push(a,0)
  while(queue.length){
   const [v,i]=pop()
   if(v!==g[i])continue
   const x=i%n,z=Math.floor(i/n),mouth=taken.get(i)
   if(extension?(x===0||z===0||x===n-1||z===n-1||mouth!==undefined):i===end){
    const path=[]
    for(let j=i;j!==-1;j=prev[j])path.push(j)
    return path.reverse()
   }
   for(const offset of [-n,-1,1,n,-n-1,-n+1,n-1,n+1]){
    const j=i+offset
    if(j<0||j>=g.length||Math.abs(j%n-x)>1||cost[j]===Infinity||used.has(j))continue
    if(!extension&&(dist[j]>(policy?Math.min(s.radius+cell*.81,s.radius+policy.apronM-field.step*1.5):s.radius+cell*.81)||taken.has(j)&&j!==end))continue
    const length=cell*(Math.abs(offset)===1||Math.abs(offset)===n?1:Math.SQRT2)
    let score=v+length*(1+(extension?0:2.6*(dist[j]/s.radius)**2))+Math.max(0,h[j]-h[i])*18+Math.abs(h[j]-h[i])*.38
    if(policy){const px=at(j%n),pz=at(Math.floor(j/n)),ux=(j%n-x)*cell/length,uz=(Math.floor(j/n)-z)*cell/length,lateralHead=Math.max(0,h[j]-Math.min(field.height(px-uz*s.radius,pz+ux*s.radius),field.height(px+uz*s.radius,pz-ux*s.radius)));score+=lateralHead*18}
    if(score<g[j]){g[j]=score;prev[j]=i;push(j,score)}
   }
  }
  throw Error('O curso foi interrompido por uma reserva ou outra margem. Redesenhe o corredor com uma saída livre.')
 }
 const ids=walk(start,false)
 for(const i of ids.slice(0,-1))used.add(i)
 ids.push(...walk(end,true).slice(1))
 let stage=Infinity
 if(ids.slice(0,-1).some(i=>taken.has(i)))throw Error('O traço deve terminar na confluência, sem atravessar outro curso.')
 const path=ids.map((id,i)=>{
  const x=at(id%n),z=at(Math.floor(id/n))
  const last=ids[i-1],delta=i?Math.hypot((id%n-last%n)*cell,(Math.floor(id/n)-Math.floor(last/n))*cell):0
  stage=Math.min(h[id]-.085,stage-delta*.0035)
  if(h[id]-stage>Math.max(1.65,s.radius*.93))throw Error('O rio teria de atravessar uma elevação excessiva. Inverta o traço ou procure uma cota mais baixa.')
  const tributary=taken.get(id)
  if(tributary!==undefined){
   if(tributary>stage+.03||stage-tributary>.35)throw Error('As cotas dos dois cursos não permitem esta confluência.')
   stage=Math.min(tributary,stage)
  }
  taken.set(id,stage)
  return {x,z,stage}
 })
 if(path.length<2)throw Error('A extensão do curso está abaixo da resolução deste terreno.')
 const result={path,radius:s.radius,depth:.22+.45*s.strength,exit:ids.at(-1),cell}
 if(policy){result.stroke=s;result.authoredEnd=ids.indexOf(end)}
 return result
}

// Optional authored hydraulic section. This is a bounded geometric channel
// planner, not a conserved-volume solver. The legacy river stays unchanged.
const sectionLow=-.068,sectionHigh=.068,sectionSlope=.25,sectionMinDepth=.15
function sectionFailure(code,message,details={}){
 const error=new RangeError('Rio de seção: '+message);error.code=code;error.details=details;throw error
}
function sectionEnvelope(course,x,z){
 return Math.min(distanceToStroke(x,z,course.stroke),distanceToStroke(x,z,course.extension))
}
function sectionBorderAllowed(course,x,z,edge,policy){
 const sides=[];if(Math.abs(x-edge)<1e-8)sides.push('E');if(Math.abs(x+edge)<1e-8)sides.push('W');if(Math.abs(z-edge)<1e-8)sides.push('S');if(Math.abs(z+edge)<1e-8)sides.push('N')
 if(!sides.length)return true
 const dist=(p,side)=>side==='E'?edge-p.x:side==='W'?edge+p.x:side==='S'?edge-p.z:edge+p.z
 const [sx,sz]=course.stroke.points[0],start={x:sx,z:sz},end=course.path.at(-1),nearest=Math.min(...['E','W','S','N'].map(side=>dist(end,side)))
 return sides.every(side=>dist(start,side)<=course.radius&&Math.hypot(x-sx,z-sz)<=course.radius+policy.apronM||course.parent<0&&dist(end,side)<=nearest+1e-8&&Math.hypot(x-end.x,z-end.z)<=course.radius)
}
function sectionClip(poly,a,b,c){
 const out=[]
 for(let i=0;i<poly.length;i++){
  const x=poly[i],y=poly[(i+1)%poly.length],f=a*x[0]+b*x[1]-c,g=a*y[0]+b*y[1]-c
  if(f<=0)out.push(x)
  if((f<=0)!==(g<=0)){const t=f/(f-g);out.push([x[0]+t*(y[0]-x[0]),x[1]+t*(y[1]-x[1])])}
 }
 return out
}
// Adjacent station pairs have linear upper/lower head constraints. The
// natural guard is not sculpted; it must hold the highest stage itself.
function sectionProfiles(courses,original,banks,n,edge,step,blocked,policy){
 const resolved=[]
 for(const course of courses){
  const {path,radius,cell}=course,cut=Math.max(1.65,radius*.93),cap=.83-sectionHigh,shoulder=Math.max(2.2,radius*.91,2*step),rows=path.slice(1).map(()=>[])
  const nearest=new Float64Array(original.length).fill(Infinity),segment=new Int32Array(original.length),fraction=new Float64Array(original.length)
  const reach=radius*1.04+shoulder
  const scanLo=v=>Math.max(0,Math.floor((v+edge-reach)/step)),scanHi=v=>Math.min(n-1,Math.ceil((v+edge+reach)/step))
  for(let k=1;k<path.length;k++){
   const a=path[k-1],b=path[k],dx=b.x-a.x,dz=b.z-a.z,ll=dx*dx+dz*dz
   if(!(ll>0))sectionFailure('RIVER_PROFILE','seção degenerada.',{x:a.x,z:a.z})
   for(let j=scanLo(Math.min(a.z,b.z));j<=scanHi(Math.max(a.z,b.z));j++)for(let i=scanLo(Math.min(a.x,b.x));i<=scanHi(Math.max(a.x,b.x));i++){
    const x=i*step-edge,z=j*step-edge,t=unit(((x-a.x)*dx+(z-a.z)*dz)/ll),dist=Math.hypot(x-a.x-t*dx,z-a.z-t*dz),q=j*n+i
    if(dist<nearest[q]){nearest[q]=dist;segment[q]=k;fraction[q]=t}
   }
  }
  for(let q=0;q<original.length;q++){
   if(!Number.isFinite(nearest[q]))continue
   const x=q%n*step-edge,z=Math.floor(q/n)*step-edge,width=radius*(.89+.092*banks(x*.21,z*.16)+.053*banks(x*.71,z*.78)),dist=nearest[q]
   if(dist>width+shoulder)continue
   const k=segment[q],t=fraction[q],H=original[q],guard=sectionEnvelope(course,x,z)>radius+policy.apronM-step*1.5||!sectionBorderAllowed(course,x,z,edge,policy)
   const upper=dist>width+shoulder-step*1.5||blocked(x,z,step*1.45)||guard?H-sectionHigh-1e-5:H+cap
   rows[k-1].push([1-t,t,upper])
   if(dist<=width*.35)rows[k-1].push([t-1,-t,-(H-cut+sectionMinDepth)])
  }
  let min=Infinity,max=-Infinity;for(const h of original){min=Math.min(min,h);max=Math.max(max,h)}min-=cut;max+=cap
  let lo=min,hi=max;const polygons=[]
  for(let k=1;k<path.length;k++){
   const d=Math.hypot(path[k].x-path[k-1].x,path[k].z-path[k-1].z);let p=[[lo,min],[hi,min],[hi,max],[lo,max]]
   for(const C of [[-1,1,-.0035*d],[1,-1,sectionSlope*d],...rows[k-1]]){p=sectionClip(p,...C);if(!p.length)break}
   if(!p.length)sectionFailure('RIVER_PROFILE','relevo ou margem não permitem esta seção; redesenhe o corredor.',{x:path[k].x,z:path[k].z,station:k})
   polygons.push(p);lo=Math.min(...p.map(q=>q[1]));hi=Math.max(...p.map(q=>q[1]))
  }
  const stages=path.map(q=>q.stage),end=path.at(-1),parent=resolved.flat().find(q=>Math.hypot(q.x-end.x,q.z-end.z)<1e-8)
  if(!parent&&Math.max(Math.abs(end.x),Math.abs(end.z))<edge-cell)sectionFailure('RIVER_OUTLET','saída não encontrada.',{x:end.x,z:end.z})
  if(parent&&(parent.stage<lo-1e-8||parent.stage>hi+1e-8))sectionFailure('RIVER_CONFLUENCE','cotas da confluência incompatíveis.',{x:end.x,z:end.z,low:lo,high:hi,stage:parent.stage})
  stages[stages.length-1]=parent?parent.stage:hi
  for(let k=path.length-1;k>=1;k--){
   const p=polygons[k-1],y=stages[k],xs=[]
   for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];if(Math.abs(a[1]-y)<1e-8)xs.push(a[0]);if((a[1]<y&&b[1]>y)||(a[1]>y&&b[1]<y))xs.push(a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]))}
   if(!xs.length)sectionFailure('RIVER_PROFILE','não foi possível recompor a seção.',{x:path[k].x,z:path[k].z,station:k})
   stages[k-1]=Math.max(...xs)
  }
  for(let i=0;i<path.length;i++)path[i].stage=stages[i]
  resolved.push(path)
 }
}
function sectionGraph(r,policy){
 const {n,edge,step}=r,xy=q=>[q%n*step-edge,Math.floor(q/n)*step-edge],tri=[],keyMap=new Map(),incident=new Map(),edges=new Map(),adj=new Map(),boundary=new Set(),outside=[]
 for(let i=0;i<r.triangles.length;i+=3){
  const ids=r.triangles.slice(i,i+3),t=tri.length;tri.push(ids);keyMap.set(ids.slice().sort((a,b)=>a-b).join(','),t)
  for(const q of ids){if(!incident.has(q))incident.set(q,{tri:[],pairs:[],boundary:[]});incident.get(q).tri.push(t);if(!adj.has(q))adj.set(q,new Set())}
  for(let j=0;j<3;j++){const q=ids[j],p=ids[(j+1)%3],v=[q,p].sort((a,b)=>a-b),k=v.join(',');adj.get(q).add(p);adj.get(p).add(q);if(edges.has(k))edges.get(k).ts.push(t);else edges.set(k,{v,ts:[t]})}
 }
 const sideOf=p=>p.every(q=>Math.abs(q[0]-edge)<1e-8)?'E':p.every(q=>Math.abs(q[0]+edge)<1e-8)?'W':p.every(q=>Math.abs(q[1]-edge)<1e-8)?'S':p.every(q=>Math.abs(q[1]+edge)<1e-8)?'N':null
 for(const {v,ts} of edges.values()){
  if(ts.length===2){for(const q of v)incident.get(q).pairs.push(ts)}
  else if(ts.length===1){const side=sideOf(v.map(xy));if(side)outside.push({v,t:ts[0],side});else for(const q of v){incident.get(q).boundary.push(ts[0]);boundary.add(q)}}
  else sectionFailure('RIVER_TOPOLOGY','malha não-manifold.')
 }
 const group=[],sourceAt=new Map(),ports=[]
 const sides=p=>[['E',edge-p.x],['W',edge+p.x],['S',edge-p.z],['N',edge+p.z]]
 function endpointPorts(p,rad,type,root,allowedSides){for(const [side,dist] of sides(p)){if(!allowedSides.includes(side)||dist>rad)continue;const half=Math.sqrt(Math.max(0,rad*rad-dist*dist)),center=side==='E'||side==='W'?p.z:p.x;ports.push({side,type,root,min:center-half,max:center+half})}}
 for(let i=0;i<r.courses.length;i++){
  const c=r.courses[i],end=c.path.at(-1);let parent=-1
  for(let k=0;k<i;k++)if(r.courses[k].path.some(p=>Math.hypot(p.x-end.x,p.z-end.z)<1e-8)){parent=k;break}
  group[i]=parent<0?i:group[parent]
  const p=c.path[0],u=(p.x+edge)/step,v=(p.z+edge)/step,a=Math.min(n-2,Math.floor(u)),b=Math.min(n-2,Math.floor(v)),q=b*n+a,ids=u-a+v-b<=1?[q,q+1,q+n]:[q+n+1,q+n,q+1],t=keyMap.get(ids.sort((a,b)=>a-b).join(','))
  if(t===undefined)sectionFailure('RIVER_SOURCE','nascente não conectada à malha.',{x:p.x,z:p.z})
  sourceAt.set(t,(sourceAt.get(t)??0)|(1<<i))
  if(parent<0){const d=sides(end),m=Math.min(...d.map(x=>x[1]));endpointPorts(end,c.radius,'outlet',i,d.filter(x=>x[1]<m+1e-8).map(x=>x[0]))}
  const [x,z]=c.stroke.points[0],start={x,z};endpointPorts(start,c.radius+policy.apronM,'source',group[i],sides(start).filter(x=>x[1]<=c.radius).map(x=>x[0]))
 }
 return {xy,tri,incident,adj,boundary,outside,group,sourceAt,ports,vertices:[...incident.keys()]}
}
function sectionPorts(g,r,bed,L){
 const outMask=new Map();let unauthorized=0,firstUnauthorized=null
 for(const e of g.outside){
  const p=e.v.map(g.xy),axis=e.side==='E'||e.side==='W'?1:0;let a=p[0][axis],b=p[1][axis],d0=r.surface[e.v[0]]+L-bed[e.v[0]],d1=r.surface[e.v[1]]+L-bed[e.v[1]]
  if(d0<=0&&d1<=0)continue
  if(d0<=0||d1<=0){const cut=a+(b-a)*d0/(d0-d1);if(d0<=0)a=cut;else b=cut}
  const w=[Math.min(a,b),Math.max(a,b)],l=w[1]-w[0];if(l<=1e-9)continue
  const intervals=[]
  for(const p of g.ports)if(p.side===e.side){const a=Math.max(w[0],p.min),b=Math.min(w[1],p.max);if(b>a){intervals.push([a,b]);if(p.type==='outlet')outMask.set(e.t,(outMask.get(e.t)??0)|(1<<p.root))}}
  intervals.sort((a,b)=>a[0]-b[0]);let cur=null,allowed=0
  for(const q of intervals){if(!cur)cur=q.slice();else if(q[0]<=cur[1])cur[1]=Math.max(cur[1],q[1]);else{allowed+=cur[1]-cur[0];cur=q.slice()}}
  if(cur)allowed+=cur[1]-cur[0];const excess=Math.max(0,l-allowed);unauthorized+=excess;if(excess>1e-7&&firstUnauthorized===null)firstUnauthorized=g.xy(e.v[0])
 }
 return {outMask,unauthorized,firstUnauthorized}
}
// Exact event certificate: topology can change only at a native signed-depth
// vertex threshold. Each positive edge joins the two incident wet triangles.
function sectionCertificate(g,r,bed){
 const low=sectionPorts(g,r,bed,sectionLow),high=sectionPorts(g,r,bed,sectionHigh),p=new Int32Array(g.tri.length).fill(-1),sz=new Int32Array(g.tri.length),mask=new Int32Array(g.tri.length),out=new Int32Array(g.tri.length),roots=new Set()
 let internal=0,events=0,bad=0,first=null,firstPoint=null
 const find=i=>{while(p[i]!==i){p[i]=p[p[i]];i=p[i]}return i},activate=i=>{if(p[i]>=0)return;p[i]=i;sz[i]=1;mask[i]=g.sourceAt.get(i)??0;out[i]=low.outMask.get(i)??0;roots.add(i)}
 function join(a,b){a=find(a);b=find(b);if(a===b)return;if(sz[a]<sz[b])[a,b]=[b,a];p[b]=a;sz[a]+=sz[b];mask[a]|=mask[b];out[a]|=out[b];roots.delete(b)}
 function activateV(q){const e=g.incident.get(q);for(const t of e.tri)activate(t);for(const [a,b] of e.pairs)join(a,b);internal+=e.boundary.length}
 const expected=new Set(g.group).size,all=(1<<g.group.length)-1
 function check(level){
  events++;let seen=0,groups=new Set(),invalid=!!internal||roots.size!==expected,point=null
  for(const k of roots){seen|=mask[k];const labels=new Set();for(let i=0;i<g.group.length;i++)if(mask[k]&(1<<i))labels.add(g.group[i]);let expectedMask=0;for(const a of labels){expectedMask|=1<<a;if(groups.has(a))invalid=true;groups.add(a)}if(labels.size!==1||out[k]!==expectedMask){invalid=true;point??=g.xy(g.tri[k][0])}}
  if(seen!==all)invalid=true
  if(invalid){bad++;if(first===null){first=level;const t=roots.values().next().value;firstPoint=point??(t===undefined?null:g.xy(g.tri[t][0]))}}
 }
 const L=g.vertices.map(q=>({q,t:bed[q]-r.surface[q]})).filter(e=>e.t<sectionHigh).sort((a,b)=>a.t-b.t)
 let i=0;while(i<L.length&&L[i].t<sectionLow)activateV(L[i++].q);check(sectionLow)
 while(i<L.length){const t=L[i].t;while(i<L.length&&L[i].t===t)activateV(L[i++].q);check(t)}check(sectionHigh)
 return {events,bad,first,firstPoint,unauthorized:high.unauthorized,firstUnauthorized:high.firstUnauthorized,internal}
}

function sectionJoint(g,r,original,bed,admitted,limits){
 // Multiple already-connected courses are admitted by the certificate.
 // Repairing an ambiguous confluence is not allowed.
 if(r.courses.length!==1)return false
 const wet=new Set(g.vertices.filter(q=>r.surface[q]+sectionLow>bed[q])),components=[]
 while(wet.size){const q=wet.values().next().value,arr=[q];wet.delete(q);for(let i=0;i<arr.length;i++)for(const p of g.adj.get(arr[i]))if(wet.delete(p))arr.push(p);components.push(arr)}
 if(components.length!==1)return false
 const t=q=>bed[q]-r.surface[q],fixed=q=>!admitted[q]||g.boundary.has(q)||Math.max(...g.xy(q).map(Math.abs))===r.edge
 const lower=q=>fixed(q)?t(q):Math.min(t(q),original[q]-limits[q]-r.surface[q]),label=new Map(),parent=new Map(),order=[],heap=[],cost=new Map(),done=new Set()
 const cmp=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
 function push(x){let j=heap.length;while(j){const k=(j-1)>>1;if(cmp(heap[k],x)<=0)break;heap[j]=heap[k];j=k}heap[j]=x}
 function pop(){const x=heap[0],z=heap.pop();if(heap.length){let j=0;while(j*2+1<heap.length){let k=j*2+1;if(k+1<heap.length&&cmp(heap[k+1],heap[k])<0)k++;if(cmp(heap[k],z)>=0)break;heap[j]=heap[k];j=k}heap[j]=z}return x}
 for(const q of components[0]){label.set(q,sectionLow);cost.set(q,0);push([sectionLow,0,q])}
 while(heap.length){
  const [d,c,q]=pop();if(done.has(q)||d!==label.get(q)||c!==cost.get(q))continue
  done.add(q);order.push(q)
  for(const p of g.adj.get(q)){
   if(done.has(p))continue
   const v=Math.max(d,lower(p)),cc=c+Math.max(t(p)-v,0)+r.step*.001
   if(v>(label.get(p)??Infinity)||v===label.get(p)&&cc>=(cost.get(p)??Infinity))continue
   label.set(p,v);cost.set(p,cc);parent.set(p,q);push([v,cc,p])
  }
 }
 const targets=g.vertices.filter(q=>t(q)<sectionHigh)
 const missing=targets.find(q=>(label.get(q)??Infinity)>Math.max(sectionLow,t(q))+1e-7)
 if(missing!==undefined)return false
 const deadline=new Map(targets.map(q=>[q,Math.max(sectionLow,t(q))]))
 for(let i=order.length-1;i>=0;i--){const q=order[i];if(!deadline.has(q)||!parent.has(q))continue;const p=parent.get(q);deadline.set(p,Math.min(deadline.get(p)??Infinity,deadline.get(q)))}
 for(const [q,d] of deadline)if(t(q)>d+1e-8){if(fixed(q))return false;bed[q]=Math.max(original[q]-limits[q],r.surface[q]+d-1e-6)}
 return true
}
function sectionDepth(r,bed,x,z,L){
 const {n,edge,step}=r,u=(x+edge)/step,v=(z+edge)/step,i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v))
 if(i<0||j<0||u>n-1||v>n-1)return 0
 const k=j*n+i,f=u-i,g=v-j,ids=f+g<=1?[k,k+1,k+n]:[k+n+1,k+n,k+1],w=f+g<=1?[1-f-g,f,g]:[f+g-1,1-f,1-g]
 if(!ids.every(q=>Number.isFinite(r.surface[q])))return 0
 return Math.max(0,L+ids.reduce((a,q,i)=>a+w[i]*(r.surface[q]-bed[q]),0))
}
function sectionCentre(r,bed){
 let min=Infinity
 const {edge,step}=r
 for(const {path} of r.courses)for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],u=(a.x+edge)/step,v=(a.z+edge)/step,du=(b.x-a.x)/step,dv=(b.z-a.z)/step,times=[0,1]
  // A segment's depth is affine inside one native terrain triangle.
  for(const [p,d] of [[u,du],[v,dv],[u+v,du+dv]])if(Math.abs(d)>1e-12){
   const lo=Math.ceil(Math.min(p,p+d)),hi=Math.floor(Math.max(p,p+d))
   for(let k=lo;k<=hi;k++){const t=(k-p)/d;if(t>0&&t<1)times.push(t)}
  }
  times.sort((a,b)=>a-b)
  const probes=[...times];for(let k=1;k<times.length;k++)probes.push((times[k-1]+times[k])*.5)
  for(const t of probes){const x=a.x+t*(b.x-a.x),z=a.z+t*(b.z-a.z),d=sectionDepth(r,bed,x,z,sectionLow);min=Math.min(min,d);if(d<sectionMinDepth-1e-6)sectionFailure('RIVER_DRY_CENTRE','o centro do rio fica seco no nível baixo.',{x,z,depth:d,required:sectionMinDepth})}
 }
 return min
}
function sectionGeometry(g,r,orig,bed,admitted,limits,priority,policy,vx,vz){
 let area=0,capacity=0,excavation=0,maxDepth=0,maxSlope=0
 const gradients=new Map(),{n,step,edge}=r
 for(let q=0;q<bed.length;q++){
  const cut=orig[q]-bed[q],d=r.surface[q]+sectionHigh-bed[q]
  if(cut< -1e-6||cut>limits[q]+1e-6||cut>1e-6&&!admitted[q])sectionFailure('RIVER_BANK','escavação fora da autorização.',{x:g.xy(q)[0],z:g.xy(q)[1],cut})
  if(d>.830001)sectionFailure('RIVER_DEPTH','profundidade excede o limite deste perfil.',{x:g.xy(q)[0],z:g.xy(q)[1],depth:d})
  if(d>0){
   maxDepth=Math.max(maxDepth,d)
   if(!admitted[q])sectionFailure('RIVER_BANK','a água ultrapassa a margem natural.',{x:g.xy(q)[0],z:g.xy(q)[1],depth:d})
   for(const p of g.adj.get(q)??[])if(!Number.isFinite(priority[p]))sectionFailure('RIVER_BANK','a água alcança uma borda sem cota real.',{x:g.xy(p)[0],z:g.xy(p)[1]})
  }
  if(cut>1e-6&&Math.max(...g.xy(q).map(Math.abs))===edge){
   const [x,z]=g.xy(q),port=g.ports.some(p=>p.side==='E'&&Math.abs(x-edge)<1e-8&&z>=p.min&&z<=p.max||p.side==='W'&&Math.abs(x+edge)<1e-8&&z>=p.min&&z<=p.max||p.side==='S'&&Math.abs(z-edge)<1e-8&&x>=p.min&&x<=p.max||p.side==='N'&&Math.abs(z+edge)<1e-8&&x>=p.min&&x<=p.max)
   if(!port)sectionFailure('RIVER_OUTLET','escavação chega ao limite fora da saída autorizada.',{x,z,cut})
  }
 }
 for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
  const q=j*n+i
  for(const ids of [[q,q+1,q+n],[q+n+1,q+n,q+1]])excavation+=step*step*.5*ids.reduce((a,b)=>a+orig[b]-bed[b],0)/3
 }
 for(const ids of g.tri){
  const p=ids.map(q=>({x:g.xy(q)[0],z:g.xy(q)[1],d:r.surface[q]+sectionHigh-bed[q],h:r.surface[q]}))
  if(!p.some(a=>a.d>0))continue
  const [a,b,c]=p,dx=b.x-a.x,dz=b.z-a.z,ex=c.x-a.x,ez=c.z-a.z,D=dx*ez-dz*ex,sx=((b.h-a.h)*ez-dz*(c.h-a.h))/D,sz=(dx*(c.h-a.h)-(b.h-a.h)*ex)/D,slope=Math.hypot(sx,sz)
  maxSlope=Math.max(maxSlope,slope)
  if(slope>sectionSlope+1e-5)sectionFailure('RIVER_SLOPE','mudança de cota excessiva entre seções; redesenhe o traço.',{x:a.x,z:a.z,slope,limit:sectionSlope})
  for(const q of ids){if(!gradients.has(q))gradients.set(q,[]);gradients.get(q).push([sx,sz])}
  const out=[]
  for(let i=0;i<3;i++){const a=p[i],b=p[(i+1)%3];if(a.d>0)out.push(a);if((a.d>0)!==(b.d>0)){const t=a.d/(a.d-b.d);out.push({x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z),d:0})}}
  for(let j=1;j+1<out.length;j++){const [a,b,c]=[out[0],out[j],out[j+1]],ar=Math.abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*.5;area+=ar;capacity+=ar*(a.d+b.d+c.d)/3}
 }
 for(const [name,actual,limit] of [['escavação (m³)',excavation,policy.maxExcavationM3],['área molhada (m²)',area,policy.maxWetAreaM2],['capacidade geométrica (m³)',capacity,policy.maxWaterCapacityM3]])
  if(actual>limit+1e-7)sectionFailure('RIVER_BUDGET','limite de '+name+' excedido: '+actual.toFixed(3)+' > '+limit+'. Redesenhe ou amplie o orçamento explicitamente.',{quantity:name,actual,limit})
 // The direction is the nearest feasible vector in the cone of all
 // potentially wet incident native triangles. Never increase its speed.
 for(const [q,gs] of gradients){
  const x=vx[q],z=vz[q],feasible=(a,b)=>gs.every(([gx,gz])=>gx*a+gz*b<=1e-9)
  if(feasible(x,z))continue
  let best=[0,0],cost=x*x+z*z
  for(const [gx,gz] of gs){const norm=gx*gx+gz*gz;if(!norm)continue;const d=(gx*x+gz*z)/norm,a=x-d*gx,b=z-d*gz,c=(a-x)**2+(b-z)**2;if(c<cost&&feasible(a,b)){best=[a,b];cost=c}}
  vx[q]=best[0];vz[q]=best[1]
  if(!gs.every(([a,b])=>a*vx[q]+b*vz[q]<=1e-7)){vx[q]=0;vz[q]=0}
 }
 return {excavationM3:excavation,wetAreaM2:area,waterCapacityM3:capacity,maxDepth,maxSlope}
}

function sectionAccess(r,orig,bed,admitted,access){
 const half=access.halfWidthM,grade=.6,{n,step,edge}=r,inside=q=>distanceToStroke(q%n*step-edge,Math.floor(q/n)*step-edge,access)<=half;
 const h=[];function push(q,y){let i=h.length;while(i){const p=(i-1)>>1;if(h[p][0]>=y)break;h[i]=h[p];i=p}h[i]=[y,q]}
 function pop(){const a=h[0],b=h.pop();if(h.length){let i=0;while(i*2+1<h.length){let j=i*2+1;if(j+1<h.length&&h[j+1][0]>h[j][0])j++;if(h[j][0]<=b[0])break;h[i]=h[j];i=j}h[i]=b}return a}
 for(let q=0;q<bed.length;q++)if(inside(q))push(q,bed[q])
 let restoredUpdates=0;const restored=new Map();
 while(h.length){const [v,q]=pop();if(v<bed[q]-1e-7)continue;const x=q%n,z=Math.floor(q/n);for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]]){const a=x+dx,b=z+dz;if(a<0||b<0||a>=n||b>=n)continue;const p=b*n+a;if(!inside(p))continue;const y=v-grade*step*Math.hypot(dx,dz);if(y<=bed[p]+1e-6)continue;if(y>orig[p]+1e-6||!admitted[p])sectionFailure('RIVER_ACCESS','native access grade infeasible',{x:a*step-edge,z:b*step-edge,y,original:orig[p],grade});if(!restored.has(p))restored.set(p,bed[p]);bed[p]=Math.min(orig[p],y);push(p,bed[p]);restoredUpdates++}}
 let maxRestoreM=0;for(const [q,before] of restored)maxRestoreM=Math.max(maxRestoreM,bed[q]-before)
 return {restoredUpdates,restoredVertices:restored.size,maxRestoreM}
}


function sectionAccessCheck(r,bed,access){
 const {n,edge,step}=r,inside=q=>distanceToStroke(q%n*step-edge,Math.floor(q/n)*step-edge,access)<=access.halfWidthM
 const [first,last]=[access.points[0],access.points.at(-1)]
 for(const [x,z] of [first,last]){
  // This v1 access is for the existing 0.36m capsule. Conservatively check
  // all vertices of cells intersecting its square support footprint.
  const radius=.36,i0=Math.max(0,Math.floor((x+edge-radius)/step)),i1=Math.min(n-1,Math.ceil((x+edge+radius)/step)),j0=Math.max(0,Math.floor((z+edge-radius)/step)),j1=Math.min(n-1,Math.ceil((z+edge+radius)/step))
  if(Math.abs(x)+radius>edge||Math.abs(z)+radius>edge)sectionFailure('RIVER_ACCESS','extremidade fora do apoio nativo.',{x,z})
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){const q=j*n+i,d=r.surface[q]+sectionHigh-bed[q];if(d>1e-6)sectionFailure('RIVER_ACCESS','As extremidades da travessia devem estar secas.',{x,z,depth:d})}
 }
 let maxLow=0
 for(let i=1;i<access.points.length;i++){
  const a=access.points[i-1],b=access.points[i],u=(a[0]+edge)/step,v=(a[1]+edge)/step,du=(b[0]-a[0])/step,dv=(b[1]-a[1])/step,times=[0,1]
  for(const [p,d] of [[u,du],[v,dv],[u+v,du+dv]])if(Math.abs(d)>1e-12)
   for(let k=Math.ceil(Math.min(p,p+d));k<=Math.floor(Math.max(p,p+d));k++){const t=(k-p)/d;if(t>0&&t<1)times.push(t)}
  for(const t of times)maxLow=Math.max(maxLow,sectionDepth(r,bed,a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),sectionLow))
 }
 if(maxLow<=.05)sectionFailure('RIVER_ACCESS','A travessia não cruza o curso no nível baixo.',{depth:maxLow})
 let maxGrade=0,count=0
 for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
  const q=j*n+i
  for(const ids of [[q,q+1,q+n],[q+n+1,q+n,q+1]]){
   if(!ids.every(inside))continue
   const [a,b,c]=ids.map(q=>[q%n*step,Math.floor(q/n)*step,bed[q]]),dx=b[0]-a[0],dz=b[1]-a[1],ex=c[0]-a[0],ez=c[1]-a[1],D=dx*ez-dz*ex,gx=((b[2]-a[2])*ez-dz*(c[2]-a[2]))/D,gz=(dx*(c[2]-a[2])-(b[2]-a[2])*ex)/D
   maxGrade=Math.max(maxGrade,Math.hypot(gx,gz));count++
  }
 }
 if(!count||maxGrade>Math.SQRT2*.6+1e-5)sectionFailure('RIVER_ACCESS','A inclinação física da travessia excede o suporte declarado.',{grade:maxGrade})
 return {triangles:count,maxGrade,maxLowDepth:maxLow}
}


// Explicit graded-bank mode restores only the excavation necessary to
// connect the dry natural boundary to the bed. Existing native edge
// grade is an upper bound too: do not flatten unrelated natural relief.
function bankMajorant(r,orig,bed,admitted,access){
 const n=r.n,step=r.step,edge=r.edge,h=[],grade=.6,restored=new Map(),accessInside=q=>access&&distanceToStroke(q%n*step-edge,Math.floor(q/n)*step-edge,access)<=access.halfWidthM
 function push(q,y){let i=h.length;while(i){const p=(i-1)>>1;if(h[p][0]>=y)break;h[i]=h[p];i=p}h[i]=[y,q]}
 function pop(){const a=h[0],b=h.pop();if(h.length){let i=0;while(i*2+1<h.length){let j=i*2+1;if(j+1<h.length&&h[j+1][0]>h[j][0])j++;if(h[j][0]<=b[0])break;h[i]=h[j];i=j}h[i]=b}return a}
 const adj=q=>{const x=q%n,z=Math.floor(q/n),out=[];for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]]){const a=x+dx,b=z+dz;if(a>=0&&b>=0&&a<n&&b<n)out.push([b*n+a,step*Math.hypot(dx,dz)])}return out}
 for(let q=0;q<bed.length;q++)if(admitted[q]||adj(q).some(([p])=>admitted[p]))push(q,bed[q])
 while(h.length){const [v,q]=pop();if(v<bed[q]-1e-7)continue;for(const [p,l] of adj(q)){if(!admitted[p])continue;const limit=accessInside(q)&&accessInside(p)?Math.min(grade,.6):grade,bound=Math.max(limit*l,Math.abs(orig[q]-orig[p])),y=v-bound;if(y<=bed[p]+1e-6)continue;if(y>orig[p]+1e-6)sectionFailure('BANK','Original terrain ceiling exceeded',{q:p,y,orig:orig[p]});if(!restored.has(p))restored.set(p,bed[p]);bed[p]=Math.min(orig[p],y);push(p,bed[p])}}
 let maxRestoreM=0,restoredExcavationM3=0
 for(const [q,before] of restored)maxRestoreM=Math.max(maxRestoreM,bed[q]-before)
 for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){const q=j*n+i;for(const ids of [[q,q+1,q+n],[q+n+1,q+n,q+1]])restoredExcavationM3+=step*step*.5*ids.reduce((a,b)=>a+bed[b]-(restored.get(b)??bed[b]),0)/3}
 return {restoredVertices:restored.size,maxRestoreM,restoredExcavationM3}
}

function sectionFinish(r,orig,bed,admitted,limits,priority,policy,vx,vz,fieldHeights){
 let g=sectionGraph(r,policy),cert=sectionCertificate(g,r,bed)
 if(cert.bad&&sectionJoint(g,r,orig,bed,admitted,limits))cert=sectionCertificate(g,r,bed)
 let accessPlan
 if(policy.access){accessPlan=sectionAccess(r,orig,bed,admitted,policy.access);cert=sectionCertificate(g,r,bed)}
 let bankPlan
 if(policy.banks){bankPlan=bankMajorant(r,orig,bed,admitted,policy.access);cert=sectionCertificate(g,r,bed)}
 if(cert.bad||cert.unauthorized>1e-7)sectionFailure('RIVER_TOPOLOGY','a água não tem caminho contínuo de nascente a saída no corredor autorizado.',{...cert})
 // Trim only after solving; leave native square companions as zero-depth
 // triangles, never expose temporary potentially excavatable topology.
 const triangles=[],cells=new Set()
 for(let i=0;i<r.triangles.length;i+=6){const ids=r.triangles.slice(i,i+6);if(ids.some(q=>r.surface[q]+sectionHigh>bed[q])){triangles.push(...ids);cells.add(ids[0])}}
 for(let j=0;j<r.n-1;j++)for(let i=0;i<r.n-1;i++){
  const q=j*r.n+i
  if(cells.has(q))continue
  for(const ids of [[q,q+1,q+r.n],[q+r.n+1,q+r.n,q+1]])if(ids.every(p=>Number.isFinite(r.surface[p]))&&ids.some(p=>r.surface[p]+sectionHigh>bed[p]))sectionFailure('RIVER_TOPOLOGY','há água fora da malha nativa certificada.',{x:i*r.step-r.edge,z:j*r.step-r.edge})
 }
 r.triangles=triangles;g=sectionGraph(r,policy);cert=sectionCertificate(g,r,bed)
 if(cert.bad||cert.unauthorized>1e-7)sectionFailure('RIVER_TOPOLOGY','certificação da malha final falhou.',{...cert})
 const minDepth=sectionCentre(r,bed),metrics=sectionGeometry(g,r,orig,bed,admitted,limits,priority,policy,vx,vz)
 const access=policy.access?{...accessPlan,...sectionAccessCheck(r,bed,policy.access)}:undefined
 if(policy.banks){
  for(const [quantity,actual,limit] of [['área molhada (m²)',metrics.wetAreaM2,policy.banks.minWetAreaM2],['capacidade geométrica (m³)',metrics.waterCapacityM3,policy.banks.minWaterCapacityM3]])
   if(actual<limit-1e-7)sectionFailure('RIVER_BANK_BUDGET','a margem graduada deixa '+quantity+' abaixo do mínimo autorizado: '+actual.toFixed(3)+' < '+limit+'.',{quantity,actual,limit})
 }
 const vertexMembership=new Uint8Array(r.n*r.n);for(const q of triangles)vertexMembership[q]=1
 fieldHeights.set(bed)
 return {triangles,cells,vertexMembership,certificate:Object.freeze({...cert,...metrics,minDepth,...(access?{access:Object.freeze(access)}:{}),...(bankPlan?{banks:Object.freeze(bankPlan)}:{})})}
}

export function drainTerritory(recipe,map,field,blocked){
 const {step,resolution:r,heights:fieldHeights}=field,edge=r*step/2,n=r+1,policy=recipe.hydraulics
 if(policy!==undefined)validateTerritory(recipe,map.extent)
 const heights=policy?fieldHeights.slice():fieldHeights
 const taken=new Map(),courses=recipe.strokes.filter(s=>s.kind==='river').map(s=>route(s,map,field,blocked,taken,policy))
 if(!courses.length)return null
 const surface=new Float32Array(n*n).fill(-Infinity),vx=new Float32Array(n*n),vz=new Float32Array(n*n)
 const priority=new Float32Array(n*n).fill(-Infinity),admitted=policy?new Uint8Array(n*n):null,limits=policy?new Float32Array(n*n):null
 const original=heights.slice(),wet=new Set(),banks=noise(recipe.seed^0xe9d42)
 // Vary the wetted section inside the permitted corridor. Round only
 // interior joints that still clear the full protected footprint.
 for(const {path,radius} of courses){
  for(let pass=0;pass<3;pass++){
   const before=path.slice()
   for(let j=1;j+1<path.length;j++){
    const a=before[j-1],p=before[j],b=before[j+1]
    const x=(a.x+2*p.x+b.x)/4,z=(a.z+2*p.z+b.z)/4
    if(!blocked(x,z,radius+step))path[j]={x,z,stage:p.stage}
   }
  }
 }
 if(policy){
  for(let i=0;i<courses.length;i++){const c=courses[i],end=c.path.at(-1);c.parent=courses.slice(0,i).findIndex(p=>p.path.some(q=>Math.hypot(q.x-end.x,q.z-end.z)<1e-8));c.extension={points:[c.stroke.points.at(-1),...c.path.slice(c.authoredEnd).map(p=>[p.x,p.z])]}}
  sectionProfiles(courses,original,banks,n,edge,step,blocked,policy)
 }
 for(const course of courses){
  const {path,radius,depth}=course
  if(radius<step*1.35)throw Error('Aumente a largura do rio para a resolução física desta malha.')
  for(let k=1;k<path.length;k++){
   const a=path[k-1],b=path[k],dx=b.x-a.x,dz=b.z-a.z,l=Math.hypot(dx,dz)
   const shoulder=Math.max(2.2,radius*.91,2*step)
   const lo=v=>Math.max(0,Math.floor((v+edge-radius-shoulder)/step))
   const hi=v=>Math.min(r,Math.ceil((v+edge+radius+shoulder)/step))
   for(let j=lo(Math.min(a.z,b.z));j<=hi(Math.max(a.z,b.z));j++)
    for(let i=lo(Math.min(a.x,b.x));i<=hi(Math.max(a.x,b.x));i++){
     const x=i*step-edge,z=j*step-edge,t=unit(((x-a.x)*dx+(z-a.z)*dz)/(l*l))
     const width=radius*(.89+.092*banks(x*.21,z*.16)+.053*banks(x*.71,z*.78))
     const distance=Math.hypot(x-a.x-t*dx,z-a.z-t*dz),d=distance/width
     if(distance>width+shoulder||policy&&sectionEnvelope(course,x,z)>radius+policy.apronM)continue
     const q=j*n+i,level=a.stage+t*(b.stage-a.stage),score=1-d
     if(score<=priority[q])continue
     priority[q]=score
     // Taper the excavation into the native bank. Never raise ground
     // or excavate a vertex supporting a protected triangle.
     const apron=smooth((distance-width)/shoulder)
     const bed=level-depth*(1-smooth(d))+.13*smooth((d-.76)/.24)
     if(policy){
      const fixed=blocked(x,z,step*1.45)||sectionEnvelope(course,x,z)>radius+policy.apronM-step*1.5||!sectionBorderAllowed(course,x,z,edge,policy)
      const cut=Math.max(1.65,radius*.93);limits[q]=cut;admitted[q]=fixed?0:1
      heights[q]=fixed?original[q]:Math.max(original[q]-cut,Math.min(original[q],bed+(original[q]-bed)*apron))
      surface[q]=level
     }else{
      heights[q]=blocked(x,z,step*1.45)?original[q]:Math.min(original[q],bed+(original[q]-bed)*apron)
      surface[q]=blocked(x,z,0)?heights[q]-.14:Math.min(level,heights[q]+(1-d)*depth*1.7)
     }
     vx[q]=dx/l;vz[q]=dz/l
     for(const offset of [0,-1,-n,-n-1])if(q+offset>=0&&q+offset<r*n&&(q+offset)%n<r)wet.add(q+offset)
    }
  }
 }
 // The water mesh and immersion use the ground's very same triangle diagonal.
 let triangles=[]
 for(const i of wet){
  const ids=[i,i+1,i+n,i+n+1]
  if(ids.every(q=>surface[q]<=heights[q]-.08)&&!(policy&&ids.some(q=>admitted[q]&&surface[q]+sectionHigh>original[q]-limits[q])))continue
  for(const q of ids)if(!Number.isFinite(surface[q]))surface[q]=heights[q]-.16
  triangles.push(i,i+n,i+1,i+1,i+n,i+n+1)
 }
 let certificate,cells,vertexMembership
 if(policy){const prepared=sectionFinish({courses,surface,triangles,n,edge,step},original,heights,admitted,limits,priority,policy,vx,vz,fieldHeights);triangles=prepared.triangles;cells=prepared.cells;vertexMembership=prepared.vertexMembership;certificate=prepared.certificate}
 let lift=0
 function sample(x,z){
  const u=(x+edge)/step,v=(z+edge)/step,i=Math.min(r-1,Math.floor(u)),j=Math.min(r-1,Math.floor(v))
  if(i<0||j<0||u>r||v>r)return null
  const k=j*n+i,f=u-i,g=v-j,points=f+g<=1?[k,k+1,k+n]:[k+n+1,k+n,k+1]
  if(cells&&!cells.has(k)){
   // An exact retained native vertex can be the zero-depth companion of
   // a wet triangle while the positive-axis lookup cell was trimmed.
   // Keep its committed flow for the renderer's vertex sampling, but do
   // not admit any new wet sample or a point outside the final mesh.
   const a=Math.round(u),b=Math.round(v),q=b*n+a
   if(Math.abs(u-a)>Number.EPSILON*Math.max(1,Math.abs(u))*4||Math.abs(v-b)>Number.EPSILON*Math.max(1,Math.abs(v))*4||!vertexMembership[q])return null
   const baseDepth=surface[q]-field.height(x,z)
   if(baseDepth+sectionHigh>0)return null
   return {surface:surface[q]+lift,baseDepth,depth:0,dx:vx[q],dz:vz[q]}
  }
  if(!points.every(q=>Number.isFinite(surface[q])))return null
  const value=A=>f+g<=1?A[k]*(1-f-g)+A[k+1]*f+A[k+n]*g:A[k+n+1]*(f+g-1)+A[k+n]*(1-f)+A[k+1]*(1-g)
  const base=value(surface),ground=field.height(x,z),baseDepth=base-ground
  return {surface:base+lift,baseDepth,depth:Math.max(0,(base+lift)-ground),dx:value(vx),dz:value(vz)}
 }
 const submerged=body=>Math.max(0,(sample(body.x,body.z)?.depth??0)-Math.max(0,body.y??0))
 return {courses,surface,triangles,n,edge,step,sample,submerged,...(certificate?{certificate}:{}),get lift(){return lift},setStage(wetness){if(policy&&!Number.isFinite(wetness))sectionFailure('RIVER_STAGE','nível inválido.');lift=(unit(wetness)-.5)*.136},
  pace:body=>1-.48*unit(submerged(body)/.5),
  drift(body,time,dt){const a=sample(body.x,body.z),speed=.87*dt*unit(submerged(body)/.5);return {dx:(a?.dx??0)*speed,dz:(a?.dz??0)*speed}}}
}
