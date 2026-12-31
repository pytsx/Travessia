import {noise} from './physics.js'
import {smooth,unit,distanceToStroke} from './territorial-intent.js'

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
function route(s,map,field,blocked,taken){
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
    if(!extension&&(dist[j]>s.radius+cell*.81||taken.has(j)&&j!==end))continue
    const length=cell*(Math.abs(offset)===1||Math.abs(offset)===n?1:Math.SQRT2)
    const score=v+length*(1+(extension?0:2.6*(dist[j]/s.radius)**2))+Math.max(0,h[j]-h[i])*18+Math.abs(h[j]-h[i])*.38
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
 return {path,radius:s.radius,depth:.22+.45*s.strength,exit:ids.at(-1),cell}
}
export function drainTerritory(recipe,map,field,blocked){
 const {step,resolution:r,heights}=field,edge=r*step/2,n=r+1
 const taken=new Map(),courses=recipe.strokes.filter(s=>s.kind==='river').map(s=>route(s,map,field,blocked,taken))
 if(!courses.length)return null
 const surface=new Float32Array(n*n).fill(-Infinity),vx=new Float32Array(n*n),vz=new Float32Array(n*n)
 const priority=new Float32Array(n*n).fill(-Infinity)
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
 for(const {path,radius,depth} of courses){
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
     if(distance>width+shoulder)continue
     const q=j*n+i,level=a.stage+t*(b.stage-a.stage),score=1-d
     if(score<=priority[q])continue
     priority[q]=score
     // Taper the excavation into the native bank. Never raise ground
     // or excavate a vertex supporting a protected triangle.
     const apron=smooth((distance-width)/shoulder)
     const bed=level-depth*(1-smooth(d))+.13*smooth((d-.76)/.24)
     heights[q]=blocked(x,z,step*1.45)?original[q]:Math.min(original[q],bed+(original[q]-bed)*apron)
     surface[q]=blocked(x,z,0)?heights[q]-.14:Math.min(level,heights[q]+(1-d)*depth*1.7)
     vx[q]=dx/l;vz[q]=dz/l
     for(const offset of [0,-1,-n,-n-1])if(q+offset>=0&&q+offset<r*n&&(q+offset)%n<r)wet.add(q+offset)
    }
  }
 }
 // The water mesh and immersion use the ground's very same triangle diagonal.
 const triangles=[]
 for(const i of wet){
  const ids=[i,i+1,i+n,i+n+1]
  if(ids.every(q=>surface[q]<=heights[q]-.08))continue
  for(const q of ids)if(!Number.isFinite(surface[q]))surface[q]=heights[q]-.16
  triangles.push(i,i+n,i+1,i+1,i+n,i+n+1)
 }
 let lift=0
 function sample(x,z){
  const u=(x+edge)/step,v=(z+edge)/step,i=Math.min(r-1,Math.floor(u)),j=Math.min(r-1,Math.floor(v))
  if(i<0||j<0||u>r||v>r)return null
  const k=j*n+i,f=u-i,g=v-j,points=f+g<=1?[k,k+1,k+n]:[k+n+1,k+n,k+1]
  if(!points.every(q=>Number.isFinite(surface[q])))return null
  const value=A=>f+g<=1?A[k]*(1-f-g)+A[k+1]*f+A[k+n]*g:A[k+n+1]*(f+g-1)+A[k+n]*(1-f)+A[k+1]*(1-g)
  const base=value(surface),ground=field.height(x,z),baseDepth=base-ground
  return {surface:base+lift,baseDepth,depth:Math.max(0,(base+lift)-ground),dx:value(vx),dz:value(vz)}
 }
 const submerged=body=>Math.max(0,(sample(body.x,body.z)?.depth??0)-Math.max(0,body.y??0))
 return {courses,surface,triangles,n,edge,step,sample,submerged,get lift(){return lift},setStage(wetness){lift=(unit(wetness)-.5)*.136},
  pace:body=>1-.48*unit(submerged(body)/.5),
  drift(body,time,dt){const a=sample(body.x,body.z),speed=.87*dt*unit(submerged(body)/.5);return {dx:(a?.dx??0)*speed,dz:(a?.dz??0)*speed}}}
}
