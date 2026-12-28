// A short-horizon contact planner for a declared pair of alternating supports.
// The KCC remains the sole root trajectory. No clip or timed list of treads.
import { Vector3, Quaternion } from 'three'
import { captureStep } from './capture.js'
import { clamp } from '../physics.js'
const V=()=>new Vector3(), Q=()=>new Quaternion()
const up=V().set(0,1,0)
const ease=t=>t*t*(3-2*t)
const flat=v=>v.setY(0)
const pos=b=>b.getWorldPosition(V())

export function strideContacts(pads,surfaces){
  let feet,flight,transfer=0,turn=0
  let plants,phase
  function reset(resume=false){
    feet=flight=undefined
    phase=undefined
    transfer=turn=0
    plants=resume?pads.map(p=>p.local.clone().applyMatrix4(p.c.matrixWorld)):null
  }
  function sample(p,where,scale){
    const h=surfaces.sample(where,p.reach*scale)
    return h&&h.normal.y>=.64?h:null
  }
  // Require room for the entire plant. The lowest-cost candidate is the
  // closest patch on the same tread. Sample its plane, not a smoothed floor.
  function land(p,goal,forward,scale,across){
    const len=(p.halfLength??p.radius)*scale, stride=len/4
    const home=sample(p,goal,scale)
    if(!home)return null
    for(let j=0;j<=12;j++){
      const d=Math.ceil(j/2)*stride*(j%2?-1:1)
      const c=goal.clone().addScaledVector(forward,d)
      const h=j?sample(p,c,scale):home
      if(!h||h.handle!==home.handle)continue
      const n=V().copy(h.normal)
      const a=sample(p,c.addScaledVector(forward,len+stride/2),scale)
      const b=sample(p,c.addScaledVector(forward,-2*len-stride),scale)
      const same=v=>v&&Math.abs(n.dot(V().copy(v.point).sub(h.point)))<.008*scale
      if(!same(a)||!same(b))continue
      // A turning sole can straddle the nosing even when the toe and
      // heel centres are supported. Reject patches missing a corner.
      if(across&&[-1,1].some(end=>[-1,1].some(side=>!same(sample(p,V().copy(h.point)
        .addScaledVector(forward,len*end).addScaledVector(across,p.radius*scale*side),scale)))))continue
      return {point:V().copy(h.point),normal:n,handle:h.handle}
    }
    return null
  }
  function catchBalance(input){
    if(flight||!feet||transfer>0)return
    const offer=captureStep({feet,land,...input})
    if(offer?.strategy==='step'){
      turn=offer.i
      const f=feet[turn]
      const {end,duration}=offer
      end.dir=flat(V().set(0,0,1).applyQuaternion(input.rotation)).normalize()
      flight={t:0,duration,end,release:f.roll??0,catching:true}
    }
    return offer
  }
  function plan(move,rotation,scale,dt){
    const origin=move.origin
    const heading=flat(V().set(0,0,1).applyQuaternion(rotation)).normalize()
    const right=V().crossVectors(up,heading)
    if(!feet){
      const center=pos(pads[0].a).lerp(pos(pads[1].a),.5)
      feet=pads.map((p,i)=>{
        const hip=pos(p.a), ankle=pos(p.c), knee=pos(p.b)
        const sole=p.local.clone().applyMatrix4(p.c.matrixWorld)
        const width=V().subVectors(hip,center).dot(right)
        const lead=V().subVectors(sole,center).dot(heading)
        const span=hip.distanceTo(knee)+knee.distanceTo(ankle)
        const side=!move.coordinated?width+Math.sign(width)*p.radius*scale*.5:width
        const offset=clamp(lead,-p.radius*scale,p.radius*scale)
        const q=p.c.getWorldQuaternion(Q())
        const basis=Q().setFromUnitVectors(p.up.clone().applyQuaternion(q),up).multiply(q)
        const goal=origin.clone().addScaledVector(right,side).addScaledVector(heading,offset)
        const start=move.turnRate!==undefined&&plants&&sample(p,plants[i],scale)
        const patch=start?{point:V().copy(start.point),normal:V().copy(start.normal),handle:start.handle}
          :land(p,goal,heading,scale)
        return {p,side,width,offset,span,basis,home:heading,patch}
      })
      if(feet.some(f=>!f.patch)){reset();return null}
      turn=feet[0].offset<feet[1].offset?0:1
      if(move.turnRate!==undefined&&plants){
        const path=flat(V().subVectors(feet[1].patch.point,feet[0].patch.point))
        if(path.length()>feet[0].span*.4)turn=path.dot(heading)>0?0:1
      }
      plants=null
    }
    // The waiting pose can have a turned-out shoe. Keep its first
    // anchor exactly as sampled. Subsequent plants face along the shoe's
    // own longitudinal axis, changing yaw only during unloaded swing.
    if(move.coordinated)for(const foot of feet)if(!foot.aligned){
      foot.home=flat(foot.p.along.clone().applyQuaternion(foot.basis)).normalize()
      foot.aligned=true
      foot.side=foot.width
    }
    const speed=Math.hypot(move.x,move.z)
    const forward=speed>.02?V().set(move.x/speed,0,move.z/speed):heading
    const steering=move.turnRate!==undefined
    const closing=move.stopping
    const yaw=a=>Math.atan2(a.x,a.z)
    const twist=a=>steering?Math.acos(clamp((a.patch.dir??a.home).dot(heading),-1,1)):0
    let f=feet[turn]
    if(closing&&!flight&&speed<.12&&(!move.coordinated||Math.abs(move.turnRate??0)<.18)){
      const error=a=>flat(origin.clone().addScaledVector(right,a.side).addScaledVector(heading,a.offset).sub(a.patch.point)).length()
      if(error(f)<f.p.radius*scale*1.7&&twist(f)<.32&&(error(feet[1-turn])>error(f)||twist(feet[1-turn])>.32)){
        turn=1-turn
        f=feet[turn]
      }
    }
    if(move.preventive&&move.returning&&closing&&!flight&&transfer<=0){
      // After a lateral handoff the nominal trail foot may have to
      // cross the fixed shank to get home. Clear that lane first.
      const space=a=>{
        const fixed=feet.find(b=>b!==a)
        const ankle=origin.clone().addScaledVector(right,a.side).addScaledVector(heading,a.offset)
          .sub(a.p.local.clone().applyQuaternion(a.basis).multiplyScalar(scale))
        return Math.sign(a.side)*ankle.sub(pos(fixed.p.c)).dot(right)-(a.p.shank+fixed.p.shank)*scale
      }
      if(space(f)<0&&space(feet[1-turn])>=0){
        turn=1-turn
        f=feet[turn]
      }
    }
    const span=f.span
    // A step includes both the unloaded interval and the short exchange
    // between heels. Limit the angle swept under a planted foot as well
    // as stride length. A pivot uses shorter, more frequent steps.
    const rate=move.coordinated?Math.abs(move.turnRate):0
    const pace=Math.max(speed,move.cruise)
    const step=clamp(.54*Math.sqrt(span/Math.max(.1,pace)),.38,.63)/(1+.23*rate)
    const exchange=closing?.056:step*clamp(.29-.1*pace,.12,.25)
    const period=move.coordinated?step-exchange:clamp(.52*span/Math.max(.1,speed,move.cruise),.34,.46)
    // Predict the body frame at landing. Leave the loaded foot locked
    // to its world patch until it takes its own turn in the air.
    const pivoting=closing&&rate>.18
    const remaining=flight?Math.max(0,flight.duration-flight.t):period
    const horizon=pivoting?.32:remaining+(step-exchange)*.5
    const look=(move.turnRate??0)*(move.coordinated?horizon:closing?.27:period)
    const facing=heading.clone().applyAxisAngle(up,look)
    const side=right.clone().applyAxisAngle(up,look)
    const goal=origin.clone().addScaledVector(side,f.side)
    const patch=()=>steering?land(f.p,goal,facing,scale,side):land(f.p,goal,forward,scale)
    const travel=closing?speed*speed/(2*move.acceleration):speed*(period+.26)
    if(move.coordinated){
      // Centre the ANKLE at mid-stance. Integrate the turn over the
      // approach arc. A straight extrapolation cuts across the inside leg.
      const sole=f.p.local.clone().applyQuaternion(f.basis).applyAxisAngle(up,yaw(facing)-yaw(f.home)).multiplyScalar(scale)
      const ramp=clamp((move.cruise-speed)/move.acceleration,0,horizon)
      const advance=closing?travel:move.cruise*horizon-(move.cruise-speed)*ramp*.5
      const chord=look?Math.sin(look*.5)/(look*.5):1
      if(!closing||pivoting)goal.add(flat(sole)).addScaledVector(forward.clone().applyAxisAngle(up,look*.5),advance*chord)
      else goal.addScaledVector(heading,f.offset).addScaledVector(forward,travel)
    }else goal.addScaledVector(forward.clone().applyAxisAngle(up,look*.5),travel).addScaledVector(facing,closing?f.offset:0)
    if(move.coordinated&&(!closing||pivoting)){
      if(!closing)goal.addScaledVector(side,move.drift.dot(side)*.32)
      const other=feet[1-turn],fixed=other.patch
      const anchor=fixed.point.clone().sub(other.p.local.clone().applyQuaternion(other.basis)
        .applyAxisAngle(up,yaw(fixed.dir??other.home)-yaw(other.home)).multiplyScalar(scale))
      const landing=right.clone().applyAxisAngle(up,move.turnRate*(pivoting?.24:remaining+exchange))
      const ankle=goal.clone().sub(f.p.local.clone().applyQuaternion(f.basis)
        .applyAxisAngle(up,yaw(facing)-yaw(f.home)).multiplyScalar(scale))
      const sign=Math.sign(f.side)
      const required=(f.p.shank+other.p.shank)*scale
      const gap=sign*ankle.sub(anchor).dot(landing)
      if(gap<required)goal.addScaledVector(landing,sign*(required-gap))
    }
    const err=flat(goal.clone().sub(f.patch.point)).length()
    if(!flight&&transfer<=0&&((!closing&&speed>.12)||(closing&&(err>f.p.radius*scale*1.7||twist(f)>.32)))){
      // Predict cruising speed during acceleration and choose the next
      // full support patch before toe-off.
      if(!closing&&!move.coordinated)goal.addScaledVector(forward,(move.cruise-speed)*period*1.22)
      const end=patch()
      if(end){
        const dist=flat(end.point.clone().sub(f.patch.point)).length()
        if(dist>f.p.radius*scale||twist(f)>.32){
          if(steering)end.dir=facing
          const duration=pivoting?.24:closing?clamp(Math.sqrt(dist/span)*.46,.23,.48):period
          flight={t:0,duration,end,release:f.roll??0}
        }
      }
    }
    if(transfer>0)transfer=Math.max(0,transfer-dt)
    let swing=null,touched=false
    if(flight){
      if(!flight.catching&&closing&&!flight.braking&&!pivoting){
        flight.braking=true
        const stop=patch()
        if(stop){
          flight.brakeStart=flight.t
          flight.stop=stop
        }
      }
      const start=f.patch, {end,duration}=flight
      // Aim a released foot at the new arc after a reversal. Stop
      // tracking before heel strike and never drag a loaded ankle.
      if(!flight.catching&&move.coordinated&&!closing&&!flight.braking&&flight.t<duration*.78){
        const update=patch()
        if(update&&update.handle===end.handle){
          const gain=1-Math.exp(-dt*22)
          end.point.lerp(update.point,gain)
          end.dir.lerp(facing,gain).normalize()
        }
      }
      const t=Math.min(1,(flight.t+=dt)/duration)
      // Clear the higher plane before traversing its edge. Touch down
      // vertically, with zero approach velocity at both boundaries.
      const u=ease(t)
      if(steering)phase=((turn===0?.5:0)+.5*(exchange+Math.min(flight.t,duration))/(duration+exchange))%1
      if(flight.stop&&flight.brakeStart/duration<.7){
        flight.before??=end.point.clone()
        const part=(flight.t-flight.brakeStart)/(duration-flight.brakeStart)
        end.point.lerpVectors(flight.before,flight.stop.point,ease(Math.min(1,part)))
        end.handle=flight.stop.handle
        end.normal.copy(flight.stop.normal)
      }
      const pt=start.point.clone().lerp(end.point,u)
      if(steering&&closing&&(!move.coordinated||flight.stop))end.dir=facing
      const ascent=end.point.y-start.point.y
      // Find the first edge crossed by the toe. Complete ascent before
      // crossing that edge even if the preceding plant was close to it.
      if(ascent>.01*scale && !flight.edge){
        const startToe=start.point.clone().addScaledVector(forward,(f.p.halfLength??f.p.radius)*scale)
        const delta=end.point.clone().sub(start.point).setY(0)
        let lo=0,hi=1
        for(let i=0;i<6;i++){
          const t=(lo+hi)/2
          const hit=sample(f.p,startToe.clone().addScaledVector(delta,ease(t)),scale)
          if(hit&&hit.point.y>start.point.y+.01*scale)hi=t
          else lo=t
        }
        flight.edge=Math.min(.44,Math.max(.26,lo))
      }
      // On descent the trailing edge, not the centre, must pass
      // the riser before the shoe can lower to the next tread.
      if(steering&&ascent<-.01*scale&&flight.drop==null){
        const heel=start.point.clone().addScaledVector(forward,-(f.p.halfLength??f.p.radius)*scale)
        const delta=end.point.clone().sub(start.point).setY(0)
        let lo=0,hi=1
        for(let i=0;i<6;i++){
          const u=(lo+hi)/2
          const hit=sample(f.p,heel.clone().addScaledVector(delta,ease(u)),scale)
          if(hit&&hit.point.y>end.point.y+.01*scale)lo=u
          else hi=u
        }
        flight.drop=clamp(hi,.6,.84)
      }
      const drop=flight.drop??.6
      const climb=ascent>0?ease(Math.min(1,t/(flight.edge??.38))):ease(Math.max(0,(t-drop)/(1-drop)))
      const clearance=(f.p.radius*scale+Math.abs(ascent)*.22)*Math.sin(Math.PI*t)**2
      if(flight.edge<.30){
        const wait=(.30-flight.edge)+.115
        pt.lerpVectors(start.point,end.point,ease(clamp((t-wait)/(1-wait),0,1)))
      }
      pt.y=start.point.y+ascent*climb+clearance
      swing={point:pt,normal:start.normal.clone().lerp(end.normal,u).normalize(),handle:end.handle}
      if(steering){
        const initial=start.dir??f.home
        const angle=yaw(end.dir)-yaw(initial)
        swing.dir=initial.clone().applyAxisAngle(up,Math.atan2(Math.sin(angle),Math.cos(angle))*u)
      }
      if(t>=1){
        touched=true
        f.patch=end
        swing=null
        flight=null
        turn=1-turn
        transfer=move.coordinated?exchange:Math.min(.075,period*.12)
      }
    }
    if(steering&&!swing&&phase!==undefined){
      phase=(turn===0?.5:0)+.5*clamp((exchange-transfer)/step,0,1)
    }
    const targets=feet.map(foot=>{
      const {p,basis,patch}=foot
      const free=foot===f&&swing
      const {point,normal,handle,dir}=free||patch
      const orientation=Q().setFromUnitVectors(up,normal).multiply(basis)
      if(dir)orientation.multiplyQuaternions(Q().setFromUnitVectors(up,normal),
        Q().setFromAxisAngle(up,yaw(dir)-yaw(foot.home)).multiply(basis))
      const behind=origin.clone().sub(point).dot(heading)/foot.span
      // Rock around the forefoot as the hip passes over the support.
      const push=closing?0:ease(clamp((behind-(move.coordinated?.13:.20))/(move.coordinated?.32:.36),0,1))
      let roll=free?flight.release*(1-ease(Math.min(1,flight.t/flight.duration*2))):push*.60
      if(move.coordinated&&p.heel){
        const lead=clamp((-behind-.19)/.17,0,1)
        const approach=free?ease(clamp((flight.t/flight.duration-.55)/.35,0,1)):1
        const heel=.20*ease(lead)*approach*clamp(forward.dot(heading)*speed/scale,0,1)
        roll=clamp(roll-heel,(foot.roll??0)-dt*7,(foot.roll??0)+dt*7)
      }
      foot.roll=roll
      // Use the loaded shoe's own forward axis. Project the witness as
      // well as the lever onto the plane (the toe is higher uphill).
      const axis=steering?p.along.clone().applyQuaternion(orientation):heading.clone()
      axis.projectOnPlane(normal).normalize()
      let arm=p.halfLength??p.radius
      if(steering&&p.rocker){
        const curve=roll<0?p.heel:p.rocker
        const k=clamp(Math.abs(roll)/.05,1,curve.length-1),i=Math.min(curve.length-2,Math.floor(k))
        arm=(roll<0?-1:1)*(curve[i]+(curve[i+1]-curve[i])*(k-i))
      }
      const pivot=axis.clone().multiplyScalar(arm*scale)
      const pitch=Q().setFromAxisAngle(steering?V().crossVectors(normal,axis):right,roll)
      orientation.premultiply(pitch)
      const target=point.clone().addScaledVector(normal,.001*scale)
        .add(pivot).sub(pivot.applyQuaternion(pitch)).sub(p.local.clone().applyQuaternion(orientation).multiplyScalar(scale))
      if(touched&&foot===f)p.lock=null
      if(move.coordinated&&p.lock){
        const gain=free?1-ease(flight.t/flight.duration):1
        target.addScaledVector(p.lock.trim,gain)
      }
      const edgeHit=!free&&Math.abs(roll)>.015
      const contact=edgeHit?point.clone().addScaledVector(steering?axis:heading,arm*scale):point
      return {p,point:contact,edgeHit,normal,handle,radius:p.radius*scale,target,orientation,load:free?0:1}
    })
    if(move.coordinated&&swing){
      const moving=targets[turn],locked=targets[1-turn]
      if(flight.end.point.y<f.patch.point.y){
        // Start the descent while the swing sole is still clearing the
        // edge. Bound remaining COM travel by the existing mount rate.
        const left=flight.duration-flight.t
        const lead=Math.min(.55*f.span,speed*step*.5)
        const rise=Math.sqrt(f.span*f.span-lead*lead)
        moving.ceiling=flight.end.point.y-f.p.local.dot(f.p.up)*scale+rise+left*.8*scale
      }
      const delta=moving.target.clone().sub(locked.target)
      // The swept pair must stay on its anatomical sides when the
      // shanks pass abreast. Never move an already loaded plant.
      const sign=Math.sign(f.side)
      const gap=sign*delta.dot(right)
      const diameter=(f.p.shank+locked.p.shank)*scale
      const passage=1-ease(clamp((Math.abs(delta.dot(heading))-diameter)/(f.span*.55),0,1))
      const required=diameter*passage
      if(gap<required){
        const t=flight.t/flight.duration
        const correction=(required-gap)*sign*ease(Math.min(1,5*t,5*(1-t)))
        moving.target.addScaledVector(right,correction)
        moving.point.addScaledVector(right,correction)
      }
    }
    return targets
  }
  return {plan,reset,catchBalance,get phase(){return phase}}
}
