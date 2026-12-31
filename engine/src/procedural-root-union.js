// Connected basal buttress. Roof and underside use the same radial
// triangulation and same vertical soil pose. There is no hidden cone,
// overlapping tube or per-owner remesh.
import {Vector3} from 'three'
// The structural chart remains the plate/contact identity authority. This
// sparse render-only V projection removes the reflected normal-map seam
// without regenerating any plate, triangle, root pose or collision surface.
// The detached outer bark plates retain their own original texture chart;
// only the continuous woody substrate gets this corrected grain direction.
export function rootOpticalChart(out){
 const [data,indices,profile]=out,union=profile.rootUnion
 if(!union)throw Error('Missing root union')
 const join=data[union.inner[0]*5+4],vertices=new Set()
 for(let k=union.firstTriangle*3;k<(union.firstTriangle+union.triangleCount)*3;k++)vertices.add(indices[k])
 profile.rootOpticalV=Object.freeze([...vertices].sort((a,b)=>a-b).flatMap(i=>[i,2*join-data[i*5+4]]))
}

const tau=2*Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t
export function graftRootButtresses(w,tubes){
 const [data,indices,profile]=w,trunk=tubes[0],roots=tubes.filter(t=>t.id>=1&&t.id<=5),sides=trunk.sides,step=3,n=sides*step,read=i=>new Vector3().fromArray(data,i*5)
 if(roots.length!==5||trunk.parameters[1]!==1)throw Error('Canonical root union requires first stem knot')
 const T=Array.from({length:sides+1},(_,i)=>trunk.base+sides+1+i),P=T.map(read)
 const center=trunk.points[1].clone(),base=trunk.points[0],radius=Math.max(...P.map(p=>Math.hypot(p.x-center.x,p.z-center.z)))
 const angles=roots.map(t=>Math.atan2(t.branch.points[3].z-base.z,t.branch.points[3].x-base.x)),direct=[]
 const weights=[],supports=[],upper=[],lower=[],interpolations=profile.graftInterpolations??=[],seams=profile.seams??=[]
 const vertex=(p,u,v,ab,t,source,terminal=false,support=false)=>{
  const id=data.length/5;data.push(...p,u,v);weights.push([id,...ab,t]);interpolations.push([id,[source],[1]])
  if(terminal||support)supports.push({position:p,sites:ab,weight:t,terminal})
  return id
 }
 const pair=(p,y,u,v,ab,t,source,terminal=false)=>{const a=vertex([p.x,y[0],p.z],u,v,ab,t,source,terminal),b=vertex([p.x,y[1],p.z],u,v,ab,t,source,false,true);return [a,b]}
 const distance=(a,b)=>Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
 for(let j=0;j<=n;j++){
  const index=Math.min(sides-1,Math.floor(j/step)),fraction=j===n?1:j/step-index,p=P[index].clone().lerp(P[index+1],fraction),rad=p.clone().sub(center).setY(0),rr=rad.length(),axis=rad.normalize(),angle=Math.atan2(axis.z,axis.x)
  const rootIndex=angles.map(a=>distance(a,angle)).reduce((best,x,k,a)=>x<a[best]?k:best,0),delta=distance(angles[rootIndex],angle),nearest=roots[rootIndex],width=Math.min(.62,.47*Math.min(...angles.filter((_,k)=>k!==rootIndex).map(a=>distance(a,angles[rootIndex])))),q=clamp(1-delta/width,0,1),f=q*q*(3-2*q)
  const tip=nearest.branch.points[3],length=Math.hypot(tip.x-center.x,tip.z-center.z),r0=rr*1.025,rEnd=Math.max(r0+radius*.09,mix(r0+radius*.12,length+nearest.branch.r1,f)),source=T[index],vTop=trunk.travel[1],u=j/n
  direct.push({root:nearest.id,weight:f})
  for(let k=0;k<4;k++){
   const site=nearest.branch.points[k],r=mix(r0,rEnd,k/3),p=center.clone().addScaledVector(axis,r),rootRadius=mix(nearest.branch.r0,nearest.branch.r1,(k/3)**.8),top=mix(base.y+radius*.18*(1-k/3),site.y+rootRadius*.60,f),bottom=top-Math.max(radius*.025,mix(radius*.22,rootRadius*1.55,f))
   const a=pair(p,[top,bottom],u,vTop+(r-r0)*.75+(trunk.points[1].y-top)*.75,[0,1+(nearest.id-1)*4+k],f,source,k===3)
   ;(upper[k]??=[]).push(a[0]);(lower[k]??=[]).push(a[1])
  }
 }
 // Exact original upper boundary; lower copy and corresponding zipper
 // use identical planar coordinates. Ground base can only lower underside.
 const innerLower=T.map((id,i)=>{const p=read(id);return vertex([p.x,base.y-radius*.32,p.z],i/sides,trunk.travel[1],[0,0],0,id,false,true)})
 const lowCenter=vertex([center.x,base.y-radius*.35,center.z],.5,0,[0,0],0,T[0],false,true),added=[]
 const face=(a,b,c,flip=false)=>added.push(...(flip?[a,c,b]:[a,b,c]))
 function zipper(inner,outer,flip=false){
  for(let i=0;i<sides;i++){
   const start=i*step,end=(i+1)*step;for(let j=start;j<end;j++)face(inner[i],outer[j],outer[j+1],flip)
   face(inner[i],outer[end],inner[i+1],flip)
  }
 }
 zipper(T,upper[0]);zipper(innerLower,lower[0],true)
 for(let i=0;i<sides;i++)face(lowCenter,innerLower[i],innerLower[i+1],true)
 for(let r=0;r<3;r++)for(let i=0;i<n;i++){
  face(upper[r][i],upper[r+1][i],upper[r][i+1]);face(upper[r][i+1],upper[r+1][i],upper[r+1][i+1])
  face(lower[r][i],lower[r+1][i],lower[r][i+1],true);face(lower[r][i+1],lower[r+1][i],lower[r+1][i+1],true)
 }
 for(let i=0;i<n;i++){face(upper[3][i],lower[3][i],upper[3][i+1]);face(upper[3][i+1],lower[3][i],lower[3][i+1])}
 for(const ring of [...upper,...lower,innerLower])seams.push(ring[0],ring.at(-1))
 const drop=new Set(Array.from({length:sides+1},(_,i)=>trunk.base+i));for(const t of roots){for(let i=0;i<t.points.length*(t.sides+1);i++)drop.add(t.base+i);t.skipBefore=t.points.length-1}
 trunk.skipBefore=1
 const kept=[];let preBridge=0;for(let i=0;i<indices.length;i+=3){const ids=indices.slice(i,i+3);if(ids.some(x=>drop.has(x))){if(i/3<(profile.grafts?.bridgeStart??0))preBridge++;continue}kept.push(...ids)}
 if(profile.grafts)profile.grafts.bridgeStart-=preBridge
 const firstTriangle=kept.length/3;kept.push(...added);w[1]=kept
 profile.rootUnion={firstTriangle,triangleCount:added.length/3,upper,lower,inner:T,innerLower,lowCenter,weights,supports,direct}
}
