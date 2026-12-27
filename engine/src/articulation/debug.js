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
  function update(frame){
    n=0
    if(frame) {
      for(const v of frame.volumes) {
        if(v.a) {segment(v.a,v.b,cyan);cross(v.a,.018,cyan)}
        else cross(v.center,v.radius,cyan)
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
