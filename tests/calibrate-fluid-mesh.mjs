// Isolated offline calibration prototype for a closed native skinned asset.
// Volume comes from visible mesh envelope, never overlapping collision proxies.
import {Vector3} from 'three'
export function calibrateFluidMesh({source,rig,recipe,cell=.005}){
  if(!Number.isFinite(cell)||cell<.002||cell>.02)throw RangeError('Invalid calibration resolution')
  source=source.detail??source
  const {points,indices,joints,weights}=source,segments=recipe.segments
  const byBone=new Map(segments.map((s,i)=>[s.from,i]))
  const owner=rig.skeleton.bones.map(b=>{for(let x=b;x;x=x.parent)if(byBone.has(x.name))return byBone.get(x.name);return 0})
  const n=points.length/3,keys=[],edges=new Map(),vertexWeights=[]
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,total=0
  const a=new Vector3(),b=new Vector3(),c=new Vector3()
  for(let i=0;i<n;i++){
    const x=points[i*3],y=points[i*3+1],z=points[i*3+2]
    keys.push(source.recipe?i:[x,y,z].map(v=>Math.round(v*1e6)).join(','));minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)
    const w=new Float64Array(segments.length);let sum=0
    for(let j=0;j<4;j++){const k=owner[joints[i*4+j]],v=weights[i*4+j];if(!Number.isFinite(v)||v<0||k===undefined)throw RangeError('Invalid authored skin');w[k]+=v;sum+=v}
    if(!(sum>0))throw RangeError('Unweighted skin vertex')
    vertexWeights.push(w.map(v=>v/sum))
  }
  // A deterministic non-rational sample shift avoids exact mesh vertex/edge
  // hits at grid boundaries; ambiguous rays fail rather than fill gaps.
  const ox=minX+cell*.38196601125,oy=minY+cell*.41421356237,nx=Math.ceil((maxX-ox)/cell),ny=Math.ceil((maxY-oy)/cell)
  const rays=Array.from({length:nx*ny},()=>[])
  for(let i=0;i<indices.length;i+=3){
    const ids=[indices[i],indices[i+1],indices[i+2]]
    a.fromArray(points,3*ids[0]);b.fromArray(points,3*ids[1]);c.fromArray(points,3*ids[2])
    total+=a.dot(b.clone().cross(c))/6
    for(let j=0;j<3;j++){
      const u=keys[ids[j]],v=keys[ids[(j+1)%3]],k=u<v?u+'|'+v:v+'|'+u
      const edge=edges.get(k)??{count:0,dir:0};edge.count++;edge.dir+=u<v?1:-1;edges.set(k,edge)
    }
    const den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y)
    if(Math.abs(den)<1e-14)continue
    const x0=Math.max(0,Math.ceil((Math.min(a.x,b.x,c.x)-ox)/cell)),x1=Math.min(nx-1,Math.floor((Math.max(a.x,b.x,c.x)-ox)/cell))
    const y0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-oy)/cell)),y1=Math.min(ny-1,Math.floor((Math.max(a.y,b.y,c.y)-oy)/cell))
    for(let yi=y0;yi<=y1;yi++)for(let xi=x0;xi<=x1;xi++){
      const x=ox+xi*cell,y=oy+yi*cell,u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den,v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den,w=1-u-v
      if(Math.min(u,v,w)<-1e-12)continue
      const z=u*a.z+v*b.z+w*c.z,skin=vertexWeights[ids[0]].map((k,j)=>u*k+v*vertexWeights[ids[1]][j]+w*vertexWeights[ids[2]][j])
      rays[yi*nx+xi].push({z,skin,sign:Math.sign(den)})
    }
  }
  if(!(total>0)||[...edges.values()].some(e=>e.count!==2||e.dir!==0))throw RangeError('Unclosed or negatively wound fluid mesh')
  const measured=new Float64Array(segments.length);let integrated=0,intervals=0
  for(const intersections of rays){
    intersections.sort((p,q)=>p.z-q.z)
    if(intersections.length%2)throw RangeError('Ambiguous fluid ray')
    // A ray can cross nested folds (ears, knuckles). Integrate the
    // oriented boundary, checking closure independently on every ray.
    if(source.recipe){
      const stack=[]
      for(const hit of intersections){
        if(!stack.length||stack.at(-1).sign===hit.sign){stack.push(hit);continue}
        const start=stack.pop(),v=hit.sign*(hit.z-start.z)*cell*cell
        integrated+=v;intervals++
        for(let j=0;j<segments.length;j++)measured[j]+=v*(start.skin[j]+hit.skin[j])/2
      }
      if(stack.length)throw RangeError('Open fluid interval')
      continue
    }
    for(let i=0;i<intersections.length;i+=2){
      const lo=intersections[i],hi=intersections[i+1]
      if(lo.sign===hi.sign||hi.z<lo.z)throw RangeError('Ambiguous mesh interior')
      const volume=(hi.z-lo.z)*cell*cell
      integrated+=volume;intervals++
      for(let j=0;j<segments.length;j++)measured[j]+=volume*(lo.skin[j]+hi.skin[j])/2
    }
  }
  const error=Math.abs(integrated-total)/total
  if(error>.01||measured.some(v=>!(v>0)))throw RangeError('Fluid mesh calibration did not converge')
  const scale=total/integrated,volume=Object.fromEntries(segments.map((s,i)=>[s.id,measured[i]*scale]))
  return {total,integrated,error,intervals,watertightEdges:edges.size,volume,density:Object.fromEntries(segments.map(s=>[s.id,s.mass/volume[s.id]]))}
}
