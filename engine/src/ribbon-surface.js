import { CatmullRomCurve3, Vector3 } from 'three'

// Sample a continuous corridor centerline into one authoritative ribbon.
// Adjacent chunks use identical edge vertices, not independent grids.
export function ribbonSurface(points,{step=.75,width=()=>7}={}) {
  if(!Array.isArray(points)||points.length<2||!(step>0)||points.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))
    throw new RangeError('Invalid corridor')
  const curve=new CatmullRomCurve3(points.map(p=>new Vector3(...p)))
  const length=curve.getLength(), count=Math.ceil(length/step)
  const stations=[]
  for(let i=0;i<=count;i++){
    const u=i/count, point=curve.getPointAt(u), tangent=curve.getTangentAt(u)
    const normal=new Vector3(-tangent.z,0,tangent.x).normalize()
    const w=width(u)
    if(!(w>1&&Number.isFinite(w)))throw new RangeError('Invalid corridor width')
    stations.push({s:length*u,point,tangent,normal,width:w})
  }
  function stationAt(s){return stations[Math.max(0,Math.min(count,Math.round(s/length*count)))]}
  function project(x,z) {
    let best={d:Infinity,s:0,side:0,index:0}
    for(let i=0;i<count;i++){
      const a=stations[i],b=stations[i+1]
      const dx=b.point.x-a.point.x,dz=b.point.z-a.point.z
      const f=Math.max(0,Math.min(1,((x-a.point.x)*dx+(z-a.point.z)*dz)/(dx*dx+dz*dz||1)))
      const px=a.point.x+dx*f,pz=a.point.z+dz*f
      const d=(x-px)**2+(z-pz)**2
      if(d<best.d)best={d,s:a.s+(b.s-a.s)*f,side:(x-px)*a.normal.x+(z-pz)*a.normal.z,index:i}
    }
    return best
  }
  function edge(station,side) { return station.point.clone().addScaledVector(station.normal,side*station.width/2) }
  function section(first,last) {
    if(!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>count||last<=first)throw new RangeError('Invalid corridor section')
    const vertices=[],uv=[],indices=[]
    for(let i=first;i<=last;i++){
      const station=stations[i]
      for(const side of [-1,1]){
        vertices.push(...edge(station,side).toArray());uv.push(side===-1?0:station.width/3,station.s/3)
      }
      if(i>first){const k=(i-first)*2;indices.push(k-2,k-1,k,k-1,k+1,k)}
    }
    return {vertices:new Float32Array(vertices),uv:new Float32Array(uv),indices:new Uint32Array(indices)}
  }
  function height(x,z) {
    const p=project(x,z)
    // Use exactly the triangles emitted by section(), including across a
    // zone seam. Outside the ribbon the host supplies its own void/support.
    for(let i=Math.max(0,p.index-2);i<=Math.min(count-1,p.index+2);i++){
      const a=edge(stations[i],-1),b=edge(stations[i],1),c=edge(stations[i+1],-1),d=edge(stations[i+1],1)
      for(const [v0,v1,v2] of [[a,c,b],[b,c,d]]){
        const u=v1.x-v0.x,v=v2.x-v0.x,w=v1.z-v0.z,t=v2.z-v0.z,det=u*t-v*w
        if(Math.abs(det)<1e-8)continue
        const q=((x-v0.x)*t-(z-v0.z)*v)/det,r=(u*(z-v0.z)-w*(x-v0.x))/det
        if(q>=-1e-5&&r>=-1e-5&&q+r<=1.00001)return v0.y+q*(v1.y-v0.y)+r*(v2.y-v0.y)
      }
    }
    return null
  }
  return {length,count,stations,stationAt,project,section,height,edge}
}
