import {Quaternion,Vector3} from 'three'
import {clamp} from '../physics.js'

const V=()=>new Vector3()
const neutral={angle:0,tone:1}

// Sagittal hinges cannot sidestep. Only spend a step inside the actual
// cone, and keep a contralateral reaction throughout sole selection.
export function balanceFeedback({groups,forward,side,surfaces,gravity,scale,weight,slope}){
  const feet=groups.sole
  const ankle=new Map(),stance=new Map(),roll=new Map()
  const neutralPitch=new Map(feet.map(p=>{
    const n=V().fromArray(p.pad.normal).transformDirection(p.bone.matrixWorld)
    return [p,Math.atan2(n.dot(forward),n.y)]
  }))
  const legs=new Map(feet.map(foot=>{
    const knee=foot.parent,hip=knee.parent
    const v=hip.b.clone().sub(hip.a)
    const down=foot.a.clone().sub(foot.center)
    return [foot,{pitch:Math.atan2(-v.dot(forward),-v.y),heel:down.y+foot.radius,offset:down.dot(forward)}]
  }))
  let swing,mode,pitch,lateral,remaining,grip
  function reset(){
    swing=null
    mode='balance'
    pitch=lateral=remaining=grip=0
    roll.clear()
    ankle.clear()
    stance.clear()
  }
  reset()
  function update(f,height,state){
    const pads=feet.filter(p=>p.loaded)
    const center=V()
    let load=0
    roll.clear()
    ankle.clear()
    grip=0
    for(const p of pads){
      const contact=f.loaded.get(p.s.id)
      center.add(p.body.translation())
      load+=contact.ns
      const n=contact.normal
      // Coulomb reserve after supporting the component down the slope.
      grip+=contact.ns*Math.max(0,contact.friction*n.y-Math.hypot(n.x,n.z))
    }
    if(load){
      center.divideScalar(pads.length)
      grip/=load
    }
    const time=Math.sqrt(Math.max(.05*scale,load?f.center.y-center.y:height)/gravity)
    const error=f.velocity.clone().setY(0).multiplyScalar(time)
    if(load)error.add(f.center).sub(center).setY(0)
    remaining=error.dot(forward)
    lateral=error.dot(side)
    const length=Math.min(...feet.map(p=>p.parent.length+p.parent.parent.length))
    const half=Math.min(...feet.map(p=>(p.pad.halfLength??p.pad.radius)*scale))
    const range=Math.min(.52*length,grip*gravity*time*time)
    // The supporting toe is behind the capture point during swing.
    // Test the reachable landing, never count it in the support polygon.
    const residual=swing?Math.abs(remaining-swing.target.clone().sub(center).dot(forward)):Math.abs(remaining)
    const other=feet.find(p=>!p.loaded)
    const gap=other&&pads.length?V().copy(other.body.translation()).sub(pads[0].body.translation()):null
    const near=gap&&gap.y<.16*scale&&gap.y>-.16*scale
    const predicted=f.center.clone().addScaledVector(f.velocity,time)
    const offsets=feet.map(p=>predicted.clone().sub(p.body.translation()).dot(side))
    const sideOverrun=Math.max(0,Math.min(...offsets),-Math.max(...offsets))
    if(!swing&&near&&f.tilt<.3){
      const foot=other,knee=foot.parent,hip=knee.parent
      const hit=surfaces.sample(foot.body.translation(),.26*scale,.1*scale)
      if(hit&&hit.normal.y>=slope){
        const extension=clamp(hit.gap-foot.radius,0,.14*scale)
        const bend=knee.rest
        const angle=Math.acos(clamp(Math.cos(bend)+extension*(hip.length+knee.length)/(hip.length*knee.length),-1,1))
        const release=Math.max(-(stance.get(knee)??0),clamp(bend-angle,0,.52))
        stance.set(hip,.5*release)
        stance.set(knee,-release)
        stance.set(foot,.5*release)
        const planted=pads[0],stanceKnee=planted.parent
        const compression=clamp(extension*3/scale,0,.20)
        stance.set(stanceKnee.parent,-.5*compression)
        stance.set(stanceKnee,compression)
        stance.set(planted,-.5*compression)
      }
    }
    if(pads.length===2&&!swing){
      const offset=(offsets[0]+offsets[1])*.5
      for(const foot of feet){
        const knee=foot.parent
        const flex=clamp(-foot.sign*offset/scale,-.16,.16)
        roll.set(foot,-flex*.5)
        roll.set(knee,flex)
        roll.set(knee.parent,-flex*.5)
      }
    }
    const falling=state==='falling'||f.tilt>.58||
      (load>0&&(residual>range+half||sideOverrun>.22*scale))||
      (!load&&f.velocity.y<-.32*scale&&f.tilt>.25)
    if(falling){mode='protect';swing=null;return true}
    if(!load)return false
    pitch=clamp(remaining/height,-.25,.25)
    if(swing){
      const {foot,origin,sign}=swing
      const moved=V().copy(foot.body.translation()).sub(origin)
      if(!foot.loaded)swing.free=true
      if(swing.free&&foot.loaded&&(moved.dot(forward)*sign>.18*swing.span||Math.abs(remaining)<half)){
        for(const link of [foot,foot.parent,foot.parent.parent]){
          const j=f.joints.find(j=>j.id===link.s.id)
          stance.set(link,j.angle-link.rest)
        }
        swing=null
      }else if(remaining*sign<0||!pads.some(p=>p!==foot))swing=null
      else if(moved.dot(forward)*sign>=swing.span*.64||Math.abs(remaining)<foot.pad.radius*scale)mode='plant'
    }
    if(!swing&&range>half&&f.margin<-.035*scale&&Math.abs(remaining)>half+.04*scale&&Math.abs(lateral)<.12*scale){
      const sign=Math.sign(remaining)
      const options=feet.filter(p=>pads.some(o=>o!==p))
      options.sort((a,b)=>a.normal-b.normal)
      for(const foot of options){
        const origin=V().copy(foot.body.translation())
        // Measure the landing from the supporting foot. A trailing
        // ankle must also cover the distance between the two shoes.
        const gap=center.clone().sub(origin).dot(forward)*sign
        const span=clamp(Math.abs(remaining)+gap+.5*half,.08*scale,range+Math.max(0,gap))
        const point=origin.clone().addScaledVector(forward,span*sign)
        const hit=surfaces.sample(point,.32*scale,.18*scale)
        if(!hit||hit.normal.y<slope||Math.abs(hit.point.y-center.y)>.15*scale)continue
        swing={foot,origin,span,sign,free:!foot.loaded,target:V().copy(hit.point),normal:V().copy(hit.normal)}
        mode='unload'
        break
      }
    }
    if(!swing)mode='balance'
    else if(swing.free&&mode==='unload')mode='swing'
    if(swing){
      const {foot,normal,target}=swing
      const knee=foot.parent,hip=knee.parent,leg=legs.get(foot)
      const body=hip.parent.body,pose=new Quaternion().copy(body.rotation())
      const socket=hip.anchor.clone().applyQuaternion(pose).add(body.translation())
      const up=V().set(0,1,0).applyQuaternion(pose)
      const lean=Math.atan2(up.dot(forward),up.y)
      const point=target.clone().addScaledVector(forward,leg.offset)
      point.y+=leg.heel+(mode==='plant'?0:.055*scale)
      const delta=point.sub(socket)
      const z=delta.dot(forward),h=-delta.y
      const a=hip.length,b=knee.length
      const bend=Math.acos(clamp((h*h+z*z-a*a-b*b)/(2*a*b),-1,1))
      swing.hip=Math.atan2(-z,h)-Math.atan2(b*Math.sin(bend),a+b*Math.cos(bend))-leg.pitch-lean
      swing.knee=bend-knee.rest
      swing.ankle=Math.atan2(normal.dot(forward),normal.y)-neutralPitch.get(foot)-lean-swing.hip-swing.knee
    }
    for(const p of pads){
      const hit=f.loaded.get(p.s.id)
      const half=(p.pad.halfLength??p.pad.radius)*scale
      const lever=clamp(remaining+f.velocity.dot(forward)*time,-half,half)
      const moment=lever*weight/pads.length + 640*clamp(remaining/height,-.18,.18)
      const pitchOfFloor=Math.atan2(hit.normal.dot(forward),hit.normal.y)-neutralPitch.get(p)
      ankle.set(p,clamp(pitchOfFloor+moment/640,-.32,.32))
    }
    return false
  }
  function drive(p,i){
    if(p.role==='trunk')return {angle:clamp(-pitch*.6,-.18,.18),tone:1.35}
    if(p.role==='shoulder'&&i===2)return {angle:p.sign*clamp(Math.abs(lateral)/scale*3,0,.45),tone:1}
    const foot=swing?.foot
    if(foot){
      const knee=foot.parent,hip=knee.parent
      if(p===hip)return {angle:swing.hip,tone:1.6}
      if(p===knee)return {angle:swing.knee,tone:1.4}
      if(p===foot)return {angle:swing.ankle,tone:1.25}
    }
    const home=(stance.get(p)??0)+(roll.get(p)??0)
    if(ankle.has(p))return {angle:home+ankle.get(p),tone:4}
    if(p.role==='knee'||p.role==='hip')return {angle:home,tone:3}
    return neutral
  }
  return {update,drive,reset,get stepping(){return !!swing},
    rebase(delta){swing?.origin.add(delta);swing?.target.add(delta)},
    status:()=>({mode,pitch,lateral,remaining,grip,step:swing?.foot.s.id})}
}
