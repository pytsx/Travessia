import { Vector3 } from 'three'
import { clamp } from '../physics.js'

const up=new Vector3(0,1,0)
const flat=v=>v.setY(0)
const V=()=>new Vector3()

// Reduced tier only. The character probes are geometry and the load
// fractions are kinematic estimates. Never feed them to the native lease.
// Predict the divergent component at touchdown, not just J * sqrt(h/g).
export function captureStep({feet,land,frame,velocity,impulse,point,rotation,scale,recipe,gravity,friction}){
  const planted=frame.contacts.filter(c=>c.planted)
  if(!feet||!planted.length||!(gravity>0)||!recipe.control)return
  const mass=frame.mass
  const h=frame.center.y-frame.base.pressure.y
  if(!(h>0))return
  const tau=Math.sqrt(h/gravity)
  const v=flat(V().copy(velocity)).addScaledVector(impulse,1/mass)
  // Angular impulse about the COM increases/decreases toppling relative
  // to the stance. This is a point-mass pivot estimate, not measured H.
  const angular=point?V().subVectors(point,frame.center).cross(impulse):V()
  const drift=v.clone().addScaledVector(angular.cross(up),1/(mass*h))
  const xi=frame.center.clone().addScaledVector(drift,tau)
  const axis=planted.length===2?flat(planted[1].point.clone().sub(planted[0].point)).normalize():V()
  const base=frame.base.pressure.clone()
  if(planted.length===2){
    const along=xi.clone().sub(base).dot(axis)
    base.addScaledVector(axis,clamp(along,planted[0].point.clone().sub(base).dot(axis),planted[1].point.clone().sub(base).dot(axis)))
  }
  const error=flat(xi.clone().sub(base))
  const dir=error.clone().normalize()
  const front=flat(V().set(0,0,1).applyQuaternion(rotation)).normalize()
  const right=V().crossVectors(up,front)
  const segments=recipe.segments
  const get=id=>segments.find(s=>s.from===id)
  // Conservative shared patch at the current centre of pressure.
  const rim=dir.lengthSq()?Math.min(...feet.map(({p})=>1/Math.hypot(dir.dot(front)/(p.halfLength??p.radius),dir.dot(right)/p.radius)))*scale:0
  // A long toe is useful only to the extent the loaded ankle can
  // oppose gravity about it. Never buy a step with the swing leg's torque.
  const available=planted.reduce((sum,c)=>sum+get(c.id).joint.torque,0)*recipe.control/(mass*gravity)
  const lever=Math.min(available,rim)
  const margin=lever-error.length()
  const pivot=base.addScaledVector(dir,Math.min(lever,error.length()))
  const decel=drift.clone().multiplyScalar(-1/tau)
  const reaction=decel.clone().addScaledVector(up,gravity)
  function grip(p,patch){
    const normal=reaction.dot(patch.normal)
    const coefficient=friction?.(patch.point,patch.handle)
    const mu=Math.min(get(p.id).friction,Number.isFinite(coefficient)?Math.max(0,coefficient):get(p.id).friction)
    return normal>0&&reaction.clone().projectOnPlane(patch.normal).length()<=mu*normal
  }
  const fixed=feet.filter(f=>planted.some(c=>c.id===f.p.id)&&grip(f.p,f.patch))
  if(!fixed.length)return
  const brake=Math.min(3.4,Math.max(v.length(),V().copy(impulse).length()/mass)/tau)
  const stop=flat(frame.center.clone().addScaledVector(v,v.length()/(2*Math.max(.001,brake))))
  if(margin>=0&&fixed.length===planted.length)return {strategy:'ankle',margin,tau,brake}
  let best
  for(const [i,foot] of feet.entries()){
    const {p,patch,span}=foot,other=feet[1-i]
    if(!fixed.includes(other))continue
    const [hip,knee,ankle]=p.bones.map(get)
    const inertia=span**2*(hip.mass/12+9*knee.mass/16+ankle.mass)
    const torque=Math.min(hip.joint.torque,knee.joint.torque)*recipe.control
    if(!(torque>0))continue
    const side=Math.sign(foot.width)
    // Solve for swing time and location together. Accelerate then brake
    // with the declared joint budget. Check again on the actual tread.
    let duration=recipe.protection.latency,end
    const hipAt=stop.clone().addScaledVector(right,foot.width)
    for(let j=0;j<4;j++){
      const goal=pivot.clone().addScaledVector(xi.clone().sub(pivot),Math.exp(duration/tau))
      const out=goal.clone().sub(hipAt).dot(right)*side
      if(out<0)goal.addScaledVector(right,-side*out)
      goal.y=patch.point.y
      end=land(p,goal,front,scale,right)
      if(!end)break
      const path=patch.point.distanceTo(end.point)+2*p.radius*scale
      duration=recipe.protection.latency+2*Math.sqrt(path*inertia/(span*torque))
      if(duration>2*tau){end=null;break}
    }
    if(!end||!grip(p,end))continue
    const projected=pivot.clone().addScaledVector(xi.clone().sub(pivot),Math.exp(duration/tau))
    const offset=flat(end.point.clone().sub(hipAt))
    const dist=end.point.distanceTo(patch.point)
    const spanLimit=Math.min(p.reach*scale,span*Math.sin(Math.min(Math.PI/2,hip.joint.max,-hip.joint.min)))
    const gap=side*end.point.clone().sub(other.patch.point).dot(right)
    const reach=offset.length()
    const rise=Math.abs(end.point.y-other.patch.point.y)
    if(dist<=p.radius*scale||gap<(p.shank+other.p.shank)*scale||reach>spanLimit||
      Math.abs(offset.dot(right))>span*Math.sin(p.plane)||rise>p.reach*scale||
      flat(stop.clone().sub(other.patch.point)).length()>spanLimit+Math.abs(other.width))continue
    const miss=flat(projected.sub(end.point))
    // Landing must arrest the divergent component. A patch can be
    // shifted by land() near an edge, so test the returned point.
    const reserve=Math.min((p.halfLength??p.radius)*scale-Math.abs(miss.dot(front)),
      p.radius*scale-Math.max(0,side*miss.dot(right)))
    if(reserve<0||miss.dot(right)*side < -gap)continue
    const load=planted.find(c=>c.id===p.id)?.weight??0
    const cost=dist+rise+span*load*.25+reach-reserve
    if(!best||cost<best.cost)best={i,end,duration,cost,strategy:'step',id:p.id,margin,reserve,tau,brake}
  }
  return best
}
