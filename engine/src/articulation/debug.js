import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3 } from 'three'

// World coordinates. Reuse one bounded line buffer in the host scene.
export function bodyDebug() {
  const positions=new BufferAttribute(new Float32Array(512*6),3)
  const colors=new BufferAttribute(new Float32Array(512*6),3)
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',colors)
  const lines=new LineSegments(geometry,new LineBasicMaterial({vertexColors:true,depthTest:false,depthWrite:false}))
  lines.frustumCulled=false
  lines.renderOrder=999
  const a=new Vector3(),b=new Vector3()
  let n=0
  function segment(from,to,color){
    if(n+2>positions.count)return
    for(const v of [from,to]){
      positions.setXYZ(n,v.x,v.y,v.z)
      colors.setXYZ(n++,...color)
    }
  }
  const cyan=[.08,.82,1], red=[1,.15,.12], gold=[1,.68,.12], green=[.05,1,.43]
  function cross(v,r,color) {
    for(let i=0;i<3;i++)segment(a.copy(v).setComponent(i,v.getComponent(i)-r),
      b.copy(v).setComponent(i,v.getComponent(i)+r),color)
  }
  const start=new Vector3(),end=new Vector3(),axis=new Vector3(),radial=new Vector3()
  const offset=new Vector3(),next=new Vector3()
  function outline(v){
    if(v.a){
      axis.subVectors(v.b,v.a).normalize()
      const inset=Math.min(v.radius,v.a.distanceTo(v.b)/2)
      start.copy(v.a).addScaledVector(axis,inset)
      end.copy(v.b).addScaledVector(axis,-inset)
    }else{
      axis.copy(v.axis)
      start.copy(v.center).addScaledVector(axis,-v.half)
      end.copy(v.center).addScaledVector(axis,v.half)
    }
    radial.set(Math.abs(axis.x)<.8?1:0,Math.abs(axis.x)<.8?0:1,0).projectOnPlane(axis).setLength(v.radius)
    for(let i=0;i<8;i++){
      offset.copy(radial).applyAxisAngle(axis,i*Math.PI/4)
      next.copy(radial).applyAxisAngle(axis,(i+1)*Math.PI/4)
      for(const point of [start,end])segment(a.copy(point).add(offset),b.copy(point).add(next),cyan)
      if(i%2===0)segment(a.copy(start).add(offset),b.copy(end).add(offset),cyan)
    }
    cross(next.lerpVectors(start,end,.5),Math.min(.045,.008*Math.sqrt(v.mass)),gold)
  }
  function update(frame){
    n=0
    if(frame) {
      for(const v of frame.volumes)outline(v)
      for(const j of frame.joints??[]){
        const out=j.angle<j.min-.01||j.angle>j.max+.01||j.axes?.some(m=>m.angle<m.min-.01||m.angle>m.max+.01)
        cross(j.point,.024,out?red:green)
      }
      for(const c of frame.contacts) {
        const color=c.planted===false || c.signed<-.004 ? red:green
        segment(c.point,a.copy(c.point).addScaledVector(c.normal,.1),color)
        cross(c.point,.027,color)
        if(c.sole)segment(c.point,c.sole,red)
      }
      cross(frame.center,.068,gold)
      if(frame.base.margin!=null){
        segment(frame.center,frame.base.pressure,frame.base.margin<0?red:gold)
        cross(frame.base.pressure,.05,gold)
      }
    }
    geometry.setDrawRange(0,n)
    positions.needsUpdate=colors.needsUpdate=true
    lines.visible=!!n
  }
  update(null)
  return {lines,update,dispose(){lines.removeFromParent();geometry.dispose();lines.material.dispose()}}
}
