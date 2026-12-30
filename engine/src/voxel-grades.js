// Shape constraints for connected, exposed heightfield cuts. Work in lattice
// units. No change to occupancy, material IDs or the displaced volume. Leave
// cavities, overhangs and isolated edits to the unrestricted SDF extractor.
export function excavationGrades(state, point, base) {
  const {dims:[nx]} = base
  const index=(x,z)=>x+z*(nx+1)
  const byColumn=new Map()
  for(const [id,owner] of state){
    const [x,y,z]=point(id),key=index(x,z)
    if(!byColumn.has(key))byColumn.set(key,{x,z,low:y,high:y,count:0})
    const c=byColumn.get(key)
    if(owner!==null)c.deposit=true
    c.low=Math.min(c.low,y)
    c.high=Math.max(c.high,y)
    c.count++
  }
  const cuts=new Map()
  for(const [key,c] of byColumn){
    if(c.deposit||c.high-c.low+1!==c.count||base.sample(c.x,c.high+1,c.z)[0]>0)continue
    // The isosurface must stay strictly between the retained sample and
    // the first removed sample. Distribute the rise across consecutive cuts
    // so a 1,2,3 brush has a sub-45 degree run, not three vertical risers.
    cuts.set(key,c.low-1+Math.min(.98,.90+.04*(c.count-1)))
  }
  const cut=(x,z)=>cuts.get(index(x,z))
  for(const [key,{x,z}] of byColumn)if(![cut(x+1,z),cut(x-1,z),cut(x,z+1),cut(x,z-1)].some(Number.isFinite))
    cuts.delete(key)
  if(!cuts.size)return null
  const height=(x,z)=>cut(x,z)??base.sample(x,1,z)[0]/256+1
  // Join a run to its two landings only along its own axis. Across the
  // run retain the full cell width instead of pinching the floor to a V.
  function run(x,z,dx,dz){
    const a=cut(x,z),b=cut(x+dx,z+dz)
    if(a==null&&b==null)return
    if(a==null&&cut(x+2*dx,z+2*dz)==null)return
    if(b==null&&cut(x-dx,z-dz)==null)return
    const h=height(x,z),k=height(x+dx,z+dz)
    if(Math.abs(h-k)>.995)return
    return [h,k]
  }
  function constrain([x,y,z],q){
    if(!y)return q
    const columns=[cut(x,z),cut(x+1,z),cut(x,z+1),cut(x+1,z+1)]
    if(!columns.some(Number.isFinite))return q
    let best
    for(const [axis,segment] of [[0,run(x,z,1,0)],[0,run(x,z+1,1,0)],
      [2,run(x,z,0,1)],[2,run(x+1,z,0,1)]]){
      if(!segment)continue
      const [a,b]=segment
      if(Math.max(a,b)<=y||Math.min(a,b)>=y+1)continue
      const d=b-a
      if(best&&Math.abs(d)<=Math.abs(best.d))continue
      // Clip the Hermite plane to this cube, then use the centre of its
      // valid interval. In particular a crossing on a lip is not a riser.
      const lo=d?(y-a)/d:0,hi=d?(y+1-a)/d:1
      const t=(Math.max(0,Math.min(lo,hi))+Math.min(1,Math.max(lo,hi)))/2
      best={axis,t,d,h:a+t*d-y}
    }
    if(best){
      const v=[.5,best.h,.5]
      v[best.axis]=best.t
      return v
    }
    const floor=columns.find(h=>h>=y&&h<y+1)
    return [.5,floor!=null?floor-y:q[1],.5]
  }
  function midpoint(a,b){
    const x=Math.min(a[0],b[0]),z=Math.min(a[2],b[2])
    const dx=Math.abs(a[0]-b[0]),dz=Math.abs(a[2]-b[2])
    const row=(z)=>{
      const h=cut(x,z),k=cut(x+dx,z)
      if(h==null&&k==null)return
      const line=run(x,z,dx,0)
      return line?(line[0]+line[1])/2:h??k
    }
    const u=row(z),v=row(z+dz)
    if(u==null&&v==null)return
    if(u!=null&&v!=null)return (u+v)/2
    const span=run(x,z,0,dz)??run(x+dx,z,0,dz)
    return span?(span[0]+span[1])/2:u??v
  }
  function near(x,z){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if(cut(x+i,z+j)!=null)return true
    return false
  }
  return {cut,near,constrain,midpoint}
}
