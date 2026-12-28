import { Vector2, Vector3, Raycaster, Plane } from 'three'

// Cursor is an input device only. Pick the rendered skin, then the
// closest native segment. Drag on a view plane fixed at pointer-down.
export function bodyPull(canvas,camera,mesh,model,spec){
  const events=new AbortController(),options={signal:events.signal}
  const pointer=new Vector2(),ray=new Raycaster(),plane=new Plane(),target=new Vector3()
  let active,segment
  function cast(e){
    const rect=canvas.getBoundingClientRect()
    pointer.set(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height)
    ray.setFromCamera(pointer,camera)
  }
  function release(e){
    if(active==null||e.pointerId!=null&&e.pointerId!==active)return
    model.pull(null)
    if(canvas.hasPointerCapture(active))canvas.releasePointerCapture(active)
    active=undefined
  }
  const limit=()=>spec.pullLimit??160
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0||active!=null||!model.frame)return
    cast(e)
    // A skinned bounding sphere can lag a ragdoll outside its bind pose.
    mesh.computeBoundingSphere()
    const hit=ray.intersectObject(mesh,false)[0]
    if(!hit)return
    const point=hit.point
    let best=Infinity
    for(const p of model.frame.volumes){
      const a=p.a??p.center.clone().addScaledVector(p.axis,-p.half)
      const b=p.b??p.center.clone().addScaledVector(p.axis,p.half)
      const axis=b.clone().sub(a)
      const t=point.clone().sub(a).dot(axis)/Math.max(1e-10,axis.lengthSq())
      const gap=point.distanceTo(a.clone().addScaledVector(axis,Math.max(0,Math.min(1,t))))-p.radius
      if(gap<best){segment=p.id;best=gap}
    }
    if(!Number.isFinite(best)||!model.pull({segment,point,target:point,limit:limit()}))return
    plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(target),point)
    active=e.pointerId
    canvas.setPointerCapture(active)
  },options)
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==active)return
    cast(e)
    if(ray.ray.intersectPlane(plane,target))model.pull({segment,target,limit:limit()})
  },options)
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,release,options)
  window.addEventListener('blur',release,options)
  const touch=canvas.style.touchAction
  canvas.style.touchAction='none'
  return ()=>{release({});events.abort();canvas.style.touchAction=touch}
}
