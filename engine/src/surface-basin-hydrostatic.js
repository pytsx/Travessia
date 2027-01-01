// Explicit research approximation: equilibrate finite closed pools with
// physically certified sills. Existing bed, triangle integrals, ledger,
// sample and surfaceInto; no new renderer, momentum or authored river.
const HEAD=1e-8,MASS=1e-12,sum=a=>a.reduce((s,v)=>s+v,0),fail=(reason,details={})=>({ok:false,reason,...details})
export function equilibrateHydrostatic(bed,input,maxDepth,{triangleVolumeAt,triangleLevelAt,maxLevel=Infinity}){
 const n=bed.cells.length,levels=input.map((v,i)=>triangleLevelAt(bed.cells[i],v))
 const stable=lv=>bed.edges.every(e=>Math.max(lv[e.a],lv[e.b])<=e.lo+HEAD||Math.abs(lv[e.a]-lv[e.b])<=HEAD)
 const boundaryWet=lv=>{
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){
   const a=bed.cells[i].points[j],b=bed.cells[i].points[(j+1)%3]
   if([0,1,2,3].some(s=>{const axis=s<2?0:2;return Math.abs(a[axis]-bed.bounds[s])<1e-6&&Math.abs(b[axis]-bed.bounds[s])<1e-6})&&lv[i]>Math.min(a[1],b[1])+HEAD)return true
  }
  return false
 }
 const capOK=(v,i)=>v<=triangleVolumeAt(bed.cells[i],Math.min(bed.cells[i].y[0]+maxDepth,maxLevel))+1e-9
 if(stable(levels)&&input.every(capOK)){
  if(boundaryWet(levels))return fail('open-boundary-needs-outlet')
  return {ok:true,volumes:input.slice(),levels,ops:0,spills:0,merges:0,pools:n,unchanged:true,redistributed:0}
 }
 const parents=Array.from({length:n},(_,i)=>i),pools=bed.cells.map((c,i)=>({ids:[i],mass:input[i],head:levels[i],low:c.y[0],high:c.y[2],area:c.area,moment:c.area*c.mean,crest:-Infinity}))
 const find=i=>parents[i]===i?i:parents[i]=find(parents[i])
 const at=(p,H)=>{let value=0;for(const i of p.ids)value+=triangleVolumeAt(bed.cells[i],H);return value}
 function head(p){
  if(p.mass<=0)return p.low
  if(p.ids.length===1)return triangleLevelAt(bed.cells[p.ids[0]],p.mass)
  const full=(p.mass+p.moment)/p.area
  if(full>=p.high)return full
  let lo=p.low,hi=p.high+p.mass/p.area
  // Native capacity integral plus its positive wetted area derivative.
  // Safeguarded Newton: exact analytic triangle volumes remain authority.
  let H=Math.max(lo,Math.min(hi,p.head??(lo+hi)/2))
  for(let k=0;k<48;k++){
   let v=0,A=0
   for(const i of p.ids){
    const c=bed.cells[i],[a,b,d]=c.y
    v+=triangleVolumeAt(c,H)
    if(H>=d)A+=c.area
    else if(H>a)A+=H<=b&&b>a?c.area*(H-a)**2/((b-a)*(d-a)):c.area*(1-(d-H)**2/((d-a)*(d-b)))
   }
   const err=v-p.mass
   if(Math.abs(err)<1e-13)return H
   if(err<0)lo=H;else hi=H
   const next=A>0?H-err/A:NaN
   H=Number.isFinite(next)&&next>lo&&next<hi?next:(lo+hi)/2
  }
  return H
 }
 const ordered=[...bed.edges].sort((a,b)=>a.lo-b.lo||a.a-b.a||a.b-b.b)
 const adj=pools.map(()=>new Set())
 ordered.forEach((e,i)=>{adj[e.a].add(i);adj[e.b].add(i)})
 const heap=[],queued=new Set()
 function push(k){
  if(queued.has(k))return
  const e=ordered[k],a=find(e.a),b=find(e.b);if(a===b)return
  const ha=pools[a].head,hb=pools[b].head
  if(Math.max(ha,hb)<=e.lo+HEAD||Math.abs(ha-hb)<=HEAD)return
  queued.add(k);let i=heap.length;heap.push(k)
  while(i){const p=(i-1)>>1;if(heap[p]<=k)break;heap[i]=heap[p];i=p}heap[i]=k
 }
 function pop(){
  const k=heap[0],last=heap.pop();queued.delete(k)
  if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1]<heap[j])j++;if(heap[j]>=last)break;heap[i]=heap[j];i=j}heap[i]=last}
  return k
 }
 function refresh(id){for(const k of adj[id]){const e=ordered[k];if(find(e.a)===find(e.b))adj[id].delete(k);else push(k)}}
 ordered.forEach((_,i)=>push(i))
 let ops=0,spills=0,merges=0,stableNow=false,moved=0
 const witness=[]
 while(ops<Math.max(64,ordered.length*12)){
  if(!heap.length){stableNow=true;break}
  const k=pop(),e=ordered[k]
  let ia=find(e.a),ib=find(e.b);if(ia===ib)continue
  let a=pools[ia],b=pools[ib];if(a.head<b.head){[a,b]=[b,a];[ia,ib]=[ib,ia]}
  if(a.head<=e.lo+HEAD||Math.abs(a.head-b.head)<=HEAD)continue
  if(b.head>=e.lo-HEAD){
   // Batch the entire certified wet-at-crest component. In a flat
   // pool this admits all equal-floor neighbors once, not one solve per
   // triangle. Never cross a higher sill or a dry unknown connection.
   const members=new Set([ia,ib]),todo=[ia,ib]
   for(let z=0;z<todo.length;z++)for(const j of adj[todo[z]]){
    const edge=ordered[j]
    if(edge.lo>e.lo+HEAD)continue
    const x=find(edge.a),y=find(edge.b),other=x===todo[z]?y:x
    if(members.has(other)||pools[other].head<e.lo-HEAD)continue
    members.add(other);todo.push(other)
   }
   const r={ids:[],mass:0,low:Infinity,high:-Infinity,area:0,moment:0,crest:e.lo,head:(a.head+b.head)/2}
   const links=new Set();let highest=-Infinity
   for(const id of members){const p=pools[id];r.ids.push(...p.ids);r.mass+=p.mass;r.low=Math.min(r.low,p.low);r.high=Math.max(r.high,p.high);r.area+=p.area;r.moment+=p.moment;r.crest=Math.max(r.crest,p.crest);highest=Math.max(highest,p.head);for(const j of adj[id])links.add(j)}
   r.head=head(r)
   if(r.head<r.crest-HEAD)return fail('split-required-on-merge')
   if(r.head>highest+HEAD)return fail('invented-head')
   for(const id of members)if(id!==ia){parents[id]=ia;adj[id].clear()}
   pools[ia]=r;adj[ia]=links;refresh(ia);merges+=members.size-1
  }else{
   // No transfer may invent a higher hydraulic head than the donor.
   // Stage up to that actual head (not the tiny receiver's crest only),
   // process lower active outlets first, then continue spilling.
   const donorHead=a.head,targetA=at(a,e.lo),room=at(b,donorHead)-b.mass
   const q=Math.min(Math.max(0,a.mass-targetA),Math.max(0,room))
   if(q<=MASS)return fail('precision-no-progress',{q,heads:[a.head,b.head],crest:e.lo})
   a.mass-=q;b.mass+=q;a.head=head(a);b.head=head(b);moved+=q;spills++
   if(Math.max(a.head,b.head)>donorHead+HEAD)return fail('invented-head')
   if(a.head<a.crest-HEAD||b.head<b.crest-HEAD)return fail('split-required-on-spill',{heads:[a.head,b.head],mergedCrests:[a.crest,b.crest],crest:e.lo})
   if(witness.length<32)witness.push({q,crest:e.lo,wall:e.wall,donorHead,heads:[a.head,b.head]})
   refresh(ia);refresh(ib)
  }
  ops++
 }
 if(!stableNow)return fail('operation-budget',{ops,spills,merges})
 const values=Array(n).fill(0),outLevels=Array(n).fill(0),unique=new Set(parents.map((_,i)=>find(i)))
 for(const id of unique){
  const p=pools[id];if(p.mass<=0){for(const i of p.ids)outLevels[i]=bed.cells[i].y[0];continue}
  if(p.head< p.crest-HEAD)return fail('split-required-final')
  let predicted=0,largest=-1
  for(const i of p.ids){const v=triangleVolumeAt(bed.cells[i],p.head);values[i]=v;predicted+=v;if(largest<0||v>values[largest])largest=i}
  const correction=p.mass-predicted
  if(Math.abs(correction)>1e-9||largest<0||values[largest]+correction<0)return fail('mass-inversion',{correction})
  values[largest]+=correction
  for(const i of p.ids)outLevels[i]=triangleLevelAt(bed.cells[i],values[i])
 }
 if(!values.every(capOK))return fail('depth-or-rim-capacity')
 if(boundaryWet(outLevels))return fail('open-boundary-needs-outlet')
 if(!stable(outLevels))return fail('nonstationary-edge')
 const residual=sum(values)-sum(input)
 if(Math.abs(residual)>1e-9)return fail('global-conservation',{residual})
 return {ok:true,volumes:values,levels:outLevels,ops,spills,merges,pools:unique.size,unchanged:false,redistributed:sum(values.map((v,i)=>Math.abs(v-input[i])))/2,moved,residual,witness}
}
