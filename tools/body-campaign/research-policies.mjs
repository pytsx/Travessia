// Offline policies from #452. Never imported by the engine or game.
import {Vector3} from 'three'
import {momentum} from '../../engine/src/articulation/centroidal.js'

const up=new Vector3(0,1,0)
const pivot=p=>p.local.clone().applyQuaternion(p.body.rotation()).add(p.body.translation())
const axis=p=>p.axis.clone().applyQuaternion(p.parent.body.rotation())

// A loaded patch, not an inferred skin sample. Never average across a seam.
function support(f,foot){
  let best
  for(const row of f.reactions){
    if(row.id!==foot.s.id||!row.patch?.fixed||!(row.ns>0))continue
    if(!best||row.ns>best.ns)best=row
  }
  return best?.patch
}

function grips(n,mu){
  return n.y>0&&Math.hypot(n.x,n.z)<mu*n.y
}

// The same hip and knee motors perform the stride. The tip is never
// placed at the prediction. A second request must follow a real unloading
// and reloading of the preceding tip, not simply the end of its curve.
export function chooseBalanceStep(feet,reactions,capture,surfaces,scale,slope,landed){
  const loads=feet.map(p=>reactions.reduce((s,r)=>s+(r.id===p.s.id?r.ns:0),0))
  const total=loads[0]+loads[1]
  if(feet.length!==2||!(total>0))return null
  const candidates=feet.map((foot,i)=>{
    const other=feet[1-i]
    if(landed&&other!==landed)return null
    const hold=support({reactions},other)
    if(!hold||!grips(hold.normal,hold.friction)||hold.normal.y<slope)return null
    const knee=foot.parent,hip=knee.parent
    const start=new Vector3().copy(foot.body.translation())
    const dir=axis(hip).cross(new Vector3(0,-1,0)).normalize()
    const delta=capture.clone().sub(start).setY(0)
    const radius=foot.pad.radius*scale
    const span=hip.length+knee.length
    const distance=Math.max(-foot.pad.reach*scale,Math.min(foot.pad.reach*scale,dir.dot(delta)))
    if(Math.abs(distance)<radius||span<=radius)return null
    const stride=Math.max(-.31,Math.min(.31,Math.asin(Math.max(-1,Math.min(1,distance/span)))))
    const travel=dir.multiplyScalar(Math.sin(stride)*span)
    const reach=foot.pad.reach*scale, count=Math.ceil(travel.length()/radius)
    const origin=start.clone().setY(hold.point.y)
    let landing
    for(let j=1;j<=count;j++){
      const point=origin.clone().addScaledVector(travel,j/count)
      const hit=surfaces.sampleFootprint(point,reach,reach)
      if(!hit||hit.handle!==hold.handle||hit.normal.y<slope||!grips(hit.normal,hold.friction))return null
      const rise=hit.point.y-origin.y
      if(Math.abs(rise)>radius+knee.length*(1-Math.cos(.42*Math.sin(Math.PI*j/count))))return null
      landing=new Vector3().copy(hit.point)
    }
    if(!landing||landing.distanceTo(pivot(hip))>span+foot.length)return null
    const path=landing.clone().sub(hold.point).setY(0)
    if(path.length()<radius+other.pad.radius*scale)return null
    const error=capture.clone().sub(hold.point).setY(0)
    const t=Math.max(0,Math.min(1,error.dot(path)/path.lengthSq()))
    const miss=error.addScaledVector(path,-t).length()
    if(miss>=delta.length())return null
    const cost=Math.hypot(miss,radius*loads[i]/total,hold.tangent*18/60)
    return {tip:foot,knee,hip,stride,cost,unloaded:loads[i]===0}
  })
  const [a,b]=candidates
  if(!a&&!b||a?.cost===b?.cost)return null
  return !b||a&&a.cost<b.cost?a:b
}

// Choose the leg whose existing knee/ankle release can roll clear of
// the other shoe. The projection is a feasibility estimate only. Neither
// probe points nor the predicted capture point become solver contacts.
export function chooseRelease(f,feet,parts,surfaces,gravity,scale,split,probe){
  const patches=feet.map(p=>support(f,p))
  if(patches.some(p=>!p||!grips(p.normal,p.friction)))return null
  const h=f.center.y-f.base.pressure.y
  if(!(gravity>0&&h>0))return null
  const tau=Math.sqrt(h/gravity)
  const {angular}=momentum(parts,f.center,f.velocity,gravity)
  // Equivalent pivot displacement for orbital + spin momentum. The
  // real acceptance test still uses the unmodified measured margin.
  const capture=f.center.clone().addScaledVector(f.velocity,tau)
    .addScaledVector(angular.clone().cross(up),tau/(f.mass*h))
  const load=feet[0].normal+feet[1].normal
  function candidate(foot,i){
    const patch=patches[i],stance=patches[1-i],knee=foot.parent,hip=knee.parent
    const hinge=axis(knee),transverse=axis(hip)
    const angle=f.joints.find(j=>j.id===knee.s.id).angle
    const home=knee.rest+(split?knee.home:0)
    const opening=angle-Math.max(home,knee.s.joint.min)
    if(!(opening>0))return null
    const arm=pivot(foot).sub(pivot(knee))
    const reach=foot.pad.reach*scale,radius=foot.pad.radius*scale
    const travel=arm.clone().applyAxisAngle(hinge,-opening).sub(arm)
      .setY(0).clampLength(0,reach)
    const end=patch.point.clone().add(travel)
    // Probe the sweep in increments no longer than a sole radius. Check
    // the same material and reject a riser taller than the lifted ankle.
    let landing
    const count=Math.max(1,Math.ceil(travel.length()/radius))
    for(let j=1;j<=count;j++){
      const t=j/count
      const lift=arm.clone().applyAxisAngle(hinge,-opening*t).y-arm.y
      const hit=surfaces.sampleFootprint(patch.point.clone().lerp(end,t),reach,reach)
      if(!hit||hit.handle!==patch.handle||!grips(hit.normal,patch.friction)||
          hit.point.y-patch.point.y>Math.max(0,lift)+radius)return null
      landing=new Vector3().copy(hit.point)
    }
    if(landing.distanceTo(pivot(hip))>hip.length+knee.length+foot.length)return null
    const span=landing.clone().sub(stance.point).setY(0)
    const delta=capture.clone().sub(stance.point).setY(0)
    const u=span.lengthSq()?Math.max(0,Math.min(1,delta.dot(span)/span.lengthSq())):0
    const miss=Math.max(0,delta.addScaledVector(span,-u).length()-radius)
    // Distances in m: out-of-plane excursion bound of the knee arc,
    // pressure shift over a rolling sole, and drift of the retained foot.
    const leakage=arm.length()*opening*hinge.cross(transverse).length()
    const shift=radius*foot.normal/load
    const drift=tau*stance.tangent
    const cost=Math.hypot(leakage,miss,shift,drift)
    return {id:foot.s.id,landing,miss,leakage,shift,drift,cost}
  }
  const [a,b]=feet.map(candidate)
  probe?.read?.('release',{capture,angular,options:[a,b]})
  if(!a&&!b||a?.cost===b?.cost)return null
  return !b||a&&a.cost<b.cost?feet[0]:feet[1]
}
