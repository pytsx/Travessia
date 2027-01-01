import {Vector3} from 'three'
import {clamp} from '../physics.js'

const V=()=>new Vector3()
const neutral={angle:0,tone:1}

// Sagittal hinges cannot sidestep. Only spend a step inside the actual
// cone, and keep a contralateral reaction throughout sole selection.
export function balanceFeedback({groups,forward,side,surfaces,gravity,scale,weight,slope}){
  const feet=groups.sole
  const ankle=new Map(),stance=new Map()
  let swing,mode,pitch,lateral,remaining,grip
  function reset(){
    swing=null
    mode='balance'
    pitch=lateral=remaining=grip=0
    ankle.clear()
    stance.clear()
  }
  reset()
  function update(f,height,state){
    const pads=feet.filter(p=>p.loaded)
    const center=V()
    let load=0
    ankle.clear()
    grip=0
    for(const p of pads){
      const contact=f.loaded.get(p.s.id)
      center.addScaledVector(p.body.translation(),contact.ns)
      load+=contact.ns
      const n=contact.normal
      // Coulomb reserve after supporting the component down the slope.
      grip+=contact.ns*Math.max(0,contact.friction*n.y-Math.hypot(n.x,n.z))
    }
    if(load){
      center.divideScalar(load)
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
    const residual=swing?Math.abs(remaining-swing.sign*swing.span):Math.abs(remaining)
    const falling=state==='falling'||f.tilt>.58||
      (load>0&&(residual>range+half||Math.abs(lateral)>(swing ? .32:.22)*scale))||
      (!load&&f.velocity.y<-.32*scale&&f.tilt>.25)
    if(falling){mode='protect';swing=null;return true}
    if(!load)return false
    pitch=clamp(remaining/height,-.25,.25)
    if(swing){
      const {foot,origin,sign}=swing
      const moved=V().copy(foot.body.translation()).sub(origin)
      if(!foot.loaded)swing.free=true
      if(swing.free&&foot.loaded){
        for(const link of [foot,foot.parent,foot.parent.parent]){
          const j=f.joints.find(j=>j.id===link.s.id)
          stance.set(link,j.angle-link.rest)
        }
        swing=null
      }else if(remaining*sign<0||!pads.some(p=>p!==foot))swing=null
      else if(moved.dot(forward)*sign>=swing.span*.6||Math.abs(remaining)<foot.pad.radius*scale)mode='plant'
    }
    if(!swing&&range>half&&f.margin<-.035*scale&&Math.abs(remaining)>half+.055*scale&&Math.abs(lateral)<.12*scale){
      const sign=Math.sign(remaining)
      const options=feet.filter(p=>pads.some(o=>o!==p))
      options.sort((a,b)=>a.normal-b.normal)
      for(const foot of options){
        const origin=V().copy(foot.body.translation())
        const span=clamp(Math.abs(remaining)+half,.08*scale,range)
        const point=origin.clone().addScaledVector(forward,span*sign)
        const hit=surfaces.sample(point,.32*scale,.18*scale)
        if(!hit||hit.normal.y<slope||Math.abs(hit.point.y-center.y)>.15*scale)continue
        swing={foot,origin,span,sign,free:!foot.loaded,lift:Math.max(0,hit.point.y-center.y)}
        mode='unload'
        break
      }
    }
    if(!swing)mode='balance'
    else if(swing.free&&mode==='unload')mode='swing'
    for(const p of pads){
      const hit=f.loaded.get(p.s.id)
      const half=(p.pad.halfLength??p.pad.radius)*scale
      const lever=clamp(remaining,-half,half)
      const moment=lever*weight*hit.ns/load
      const pitchOfFloor=Math.atan2(hit.normal.dot(forward),hit.normal.y)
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
      const reach=swing.span*swing.sign/(hip.length+knee.length)
      const bend=mode==='plant'?0:clamp(Math.sqrt((swing.lift+.024*scale)*4/(hip.length+knee.length)),0,.85)
      if(p===hip)return {angle:-reach-bend*.5,tone:1.6}
      if(p===knee)return {angle:bend,tone:1.4}
      if(p===foot)return {angle:reach-bend*.5,tone:1.25}
    }
    const home=stance.get(p)??0
    if(ankle.has(p))return {angle:home+ankle.get(p),tone:4}
    if(p.role==='knee'||p.role==='hip')return {angle:home,tone:3}
    return neutral
  }
  return {update,drive,reset,get stepping(){return !!swing},
    rebase(delta){swing?.origin.add(delta)},
    status:()=>({mode,pitch,lateral,remaining,grip,step:swing?.foot.s.id})}
}
