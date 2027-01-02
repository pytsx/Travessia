import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'

const vec=p=>new Vector3().copy(p)
const rot=p=>new Quaternion().copy(p.body.rotation())

// Plan in the moving shoulder frame. The projected lane can help aim a
// hand, but only the next solved load can start compressing that arm.
export function fallFeedback({groups,basis,guard,surfaces,gravity,dt,scale}){
  const arms=groups.palm.map(hand=>{
    const fore=hand.parent,upper=fore.parent
    const rest=hand.center.clone().sub(upper.a).applyQuaternion(basis.clone().invert()).normalize()
    const length=upper.length+fore.length+hand.length*.5
    return {hand,fore,upper,rest,length,aim:new Quaternion(),share:0,yield:0}
  })
  const head=groups.head?.[0],chest=groups.trunk[0]
  const rate=-Math.expm1(-dt/guard.latency)
  const ventral=new Vector3().fromArray(guard.direction)
  let direction=1,side=0,risk=0
  function reset(){
    direction=1;side=risk=0
    for(const a of arms){a.share=a.yield=0;a.aim.identity()}
  }
  function update(f,forward,right,landed){
    const velocity=vec((head??chest).body.linvel())
    const fall=velocity.clone().multiplyScalar(guard.rise)
      .add((head??chest).body.worldCom()).sub(f.center).setY(0)
    if(fall.lengthSq()>.01*scale*scale&&!landed){
      fall.normalize()
      direction=fall.dot(forward)
      side=fall.dot(right)
    }
    // A spin can invert the face relative to the original impact.
    // After the torso tips, gravity is a better witness than travel.
    const facing=ventral.clone().applyQuaternion(rot(chest))
    if(Math.abs(facing.y)>.5)direction=-facing.y
    const floor=head&&surfaces.sample(head.body.worldCom(),Math.min(10,1.4*scale),head.radius)
    const next=floor?(floor.gap-head.radius)+Math.min(0,velocity.y)*guard.latency:Infinity
    risk=clamp(1-next/(.42*scale),0,1)*clamp(direction*2,0,1)
    const inv=rot(chest).invert()
    for(const a of arms){
      const {hand,fore,upper,length}=a
      const load=(hand.normal+fore.normal)/(f.mass*gravity)
      a.yield+=rate*(clamp(load/.25,0,1)-a.yield)
      if(hand.loaded||fore.loaded||landed){
        a.share*=1-rate
        continue
      }
      const origin=upper.anchor.clone().applyQuaternion(rot(chest)).add(chest.body.translation())
      const lane=origin.clone().addScaledVector(velocity,guard.latency)
      lane.y=origin.y
      // Do not aim the inside hand through the moving ribcage when
      // the guard is rotating across the direction of approach.
      const outward=new Vector3(upper.sign,0,0).applyQuaternion(rot(chest))
      const travel=lane.clone().sub(origin).dot(outward)
      lane.addScaledVector(outward,Math.max(0,hand.radius-travel))
      lane.y=origin.y
      const hit=surfaces.sample(lane,Math.min(10,length*2),.10*scale)
      if(!hit||hit.normal.y<.55){a.share*=1-rate;continue}
      const target=vec(hit.point).addScaledVector(hit.normal,hand.radius).sub(origin)
      const closing=Math.max(0,-velocity.dot(hit.normal))
      const gap=Math.max(0,target.length()-length)
      const until=(Math.sqrt(closing*closing+2*gravity*gap)-closing)/gravity
      const recruitment=clamp(1-until/(guard.latency+guard.rise),0,1)
      a.aim.slerp(new Quaternion().setFromUnitVectors(a.rest,target.applyQuaternion(inv).normalize()),rate)
      a.share+=rate*(recruitment-a.share)
    }
  }
  function correct(p,m,goal,bend){
    if(p.role==='head')return m.axis.x?(direction>=0?-.38:.42):m.axis.z?clamp(side*.3,-.28,.28):0
    const arm=arms.find(a=>a.upper===p||a.fore===p)
    if(!arm)return goal
    if(arm.fore===p)return clamp(.15+.92*arm.yield+.20*bend,m.min,m.max)
    const q=arm.aim
    const component=(q.x*m.axis.x+q.y*m.axis.y+q.z*m.axis.z)*(q.w<0?-1:1)
    const angle=2*Math.asin(clamp(component,-1,1))
    const aim=goal+(clamp(angle,m.min,m.max)-goal)*arm.share
    return m.axis.z?p.sign*Math.max(.11,aim*p.sign):aim
  }
  return {update,correct,reset,get direction(){return direction},get side(){return side},get risk(){return risk},status:()=>({direction,side,risk,reach:arms.map(a=>a.share),yield:arms.map(a=>a.yield)})}
}
