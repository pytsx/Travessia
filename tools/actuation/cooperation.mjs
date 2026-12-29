// Historical ablations. No normal game imports this module.
import {motorObserver} from '../../engine/src/articulation/motor-observer.js'
import {Quaternion,Vector3} from 'three'
import {clamp} from '../../engine/src/physics.js'
import {reach} from '../../engine/src/articulation/arm-reach.js'
import {coordinate} from '../../engine/src/articulation/recruitment.js'
import {momentum} from '../../engine/src/articulation/centroidal.js'

const V=()=>new Vector3(),Q=()=>new Quaternion()
const vec=p=>V().copy(p)
const rotation=p=>Q().copy(p.body.rotation())
const pivot=p=>p.local.clone().applyQuaternion(rotation(p)).add(p.body.translation())

// Estimate a reduced inertia about the pivot. Axial projection + parallel
// axis is a local proxy, not the articulated inverse mass matrix.
function leverInertia(p,m){
  const axis=m.axis.clone().applyQuaternion(rotation(p.parent))
  const anchor=pivot(p)
  function inertia({body}){
    const basis=Q().copy(body.rotation()).multiply(Q().copy(body.principalInertiaLocalFrame()))
    const u=axis.clone().applyQuaternion(basis.invert())
    const offset=vec(body.worldCom()).sub(anchor).cross(axis)
    return u.dot(u.clone().multiply(body.principalInertia()))+body.mass()*offset.lengthSq()
  }
  return 1/(1/inertia(p)+1/inertia(p.parent))
}

export function motorStudy({mode='observe',record}={}){
  if(mode==='observe')return motorObserver({record})
  if(!['reach','catch','recruit','adaptive','muscle','reserve','confirmed'].includes(mode))throw Error('Unknown motor study')
  return motorObserver({record,variant(r,parts,basis,dt,g,surfaces){
    if(!r.recovery?.contactTransfer)throw Error('Protective anatomy required')
    let urgency=null
    const useReach=mode!=='observe'&&mode!=='recruit'
    const reserve=mode==='reserve'||mode==='confirmed'
    let confirm=false
    const useSpring=mode==='recruit'||mode==='muscle'
    const right=V().crossVectors(vec({x:0,y:1,z:0}),V().fromArray(r.protection?.direction??[0,0,1]).applyQuaternion(basis))
    const feet=parts.filter(p=>p.pad)
    const zero=V(), spin=V()
    function predict(frame){
      if(!frame||!feet.length)return 0
      const {center,velocity,mass}=frame
      const bottom=feet.reduce((a,p)=>Math.min(a,p.body.worldCom().y-p.radius),Infinity)
      const h=Math.max(.001,center.y-bottom)
      const {angular}=momentum(parts,center,velocity,g)
      // Angular momentum about the CM contributes to the speed of a
      // linear inverted pendulum about the stance. No contact force added.
      spin.copy(angular).cross(vec({x:0,y:1,z:0})).divideScalar(mass*h)
      const capture=zero.copy(velocity).add(spin).multiplyScalar(Math.sqrt(h/g)).add(center).dot(right)
      const lateral=feet.map(p=>vec(p.body.worldCom()).dot(right))
      const radius=Math.max(...feet.map(p=>p.pad.radius))
      const d=Math.max(Math.min(...lateral)-capture,capture-Math.max(...lateral))
      if(reserve){
        // Lateral counterbalance needs a pair of actual foot reactions.
        // Once the predicted mass is over the outside half of a pad,
        // recruit the arms while it can still roll on the stance.
        // Beyond the outer boundary, prioritize a short terminal catch.
        if(!feet.every(p=>p.normal>0)||d<=0)return null
        return d<radius?1:0
      }
      return clamp(d/radius,0,1)
    }
    const rate=-Math.expm1(-dt/(r.protection?.latency??dt))
    return {
      experimental:useReach,
      prepare(frame,stage){
        if(stage!=='protect'){urgency=null;confirm=false}
        else if(urgency===null){
          urgency=predict(frame)??-1
          // A delayed response has time to distinguish an isolated strike
          // against the ground from continued loading. Cancel a stale plan.
          confirm=mode==='confirmed'&&urgency===0
        }else if(confirm){
          confirm=false
          if(!feet.every(p=>p.normal>0))urgency=-1
        }
        if(!useReach||urgency===-1)return
        const head=parts.find(p=>p.role==='head')
        for(const palm of parts)if(palm.role==='palm'){
          const elbow=palm.parent,arm=elbow.parent
          const active=head&&stage==='protect'&&!palm.normal&&!elbow.normal
          const seek=active?reach(arm,palm,head,surfaces,g,basis,r.protection.rise):null
          if(seek)arm.seek=seek
          // A time of flight is only a prediction. Keep arms available for
          // balance while there is still time to recruit a normal response.
          const horizon=r.protection.latency+r.protection.rise
          const early=mode==='reach'?1:mode==='catch'?0:urgency
          const delayed=seek?clamp(1-seek.time/horizon,0,1):0
          const desired=seek?early*seek.urgency+(1-early)*delayed:0
          // Hand and forearm load immediately veto a free-space reach.
          arm.share=active?(arm.share??0)*(1-rate)+rate*desired:0
        }
      },
      issue(p,m,aim,angle,stage){
        if(useReach&&p.seek&&p.share>0){
          const desired=coordinate(p.seek.rotation,m.axis)
          aim+=p.share*(clamp(desired,m.min,m.max)-aim)
          angle=coordinate(rotation(p.parent).invert().multiply(rotation(p)),m.axis)
        }
        const act=useSpring&&stage==='protect'&&p.role==='shoulder'
        return {aim,angle,act,urgency,reflected:act?leverInertia(p,m):null}
      }
    }
  }})
}
