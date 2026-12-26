// Observational geometry only, tree-shaken from release builds. The native
// TransformControls pointer handlers are never invoked by this helper.
import { Raycaster, Vector2, Vector3 } from '@travessia/engine/three'

export function transformTestGeometry(gizmo, cam, canvas) {
  const ray = new Raycaster()
  function screen(point) {
    const box = canvas.getBoundingClientRect(), v = point.clone().project(cam)
    return { x: box.left+(v.x+1)*box.width/2, y:box.top+(1-v.y)*box.height/2 }
  }
  function setRay(x,y) {
    const box=canvas.getBoundingClientRect()
    ray.setFromCamera(new Vector2(2*(x-box.left)/box.width-1,1-2*(y-box.top)/box.height),cam)
  }
  function hit(picker,x,y) {
    setRay(x,y)
    return ray.intersectObject(picker,true).find(i=>i.object.visible)?.object.name??null
  }
  function handle(axis) {
    if (!gizmo.enabled || !gizmo.object || gizmo.dragging) return null
    // This is the exact picker geometry used by pinned Three r186. Red
    // is insufficient: the YZ plane is also red, and green includes XZ.
    const picker=gizmo._gizmo.picker[gizmo.mode]
    const meshes=picker.children.filter(mesh=>mesh.name===axis&&mesh.visible&&mesh.geometry)
    if (!meshes.length) return null
    const samples=[]
    for(const mesh of meshes) {
      const positions=mesh.geometry.attributes.position
      for(let i=0;i<positions.count;i++) samples.push(screen(new Vector3().fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld)))
    }
    const box=canvas.getBoundingClientRect(), origin=screen(gizmo.worldPosition)
    const x0=Math.max(box.left+8,Math.floor(Math.min(...samples.map(p=>p.x))))
    const x1=Math.min(box.right-8,Math.ceil(Math.max(...samples.map(p=>p.x))))
    const y0=Math.max(box.top+8,Math.floor(Math.min(...samples.map(p=>p.y))))
    const y1=Math.min(box.bottom-8,Math.ceil(Math.max(...samples.map(p=>p.y))))
    const candidates=[]
    for(let y=y0;y<=y1;y+=3)for(let x=x0;x<=x1;x+=3)
      candidates.push({x,y,distance:(x-origin.x)**2+(y-origin.y)**2})
    candidates.sort((a,b)=>b.distance-a.distance)
    for(const {x,y} of candidates) {
      if (canvas.ownerDocument.elementFromPoint(x,y)!==canvas) continue
      // A small neighborhood must raycast to the same exact axis; this
      // avoids ambiguous edges and subpixel/pointer-rounding changes.
      if ([[0,0],[-2,0],[2,0],[0,-2],[0,2]].every(([dx,dy])=>hit(picker,x+dx,y+dy)===axis))
        return {x,y,axis,mode:gizmo.mode}
    }
    return null
  }
  function planePoint(x,y) {
    setRay(x,y)
    const plane=ray.intersectObject(gizmo._plane,true)[0]?.point
    return plane ? plane.clone().sub(gizmo.worldPosition).toArray() : null
  }
  function dragTarget(amount) {
    if(!gizmo.dragging || !gizmo.axis || !Number.isFinite(amount))return null
    const axis=gizmo.axis
    if(!['X','Y','Z'].includes(axis))return null
    const vector=new Vector3(axis==='X'?1:0,axis==='Y'?1:0,axis==='Z'?1:0)
    let distance=amount
    if(gizmo.mode==='rotate') {
      // Official r186 rotation projects onto (axis × eye) in the
      // camera-facing interaction plane.
      vector.cross(gizmo.eye).normalize()
    } else if(gizmo.mode==='scale') {
      vector.applyQuaternion(gizmo.worldQuaternion).normalize()
      const along=gizmo.pointStart.dot(vector)
      if(Math.abs(along)<0.05)return null
      // amount is fractional size change; retain the picked arm's sign.
      distance=along*amount
    }
    if(vector.lengthSq()<1e-6)return null
    return screen(gizmo.worldPositionStart.clone().add(gizmo.pointStart).addScaledVector(vector,distance))
  }
  return {handle,planePoint,dragTarget}
}
