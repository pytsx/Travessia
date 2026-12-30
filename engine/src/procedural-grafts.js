import {Vector3,Triangle,Box3,Ray,Vector2,ShapeUtils} from 'three'
const mod=(x,n)=>(x%n+n)%n
export function graftPrimaryJunctions(out,tubes,{fillet=false}={}){
 // Keep every pre-existing structural graft's cell reservation. A large
 // lower collar cannot consume the cells needed by a later sibling.
 const reservations=new Map()
 if(fillet){const baseline=[out[0].slice(),out[1].slice(),{seams:out[2].seams.slice()}],copy=tubes.map(t=>({...t,points:t.points.map(p=>p.clone())}));graftPrimaryJunctions(baseline,copy)
  for(const g of baseline[2].grafts.rows)for(const cell of g.cells)reservations.set(cell,g.child)
 }
 const [data,indices,profile]=out,removed=new Set(),bridges=[],grafts=[],collarCharts=new Map(),graftBlendBySource=new Map(),graftBlendEntries=[],read=i=>new Vector3().fromArray(data,i*5),parent=tubes[0],ps=parent.sides,point=new Vector3(),ray=new Ray();
 const vertex=(r,c)=>parent.base+r*(ps+1)+mod(c,ps),uv=(r,c)=>new Vector2(c/ps,parent.travel[r]);
 const source=[];
 for(let r=0;r<parent.points.length-1;r++)for(let c=0;c<ps;c++){let a=parent.base+r*(ps+1)+c,b=a+ps+1;for(const ids of [[a,a+1,b],[a+1,b+1,b]]){let pts=ids.map(read),tri=new Triangle(...pts),norm=tri.getNormal(new Vector3());source.push({ids,pts,tri,norm})}}
 parent.holes=new Set();let failed=[],committed=[];
 const mk=f=>{const pts=f.map(read);return {pts,box:new Box3().setFromPoints(pts)}};const dir=new Vector3(),testRay=new Ray(),testHit=new Vector3();
 function intersects(a,b){for(let j=0;j<3;j++){const p=a.pts[j],q=a.pts[(j+1)%3],len=dir.copy(q).sub(p).length();if(len<1e-7)continue;testRay.set(p,dir.multiplyScalar(1/len));const hit=testRay.intersectTriangle(...b.pts,false,testHit);if(hit&&testHit.distanceTo(p)>1e-6&&testHit.distanceTo(q)>1e-6&&testHit.distanceTo(p)<len-1e-6)return true}return false}
 function crosses(a,b){if(!a.box.intersectsBox(b.box))return false;let shared=0;for(const p of a.pts)if(b.pts.some(q=>p.distanceToSquared(q)<1e-14))shared++;if(shared>=2)return false;return intersects(a,b)||intersects(b,a)}
 function map(u,v){let col=Math.floor(u*ps),row=Math.max(0,Math.min(parent.travel.length-2,parent.travel.findIndex(x=>x>=v)-1)),s=u*ps-col,t=(v-parent.travel[row])/(parent.travel[row+1]-parent.travel[row]),a=vertex(row,col),b=vertex(row+1,col),a1=vertex(row,col+1),b1=vertex(row+1,col+1),ids=s+t<=1?[a,a1,b]:[a1,b1,b],w=s+t<=1?[1-s-t,s,t]:[1-t,s+t-1,1-s],p=new Vector3();for(let k=0;k<3;k++)p.addScaledVector(read(ids[k]),w[k]);return {p,ids,w,normal:read(ids[1]).sub(read(ids[0])).cross(read(ids[2]).sub(read(ids[0]))).normalize()}}
 for(const child of tubes.filter(t=>t.branch.level===1&&t.sides===8)){
 const collar=1,origin=child.points[0],direction=child.points[1].clone().sub(origin).normalize(),C=Array.from({length:8},(_,i)=>child.base+collar*9+i),Cpts=C.map(read),hits=[];
 for(const p of Cpts){ray.set(p.clone().addScaledVector(direction,-1),direction);let best=null;
 for(const F of source){if(F.norm.dot(direction)<.04)continue;let hit=ray.intersectTriangle(...F.pts,false,point);if(!hit)continue;let signed=p.clone().sub(hit).dot(direction);if(best&&Math.abs(signed)>=Math.abs(best.signed))continue;let bary=F.tri.getBarycoord(hit,new Vector3()),u=0,v=0;for(let k=0;k<3;k++){u+=data[F.ids[k]*5+3]*bary.getComponent(k);v+=data[F.ids[k]*5+4]*bary.getComponent(k)}best={u,v,signed}}
 if(best)hits.push(best)}
 if(hits.length!==8){failed.push([child.id,'projection',hits.length]);continue}
 let center=hits[0].u;for(const h of hits)h.u-=Math.round(h.u-center);
 let uc=hits.reduce((a,b)=>a+b.u,0)/8,vc=hits.reduce((a,b)=>a+b.v,0)/8;
 let success=false;for(const expansion of (fillet?[1.48,1.35,1.24,1.16,1.08,1.03,1,.97,.93]:[1.03,1,.97,.93,1.07,1.12,1.18])){if(success)break;for(const margin of (fillet?[.65,.95,.35,1.25,.15]:[.35,.65,.95,1.25,.15])){if(success)break;
 let Huv=hits.map(h=>new Vector2(uc+(h.u-uc)*expansion,vc+(h.v-vc)*expansion));
 let lo=Math.floor(Math.min(...Huv.map(q=>q.x))*ps-1e-6),hi=Math.ceil(Math.max(...Huv.map(q=>q.x))*ps+1e-6),vmin=Math.min(...Huv.map(q=>q.y)),vmax=Math.max(...Huv.map(q=>q.y)),r0=parent.travel.findIndex(x=>x>vmin)-1,r1=parent.travel.findIndex(x=>x>=vmax);
 if(r0<0||r1<0||hi-lo>6||r1-r0>3){failed.push([child.id,'bounds',r0,r1,hi-lo]);continue}
 let cells=[];for(let row=r0;row<r1;row++)for(let col=lo;col<hi;col++)cells.push(row*ps+mod(col,ps));
 if(cells.some(k=>parent.holes.has(k)||fillet&&reservations.has(k)&&reservations.get(k)!==child.id)){failed.push([child.id,'overlap']);continue}
 let O=[],Ouv=[];function add(r,c){O.push(vertex(r,c));Ouv.push(uv(r,c))}
 for(let c=lo;c<=hi;c++)add(r0,c);for(let r=r0+1;r<=r1;r++)add(r,hi);for(let c=hi-1;c>=lo;c--)add(r1,c);for(let r=r1-1;r>r0;r--)add(r,lo);
 const start=data.length,mid=[],hn=[],H=Huv.map(q=>{const {p,ids,w,normal}=map(q.x,q.y);let i=data.length/5;data.push(p.x,p.y,p.z,q.x,q.y);mid.push([i,ids,w]);hn.push(normal);return i});
 let shift=Math.max(0,...hits.map(h=>-h.signed+child.branch.r0*margin));if(shift>child.branch.r0*2.5){data.length=start;failed.push([child.id,'shift',shift]);continue}
 const delta=direction.clone().multiplyScalar(shift),old=Cpts.map(q=>q.clone());for(let k=0;k<8;k++)Cpts[k].clone().add(delta).toArray(data,C[k]*5);for(let k=0;k<3;k++)data[(C[0]+8)*5+k]=data[C[0]*5+k];
 let tri=ShapeUtils.triangulateShape(Ouv,[Huv]);let faces=[],ids=O.concat(H),p2=Ouv.concat(Huv);
 for(const f of tri){let [a,b,c]=f;let d=(p2[b].x-p2[a].x)*(p2[c].y-p2[a].y)-(p2[b].y-p2[a].y)*(p2[c].x-p2[a].x);if(d<0)[b,c]=[c,b];faces.push([ids[a],ids[b],ids[c]])}
 let area=Huv.reduce((a,p,i)=>a+p.x*Huv[(i+1)%8].y-p.y*Huv[(i+1)%8].x,0);if(area<0){data.length=start;for(let k=0;k<8;k++)old[k].toArray(data,C[k]*5);for(let k=0;k<3;k++)data[(C[0]+8)*5+k]=data[C[0]*5+k];failed.push([child.id,'winding']);continue}
 const collarRings=[H]
 if(fillet){
  // Rounded branch collar, not a cone inserted into the trunk. The first
  // tangent follows the actual parental surface and the last follows the
  // branch axis. Bounded cubic controls cannot reach unrelated branches.
  const nextRing=C.map((_,i)=>child.base+(collar+1)*9+i),tailScale=Math.min(.24,...C.map((id,i)=>.27*read(id).distanceTo(read(H[i]))/Math.max(.001,read(nextRing[i]).distanceTo(read(id)))))
  const center=H.map(read).reduce((a,b)=>a.add(b),new Vector3()).multiplyScalar(1/8)
  const controls=H.map((id,i)=>{
   const a=read(id),b=read(C[i]),v=b.clone().sub(a),len=v.length(),tail=b.clone().lerp(read(nextRing[i]),-tailScale),axis=b.clone().sub(tail).normalize()
   let tangent=v.clone().addScaledVector(hn[i],-v.dot(hn[i]))
   if(tangent.lengthSq()<1e-8){tangent=center.clone().sub(a);tangent.addScaledVector(hn[i],-tangent.dot(hn[i]))}
   tangent.normalize();const span=Math.min(len*.50,child.branch.r0*.85)
   return [a,a.clone().addScaledVector(tangent,span),tail.clone().addScaledVector(axis,-span*.65),tail,b]
  })
  for(const t of [.42,1]){const ring=[];for(let i=0;i<8;i++){
   const [a,b,c,d]=controls[i],k=1-t,p=a.clone().multiplyScalar(k*k*k).addScaledVector(b,3*k*k*t).addScaledVector(c,3*k*t*t).addScaledVector(d,t*t*t),blend=t===1?.78:.38
   const ix=data.length/5;data.push(p.x,p.y,p.z,i/8,0);mid.push([ix,[H[i],C[i]],[1-blend,blend]]);ring.push(ix)
  }collarRings.push(ring)}
 }
 collarRings.push(C)
 for(let r=0;r<collarRings.length-1;r++){const A=collarRings[r],B=collarRings[r+1];for(let i=0;i<8;i++){let j=(i+1)%8,ca=B[i],cb=i===7&&B===C?C[0]+8:B[j];faces.push([A[i],A[j],ca],[A[j],cb,ca])}}
 const deletion=new Set(cells.flatMap(k=>[parent.firstTriangle+k*2,parent.firstTriangle+k*2+1]));for(let k=0;k<child.sides*2;k++)deletion.add(child.firstTriangle+k);
 const records=faces.map(mk),box=new Box3();for(const r of records)box.union(r.box);const nearby=[];
 for(let k=0;k<indices.length/3;k++){if(removed.has(k)||deletion.has(k)||tubes.some(q=>q.branch.level===1&&q.id>child.id&&k>=q.firstTriangle&&k<q.firstTriangle+2*q.sides))continue;const record=mk(indices.slice(k*3,k*3+3));if(box.intersectsBox(record.box))nearby.push(record)}
 nearby.push(...committed.filter(r=>box.intersectsBox(r.box)));
 const bad=faces.some(f=>new Triangle(...f.map(read)).getArea()<1e-10)||records.some((r,i)=>nearby.some(q=>crosses(r,q))||records.slice(0,i).some(q=>crosses(r,q)));
 if(bad){data.length=start;for(let k=0;k<8;k++)old[k].toArray(data,C[k]*5);for(let k=0;k<3;k++)data[(C[0]+8)*5+k]=data[C[0]*5+k];failed.push([child.id,'deg']);continue}
 for(const cell of cells){parent.holes.add(cell);removed.add(parent.firstTriangle+cell*2);removed.add(parent.firstTriangle+cell*2+1)}
 for(let k=0;k<child.sides*2;k++)removed.add(child.firstTriangle+k);child.skipBefore=1;child.points[1]=child.points[1].clone().add(delta);profile.graftInterpolations??=[];profile.graftInterpolations.push(...mid);
 // The annulus remains on the parent chart. For a metric branch,
 // the 16 joining faces use the continuation of its own cylindrical
 // chart, not an interpolation between unrelated trunk/branch U,V.
 if(child.metricUV){const first=bridges.length/3+faces.length-16*(collarRings.length-1),cv=child.travel[collar],next=collar+1,rate=Math.max(.75,Math.min(8,(child.travel[next]-cv)/Math.max(.001,child.points[next].distanceTo(child.points[collar]))))
  const charts=collarRings.map(()=>Array(8));for(let k=0;k<8;k++){let v=cv;charts.at(-1)[k]=[k/8,v];for(let row=collarRings.length-2;row>=0;row--){v-=Math.max(.001,read(collarRings[row][k]).distanceTo(read(collarRings[row+1][k]))*rate);charts[row][k]=[k/8,v]}}
  if(fillet)for(let k=0;k<8;k++){
   // Parent chart projected into the curved collar tangent plane. It
   // fades into the axial branch chart before the ordinary tube resumes.
   const q=Huv[k],h=read(H[k]),du=map(q.x+.001,q.y).p.sub(h).multiplyScalar(1000),dv=map(q.x,q.y+.001).p.sub(h).multiplyScalar(1000),aa=du.lengthSq(),bb=du.dot(dv),cc=dv.lengthSq(),det=aa*cc-bb*bb,clamp=n=>Math.max(-.32,Math.min(.32,n))
   for(let row=0;row<collarRings.length;row++){const id=collarRings[row][k],d=read(id).sub(h),x=d.dot(du),y=d.dot(dv),u=det>1e-9?clamp((cc*x-bb*y)/det):0,v=det>1e-9?clamp((aa*y-bb*x)/det):0,weight=[1,.67,.09,0][row],entry=[q.x+u,q.y+v,weight]
    graftBlendBySource.set(id,entry);if(row===collarRings.length-1){graftBlendEntries.push([id,...entry]);if(k===0)graftBlendEntries.push([id+8,...entry])}}
  }
  for(let r=0;r<collarRings.length-1;r++){const A=collarRings[r],B=collarRings[r+1],a=charts[r],b=charts[r+1],last=B===C
   for(let k=0;k<8;k++){const j=(k+1)%8,A1=k===7?[1,a[0][1]]:a[j],B1=k===7?[1,b[0][1]]:b[j],offset=first+r*16+k*2;collarCharts.set(offset,[[A[k],a[k]],[A[j],A1],last?null:[B[k],b[k]]]);collarCharts.set(offset+1,[[A[j],A1],last?null:[B[j],B1],last?null:[B[k],b[k]]])}}}
 committed.push(...records);bridges.push(...faces.flat());grafts.push({parent:parent.id,child:child.id,cells,boundary:H,ring:C,collar,shift,expansion,margin,maxEdge:Math.max(...C.map((x,i)=>read(x).distanceTo(read(H[i])))),r:child.branch.r0,...(fillet?{fillet:true,collarRings}: {})});success=true}}
 }
 const kept=[];for(let i=0;i<indices.length/3;i++)if(!removed.has(i))kept.push(...indices.slice(i*3,i*3+3));
 const top=parent.points.length-1;for(let k=1;k<ps-1;k++)kept.push(vertex(top,0),vertex(top,k),vertex(top,k+1));
 const bridgeStart=kept.length/3,uvCopies=new Map(),uvPairs=[]
 function corner(id,shift){if(!shift)return id;const key=id+':'+shift;if(uvCopies.has(key))return uvCopies.get(key);const at=id*5,i=data.length/5;data.push(data[at],data[at+1],data[at+2],data[at+3]+shift,data[at+4]);uvCopies.set(key,i);uvPairs.push(id,i);return i}
 for(let k=0;k<bridges.length;k+=3){const ids=bridges.slice(k,k+3),chart=collarCharts.get(k/3)
  if(chart){kept.push(...ids.map((id,j)=>{const c=chart[j];if(!c)return id;const [source,[u,v]]=c,key=source+':branch:'+u+':'+v;if(uvCopies.has(key))return uvCopies.get(key);const at=source*5,i=data.length/5;data.push(data[at],data[at+1],data[at+2],u,v);uvCopies.set(key,i);uvPairs.push(source,i);const blend=graftBlendBySource.get(source);if(blend)graftBlendEntries.push([i,...blend]);return i}));continue}
  const u=ids.map(i=>data[i*5+3]);let best=null;for(const anchor of u){const shifts=u.map(x=>Math.round(anchor-x)),v=u.map((x,i)=>x+shifts[i]),span=Math.max(...v)-Math.min(...v),cost=shifts.reduce((n,x)=>n+Math.abs(x),0);if(!best||span<best.span-1e-12||Math.abs(span-best.span)<1e-12&&cost<best.cost)best={shifts,span,cost}}kept.push(...ids.map((id,i)=>corner(id,best.shifts[i])))}
 profile.graftUVSeams=uvPairs;if(fillet)profile.graftBlendEntries=graftBlendEntries;out[1]=kept;profile.grafts={rows:grafts,removed:removed.size,bridgeStart,bridgeTriangles:bridges.length/3,failed:failed.filter(f=>!grafts.some(r=>r.child===f[0]))}
}
