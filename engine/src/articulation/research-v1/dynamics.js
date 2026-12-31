import {motorAdapter} from './motor-policy.js'
import { reactionPatch, loadedSole, soleReaction, solePressure } from './reaction.js'
import { armReach } from './arm-reach.js'
import { supportSensor } from './support-sensor.js'
import { contactResponse } from './response.js'
import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { clamp } from '../../physics.js'
import { validateBody } from './recipe.js'
import { segmentFrame, supportBase } from './support.js'
import { sphericalDrives, driveAxis } from '../motors.js'
import { captureNativeRigidBody, restoreNativeRigidBody, rigidSupportFootprint, terrainFootprintKeys } from '../../rigid-residency.js'
import { surfaceQueries } from '../surface.js'
import {createFluidSegment,prepareFluidBatch,ArticulatedFluidStepFault} from '../fluid.js'
import {createAquaticRecoveryEligibility} from '../aquatic-recovery.js'

const V=()=>new Vector3(), Q=()=>new Quaternion()
const vec=a=>V().fromArray(a)
const up=V().set(0,1,0)
const valid=p=>[p?.x,p?.y,p?.z].every(v=>Number.isFinite(v)&&Math.abs(v)<1e5)
const rotation=b=>Q().copy(b.rotation())
const position=b=>V().copy(b.translation())
const relative=(a,b)=>a.invert().multiply(b)
const twist=(q,axis)=> {
  const t=2*Math.atan2(q.x*axis.x+q.y*axis.y+q.z*axis.z,q.w)
  return Math.atan2(Math.sin(t),Math.cos(t))
}

// One pool per host. No private World, timers, integration or impact solver.
// Rapier handles adjacency via joint flags, explicit exclusions via hooks.
export function bodyPool(world, capacity, ready, jointLimit=115, fluid) {
  const leases=new Set(), members=new Map(), rigs=new Set(), identities=new Map(),fluidParts=new Set()
  let lastFluidTime=-Infinity
  const surfaces=surfaceQueries(world,ready,id=>members.has(id))
  const hooks={
    filterContactPair(a,b) {
      const x=members.get(a),y=members.get(b)
      return x && y && x.owner===y.owner && x.exclude.has(y.s.id)
        ? null : R.SolverFlags.COMPUTE_IMPULSE
    },
    filterIntersectionPair(){return true},
  }
  function attach({rig,recipe,id,velocity={x:0,y:0,z:0},locked=false,predictContacts=false,loadShapes,fluidProfile,aquaticRecovery=false,auditSupport=false,adaptiveReach=false,motorPolicy,internalOnly=false,observeBody}) {
    if (locked || rigs.has(rig) || !valid(velocity)) throw Error('Invalid body lease')
    if(id!==undefined && (!Number.isSafeInteger(id)||id<1||identities.has(id)))throw Error('Invalid body identity')
    const r=validateBody(structuredClone(recipe),rig)
    // A fluid-enabled lease needs an explicit calibrated volume for every
    // segment. No proxy-volume summation or magic/game-specific default.
    const calibrated=fluidProfile===undefined?null:structuredClone(fluidProfile)
    const profile=calibrated?.segments??null
    if(fluidProfile!==undefined&&(!fluid||!calibrated||Object.getPrototypeOf(calibrated)!==Object.prototype||
      Object.keys(calibrated).length!==3||calibrated.version!==1||!Number.isFinite(calibrated.scale)||calibrated.scale<=0||
      !profile||Object.getPrototypeOf(profile)!==Object.prototype||Object.keys(profile).length!==r.segments.length||r.segments.some(s=>{
        const p=profile[s.id];return !p||Object.getPrototypeOf(p)!==Object.prototype||Object.keys(p).length!==2||
          !Number.isFinite(p.displacedVolume)||p.displacedVolume<=0||!Number.isFinite(p.dragCoefficient)||p.dragCoefficient<0||p.dragCoefficient>3
      })))throw RangeError('Invalid articulated fluid profile')
    if(typeof aquaticRecovery!=='boolean'||aquaticRecovery&&(!profile||!r.recovery?.contactTransfer))
      throw RangeError('Aquatic recovery requires opt-in fluid and native loaded-response witness')
    const aquaticGate=aquaticRecovery?createAquaticRecoveryEligibility():null
    if (members.size+r.segments.length>capacity ||
        members.size-leases.size+r.segments.length-1>jointLimit) throw RangeError('Body pool capacity')
    rig.root.updateWorldMatrix(true,true)
    const basis=rig.root.getWorldQuaternion(Q()), inv=basis.clone().invert()
    const scale=rig.root.getWorldScale(V()).y
    if(calibrated){
      const nativeScale=rig.root.getWorldScale(V())
      if([nativeScale.x,nativeScale.y,nativeScale.z].some(s=>Math.abs(s-calibrated.scale)>1e-6*calibrated.scale))
        throw RangeError('Articulated fluid calibration scale mismatch')
    }
    const parts=[], byId=new Map(), byBone=new Map()
    const pads=new Map(r.supports.map(p=>[p.bones[2],p]))
    const origin=rig.bones[r.root].getWorldPosition(V())
    let live=true, state='balancing', phase=0, stable=0, missed=0, frame=null, step=null
    const check=()=>{if(!live)throw Error('Released body')}
    function release() {
      if(!live)return
      live=false
      for(const p of parts) {
        fluidParts.delete(p)
        if(p.collider)members.delete(p.collider.handle)
        world.removeRigidBody(p.body)
      }
      if(id!==undefined)identities.delete(id)
      rigs.delete(rig)
      leases.delete(api)
    }
    function build(s) {
      const {a,b,center,bone}=segmentFrame(rig,s)
      const length=a.distanceTo(b), pad=pads.get(s.from)
      if(!valid(center)||length<1e-5||!(scale>0))throw RangeError('Degenerate segment '+s.id)
      // Use the same inner skin capsules as #258 on load-bearing chains.
      // A capsule trimmed by its radius misses both ends near a bent knee.
      const fit=loadShapes?.get(s.from)
      const radius=Math.max(s.radius,fit?.radius??0)*scale
      const half=fit?length*(.5-fit.trim):length/2-radius
      const axis=V().subVectors(b,a).normalize().applyQuaternion(inv)
      const orientation=Q().setFromUnitVectors(up,axis)
      const desc=s.shape==='ball'||length<=2*radius ? R.ColliderDesc.ball(radius)
        : R.ColliderDesc.capsule(half,radius).setRotation(orientation)
      if(pad) {
        // The distal collision sphere is tangent at the declared sole.
        center.copy(vec(pad.point).applyMatrix4(bone.matrixWorld))
          .addScaledVector(vec(pad.normal).transformDirection(bone.matrixWorld),radius)
      }
      // A sole needs a finite pressure patch. A ball under a loaded
      // ankle permits rolling even with static friction.
      let soleRotation
      if(pad){
        const normal=vec(pad.normal).transformDirection(bone.matrixWorld).applyQuaternion(inv)
        soleRotation=Q().setFromUnitVectors(up,normal)
        if(r.recovery?.contactTransfer){
          // A normal alone loses the toe-out angle of the original foot.
          const direction=V().subVectors(b,a).applyQuaternion(inv).projectOnPlane(normal).normalize()
          const local=direction.applyQuaternion(soleRotation.clone().invert())
          soleRotation.multiply(Q().setFromAxisAngle(up,Math.atan2(local.x,local.z)))
        }
      }
      const shape=pad?R.ColliderDesc.cuboid(pad.radius*scale,radius,(pad.halfLength??pad.radius*1.65)*scale)
        .setRotation(soleRotation):desc
      shape.setFriction(s.friction).setRestitution(0).setCollisionGroups((2<<16)|3)
        .setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
      if(s.inertia)shape.setMassProperties(s.mass,vec(s.com),vec(s.inertia),Q())
      else shape.setMass(s.mass)
      const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(center.x,center.y,center.z).setRotation(basis)
        .setLinvel(velocity.x,velocity.y,velocity.z).setAngularDamping(s.damping).setAdditionalSolverIterations(6)
        .setLinearDamping(.32).setCcdEnabled(true))
      if(predictContacts)body.setSoftCcdPrediction(Math.min(.1*scale,radius))
      const p={owner:parts,body,s,bone,pad,center,a,b,exclude:new Set(),
        radius, length, half, orientation,
        local:V().subVectors(a,center).applyQuaternion(inv),
        bind:inv.clone().multiply(bone.getWorldQuaternion(Q()))}
      parts.push(p)
      p.collider=world.createCollider(shape,body)
      p.mass=body.mass()
      p.solved=Q()
      if(profile){p.fluid=createFluidSegment({body,collider:p.collider,...profile[s.id],step:world.timestep,gravity:Math.abs(world.gravity.y)});p.leaseId=id;fluidParts.add(p)}
      members.set(p.collider.handle,p)
      byId.set(s.id,p)
      byBone.set(s.from,p)
      if (!s.parent)return
      const parent=p.parent=byId.get(s.parent)
      const j=s.joint
      p.axis=vec(j.axis)
      if(pad && r.recovery?.contactTransfer){
        // Hinge perpendicular to the shank and the foot at acquisition.
        const hinge=V().subVectors(parent.a,a).cross(V().subVectors(b,a)).applyQuaternion(inv)
        if(hinge.lengthSq()>1e-6)p.axis.copy(hinge.normalize().multiplyScalar(hinge.dot(p.axis)<0?-1:1))
      }
      // Open toward the limb's own side under flexion. Use only part
      // of the authored plane cone, leaving the knee its own hinge.
      const hip=fit&&r.supports.find(d=>d.bones[0]===s.from)
      if(hip&&!j.swing){
        const sign=Math.sign(V().subVectors(a,origin).applyQuaternion(inv).dot(p.axis))
        p.axis.applyAxisAngle(up,sign*hip.plane*.25)
      }
      // A two-link flexion joint starts at its measured bend, not at
      // artificial zero. Its hinge is perpendicular to the sampled plane.
      const chain=r.supports.find(d=>d.bones[1]===s.from)
      p.rest=0
      if(chain){
        const upper=V().subVectors(a,parent.a).normalize(),lower=V().subVectors(b,a).normalize()
        p.rest=upper.angleTo(lower)
        const hinge=V().crossVectors(upper,lower)
        if(hinge.lengthSq()>1e-6)p.axis.copy(hinge.normalize().applyQuaternion(inv))
      }
      p.anchor=V().subVectors(a,parent.center).applyQuaternion(inv)
      const descriptor=j.swing?R.JointData.spherical(p.anchor,p.local):R.JointData.revolute(p.anchor,p.local,p.axis)
      p.joint=world.createImpulseJoint(descriptor,parent.body,body,true)
      p.joint.setContactsEnabled(false)
      if(j.swing)p.axes=sphericalDrives(world,p.joint,j)
      else {
        p.joint.setLimits(j.min-p.rest,j.max-p.rest)
        p.joint.configureMotorModel(R.MotorModel.ForceBased)
        p.min=j.min-p.rest
        p.max=j.max-p.rest
        p.configureMotor=(t,v,k,d)=>p.joint.configureMotor(t,v,k,d)
      }
      p.effort=0
      p.target=0
    }
    let rising=0, floorY=0, height=0, boosted=false, prone, revision=0
    function clearance(){
      // The COM can still be over a riser while both feet are on
      // another tread. Test the entire swept envelope at the loaded
      // base as well, without moving any body or skipping obstacles.
      if(standingAt(frame.center))return true
      if(!response)return false
      const feet=parts.filter(p=>p.pad&&supported(p,frame.contacts,frame.reactions,true))
      if(!feet.length)return false
      const mid=V()
      for(const p of feet)mid.addScaledVector(p.body.translation(),1/feet.length)
      mid.y=frame.center.y
      if(mid.distanceTo(frame.center)<height&&standingAt(mid))return true
      return feet.length>1&&feet.some(p=>{
        const over=position(p.body).setY(frame.center.y)
        return over.distanceTo(frame.center)<height&&standingAt(over)
      })
    }
    function standingAt(goal){
      const h=surfaces.sample(goal,2*scale,.15*scale)
      if(!h || h.normal.y<r.recovery.slope)return false
      floorY=h.point.y
      const target=goal.clone().setY(floorY+height)
      const radius=parts[0].s.radius*scale
      // A free final pose alone does not imply room for the trunk to rise.
      const start=frame.center.clone().setY(Math.max(frame.center.y,floorY+radius+.012))
      const sweep=target.clone().sub(start)
      if(sweep.y>0 && world.castShape(start,basis,sweep,new R.Ball(radius),0,1,true,
        R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,
        c=>members.get(c.handle)?.owner!==parts && c.handle!==h.handle))return false
      // Test the actual upright shapes with their bind rotations.
      // Support patches are allowed to touch their own terrain.
      for(const p of parts){
        const at=p.center.clone().sub(parts[0].center).add(target)
        const rotation=p.collider.rotationWrtParent()
        // Rapier returns a plain rotation. Three's quaternion product
        // needs an actual Quaternion, including its internal components.
        const orientation=rotation?basis.clone().multiply(Q().copy(rotation)):basis
        const overlap=surface=>world.intersectionWithShape(at,orientation,p.collider.shape,
          R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,
          c=>members.get(c.handle)?.owner!==parts && !(p.pad&&c.handle===surface))
        const hit=overlap(h.handle)
        if(!hit)continue
        if(!p.pad)return false
        // On a stair, the foot may be above a different support from
        // the trunk. Only accept a reachable top under that same foot.
        const reach=Math.min(p.pad.reach,.15)*scale
        const half=p.collider.halfExtents()
        let tread
        for(const end of [0,-half.z,half.z]){
          const probe=V().set(0,0,end).applyQuaternion(orientation).add(at)
          const local=surfaces.sample(probe,reach,reach)
          if(!local||local.normal.y<r.recovery.slope||Math.abs(local.point.y-floorY)>reach)return false
          if(local.handle===hit.handle)tread=local
        }
        if(!tread)return false
        at.y+=tread.point.y-floorY
        if(overlap(tread.handle))return false
      }
      return true
    }
    let response,probe,sensor,protection,motor,desired,auxiliary=0
    function send(origin,body,vector,point){
      const angular=origin!=='impact'&&origin!=='legacy-lift'
      if(origin!=='impact'&&internalOnly)return
      if(angular&&response)auxiliary+=vector.length()
      if(probe)probe.impulse(origin,body,vector,point,angular)
      if(angular)body.applyTorqueImpulse(vector,true)
      else if(point)body.applyImpulseAtPoint(vector,point,true)
      else body.applyImpulse(vector,true)
    }
    function restoreDamping(){
      if(guard)for(const p of parts)p.body.setAngularDamping(p.s.damping)
    }
    function recover(allowed){
      check()
      if(allowed===false && state==='rising'){restoreDamping();state='falling';stable=0}
      if(allowed!==true||state!=='resting'||!r.recovery?.strength||!r.control||!frame.contacts.length)return false
      // Experimental admission only: the measured wet support may allow one
      // original recovery request, not a success claim. Spend that request
      // before ordinary clearance, just like existing intent's attempt edge.
      const eligibility=aquaticGate?.current
      if(eligibility&&eligibility.decision!=='legacy'&&!aquaticGate.reserve(eligibility.generation))return false
      if(!clearance())return false
      stable=missed=phase=rising=0
      state='rising'
      prone=rotation(parts[0].body)
      response?.begin(prone)
      for(const p of parts){
        p.body.wakeUp()
        if(guard&&!response)p.body.setAngularDamping(Math.max(p.s.damping,6))
        if(!p.parent)continue
        const local=relative(rotation(p.parent.body),rotation(p.body))
        for(const m of p.axes??[p]){
          m.start=twist(local,m.axis)
          m.target=0
        }
      }
      return true
    }
    function motorGoal(m){
      if(state!=='rising')return m.target
      if(r.recovery.ramp&&m.s?.joint.gather!==undefined){
        const t=Math.min(1,rising*world.timestep/r.recovery.ramp)
        const gather=m.s.joint.gather-m.rest
        const k=t<.38?t/.38:(t-.38)/.62
        const a=t<.38?m.start:gather,b=t<.38?gather:m.target
        return a+(b-a)*k*k*(3-2*k)
      }
      const t=Math.min(1,rising*world.timestep/Math.min(.7,r.recovery.seconds*.4))
      return m.start+(m.target-m.start)*t*t*(3-2*t)
    }
    const partner=()=>guard?.counterpart?byId.get(guard.counterpart).body:null
    function trunkRate(root){
      const other=partner(),rate=V().copy(root.angvel())
      return other?rate.lerp(other.angvel(),.5):rate
    }
    function assist(){
      const root=parts[0].body, c=r.recovery
      rising++
      if(rising*world.timestep>c.seconds || (rising%12===0&&!clearance()) || (!response&&missed>24)){
        restoreDamping()
        state='falling'
        stable=0
        return
      }
      if(response)return
      if(!frame.contacts.length)return
      const t=world.timestep, mass=frame.mass, g=Math.abs(world.gravity.y)
      const power=c.strength*r.control*Math.min(1,rising*t*3)
      const tRise=c.ramp?Math.min(1,rising*t/c.ramp):1
      const goal=c.ramp?prone.clone().slerp(basis,tRise*tRise*(3-2*tRise)):basis.clone()
      const error=goal.multiply(rotation(root).invert())
      const axis=V().set(error.x,error.y,error.z)
      const angle=2*Math.atan2(axis.length(),Math.abs(error.w))
      const limit=Math.min(parts.reduce((n,p)=>n+(p.s.joint?.torque??0),0),mass*g*height*1.8)
      const torque=axis.normalize().multiplyScalar((error.w<0?-1:1)*angle*mass*height*32)
        .addScaledVector(trunkRate(root),-mass*height*(partner()?1.65:4)).clampLength(0,limit)
      const transfer=partner()
      if(transfer){
        torque.multiplyScalar(power*t*.27)
        send('legacy-turn',transfer,torque)
        send('legacy-turn',root,torque)
      }else send('legacy-turn',root,torque.multiplyScalar(power*t))
      const lift=clamp((floorY+height-root.translation().y)*4-frame.velocity.y*.55,0,1.2)
      const push=V().copy(frame.velocity).setY(0).multiplyScalar(-3).clampLength(0,g*.35)
      // During extension the feet may land behind the mass center. Use
      // only the measured loaded patch, never the original world origin.
      if(transfer && frame.margin!==null){
        const aim=frame.base.pressure.clone()
        if(frame.tilt<.35){
          const stance=V()
          let count=0
          for(const p of parts)if(p.pad){
            const at=position(p.body)
            const h=surfaces.sample(at,p.radius+.15*scale)
            if(h&&h.normal.y>=c.slope){stance.add(at);count++}
          }
          if(count)aim.copy(stance).divideScalar(count)
        }
        const error=aim.sub(frame.center).setY(0)
        push.addScaledVector(error,22).addScaledVector(V().copy(frame.velocity).setY(0),-2)
          .clampLength(0,g*.68)
      }
      push.y=lift*g
      if(transfer){
        push.multiplyScalar(power*mass*t*.35)
        send('legacy-lift',transfer,push)
        send('legacy-lift',root,push)
      }else send('legacy-lift',root,push.multiplyScalar(power*mass*t))
    }
    const qParent=Q(), qLocal=Q(), tmpAxis=V(), tmpOmega=V(), anchor=V(), normal=V()
    const parentAt=V(),parentScale=V()
    let distance=0
    function setDistance(value){
      check()
      if(!Number.isFinite(value)||value<0)throw RangeError('Invalid body distance')
      distance=value
    }
    // Falling recruits an authored response only after a sustained loss of
    // support in its valid direction. No root, limb or contact is teleported.
    const guard=r.protection
    let age=0, hitAt=-1, active=false, strength=0, folding=0
    function react(){
      if(!frame || state==='rising'||state==='resting'||state==='controlled'){
        age=0;hitAt=-1;active=false;strength=0
        return
      }
      if(!active){
        if(frame.tilt<.155 && (frame.margin==null||frame.margin>-.17*scale))return
        const forward=tmpAxis.fromArray(guard.direction).applyQuaternion(basis)
        if(frame.velocity.dot(forward)<.38*scale)return
        active=true
      }
      age+=world.timestep
      const hit=frame.contacts.some(c=>guard.contact.includes(c.id))
      if(hit && hitAt<0)hitAt=age
      if(hitAt>=0 && hitAt<=guard.latency+1e-8){strength=0;return}
      const t=Math.min(age,hitAt<0?Infinity:hitAt)
      const load=clamp((t-guard.latency)/guard.rise,0,1)
      const release=hitAt<0?guard.timeout:Math.min(hitAt,guard.timeout)
      folding=clamp((age-release)/guard.release,0,1)
      strength=load*load*(3-2*load)*(1-folding*folding*(3-2*folding))
    }
    function protect(p,m,axis,angle,speed,budget){
      const config=p.s.joint.response
      const a=axis<0?config.start:config.start[axis]
      const b=axis<0?config.yieldTo:config.yieldTo[axis]
      const target=a+(b-a)*folding
      return driveAxis(m,config,target,angle,speed,strength*r.control,budget)
    }
    // At the fixed-tick boundary a nearby cylinder was added, replaced
    // or removed. Old support cannot authorize the next motor command,
    // stability count, or handoff. Keep the native bodies and velocities.
    function revise({x,z,r:radius}){
      if(!frame||!parts.some(p=>{
        const at=p.body.translation()
        return Math.hypot(at.x-x,at.z-z)<=radius+p.length+p.radius+(p.pad?.reach??0)*scale
      }))return
      handoffTicket=null
      stable=0
      if(state==='rising')restoreDamping()
      if(state==='resting'||state==='rising')state='falling'
      if(state==='controlled')state='balancing'
      step=null;phase=0
      frame={...frame,state,revision:++revision,contacts:[],reactions:[],base:supportBase(frame.center,[]),
        deepest:null,margin:null,penetration:0,selfPairs:0}
      for(const p of parts)p.body.wakeUp()
    }
    function drive() {
      auxiliary=0
      if(guard&&!response)react()
      // Only the contact island negotiating a transfer needs extra iterations.
      const high=state==='stepping'||state==='balancing'||(guard && state!=='resting')
      if(high!==boosted){parts[0].body.setAdditionalSolverIterations(high?(response?24:20):6);boosted=high}
      if(state==='resting'&&parts.every(p=>p.body.isSleeping()))return
      if(state==='rising')assist()
      // After reaching on one foot the hips must recouple a free leg.
      // The rise command applies angular impulses immediately. The hip
      // dampers need the relative rates of the last *solved* stance,
      // before the pelvis feels its share and before the knees react.
      const pelvisRate=state==='rising'&&(protection?.singleSupportReach||response?.pressing)?parts[0].body.angvel():null
      if(response)response.update(frame,state,height)
      motor?.prepare(frame,state,response?.status(),desired)
      protection?.prepare(frame,response.stage)
      probe?.prepare(frame,state,response?.status())
      // Stance controller. Bound the requested ground moment by the
      // loaded footprint and the declared actuator budget. Only grounded
      // pads can contribute, and no stabilisation acts in free fall.
      if((!response||state!=='rising') && frame && frame.margin!==null && state!=='falling' && state!=='resting' && r.control) {
        const loaded=parts.filter(p=>p.pad&&frame.contacts.some(c=>c.id===p.s.id)&&
          (!r.recovery?.loadFeedback||supported(p,frame.contacts,frame.reactions)))
        const centroid=V()
        for(const p of loaded)centroid.addScaledVector(p.body.translation(),1/loaded.length)
        const correction=frame.center.clone().sub(centroid.lerp(frame.base.pressure,.45))
          .addScaledVector(frame.velocity,.42).setY(0)
        const limit=loaded.reduce((sum,p)=>sum+p.s.joint.torque,0)
        const lever=Math.max(...loaded.map(p=>p.pad.radius))*scale
        const weight=frame.mass*Math.abs(world.gravity.y)
        const torque=V().crossVectors(correction,up).multiplyScalar(weight*3.5)
          .addScaledVector((state==='rising'?trunkRate(parts[0].body):V().copy(parts[0].body.angvel())).setY(0),-frame.mass*.55)
          .clampLength(0,Math.min(limit,weight*lever*1.7))
        const transfer=state==='rising'?partner():null
        if(transfer&&frame.tilt<.35)torque.multiplyScalar(.15)
        torque.multiplyScalar(world.timestep*r.control*(transfer ? .5 : 1))
        if(transfer)send('stance-partner',transfer,torque)
        send('stance-root',parts[0].body,torque)
      }
      for(const p of parts)if(p.joint) {
        const j=p.s.joint
        const protecting=strength>0 && j.response && r.control
        if(!response&&((state==='falling'&&!protecting)||state==='resting'||!r.control)) {
          if(!p.passive){
            const resistance=guard && j.response?j.response.damping*.52:0
            if(p.axes)for(const m of p.axes)m.configureMotor(0,0,0,resistance)
            else p.joint.configureMotor(0,0,0,resistance)
          }
          p.effort=0
          p.passive=true
          continue
        }
        p.passive=false
        const parent=qParent.copy(p.parent.body.rotation())
        if(p.axes){
          const local=relative(parent,rotation(p.body))
          const omega=V().copy(p.body.angvel()).sub(p.parent.body.angvel()).applyQuaternion(parent)
          p.effort=0
          for(let i=0;i<p.axes.length;i++){
            const m=p.axes[i],angle=twist(local,m.axis),speed=omega.dot(m.axis)
            p.effort+=response?response.drive(p,m,i,angle,speed,m.target):protecting?protect(p,m,i,angle,speed,j.response.torque/3)
              :driveAxis(m,j,motorGoal(m),angle,speed,r.control,j.torque/3)
          }
          continue
        }
        const axis=tmpAxis.copy(p.axis).applyQuaternion(parent)
        const prior=pelvisRate&&p.role==='hip'&&p.parent===parts[0]?pelvisRate:p.parent.body.angvel()
        const speed=tmpOmega.copy(p.body.angvel()).sub(prior).dot(axis)
        const angle=twist(relative(parent,qLocal.copy(p.body.rotation())),p.axis)
        let target=motorGoal(p)
        if(step) {
          const swing=Math.sin(Math.PI*phase/18)
          if(p===step.hip)target+=step.stride*swing
          if(p===step.knee)target+=.42*swing
        }
        target=clamp(target,j.min-p.rest,j.max-p.rest)
        // No setMotorMaxForce in JS 0.19.3. Bound the requested PD effort
        // by scaling both gains; this is not a hard solver torque ceiling.
        p.effort=response?response.drive(p,p,0,angle,speed,target):protecting?protect(p,p,-1,angle,speed,j.response.torque):driveAxis(p,j,target,angle,speed,r.control,j.torque)
      }
    }
    function intent(source,move) {
      desired=move
      check()
      if(state==='falling'||state==='resting'||state==='rising'||response?.committed)return false
      source.root.updateWorldMatrix(true,true)
      const targets=[]
      for(const p of parts)if(p.joint) {
        // Under load the planted chain owns its sampled stance. A fresh
        // uncorrected walking clip may only drive the free joints.
        if(r.supports.some(s=>s.bones.includes(p.s.from)))continue
        const target=b=>source.bones[b.s.from].getWorldQuaternion(Q()).multiply(b.bind.clone().invert())
        const q=relative(target(p.parent),target(p))
        if(p.axes)for(const m of p.axes)targets.push([m,twist(q,m.axis)])
        else targets.push([p,twist(q,p.axis)])
      }
      if(targets.some(([,v])=>!Number.isFinite(v)))throw RangeError('Invalid motor intent')
      for(const [p,v] of targets)p.target=v
      return true
    }
    function tryStep(delta) {
      if(step||phase>0||Math.abs(delta.dot(V().set(0,0,1).applyQuaternion(basis)))<.035*scale)return
      for(const pad of r.supports) {
        const [hip,knee,tip]=pad.bones.map(id=>byBone.get(id))
        const goal=position(tip.body).add(delta.clone().clampLength(0,.2*scale))
        const hit=surfaces.sample(goal,.24*scale)
        if(!hit || hit.normal.y<.78)continue
        const direction=V().crossVectors(hip.axis.clone().applyQuaternion(basis),V().set(0,-1,0))
        step={hip,knee,stride:Math.sign(direction.dot(delta))*.31}
        state='stepping'
        return
      }
    }
    function supported(p,contacts,reactions,standing=false){
      const id=p.s.id
      if(r.recovery?.bilateralReplant)
        return reactions.some(row=>row.id===id&&(standing?loadedSole(row,r.recovery.slope):soleReaction(row)))
      return reactions.some(row=>row.id===id)&&contacts.some(c=>c.id===id&&c.signed<=.002)
    }
    function finish() {
      if(state==='resting'&&parts.every(p=>p.body.isSleeping()))return
      const center=V(), velocity=V(), contacts=[], joints=[], volumes=[]
      const detail=distance<=r.lod.near || state!=='controlled'
      let motion=0, mass=0, spin=0, gap=0, penetration=0, selfPairs=0
      let deepest=null
      const reactions=[]
      for(const p of parts) {
        const {body,bone,collider}=p, q=p.solved.copy(body.rotation()), at=position(body)
        p.at=at
        const start=p.local.clone().applyQuaternion(q).add(at)
        const weight=p.mass
        mass+=weight
        center.addScaledVector(body.worldCom(),weight)
        velocity.addScaledVector(body.linvel(),weight)
        spin=Math.max(spin,tmpOmega.copy(body.angvel()).length())
        if(response && state==='falling'){
          // Mass-weighted rigid motion. A freely turning wrist alone
          // should not veto rest of the entire contact island.
          const arm=Math.max(p.radius,p.length/Math.sqrt(12))
          motion+=weight*(tmpOmega.lengthSq()*arm*arm+V().copy(body.linvel()).lengthSq())
        }
        if(p.joint){
          // Parent precedes child in the validated recipe. Reuse this
          // solve's transforms without additional JS/WASM round trips.
          const parent=qParent.copy(p.parent.solved)
          anchor.copy(p.anchor).applyQuaternion(parent).add(p.parent.at)
          const local=relative(parent,q)
          const angle=p.rest+twist(local,p.axis)
          if(detail)joints.push({id:p.s.id,angle,...(response?{role:p.role,stiffness:p.k,damping:p.d}:{}),error:anchor.distanceTo(start),point:start,
            min:p.s.joint.min,max:p.s.joint.max,effort:p.effort,
            axes:p.axes?.map(m=>({angle:twist(local,m.axis),min:m.min,max:m.max,target:m.target}))})
          gap=Math.max(gap,anchor.distanceTo(start))
        } else bone.position.copy(bone.parent.worldToLocal(start))
        // Keep lengths from the asset. Report any native anchor drift.
        if(bone.parent===p.parent?.bone)bone.parent.matrixWorld.decompose(parentAt,qLocal,parentScale)
        else bone.parent.getWorldQuaternion(qLocal)
        bone.quaternion.copy(qLocal.invert().multiply(q).multiply(p.bind))
        // Parent before child. Refresh unowned descendants once after
        // applying all segments, instead of walking each subtree per bone.
        bone.updateWorldMatrix(false,false)
        if(detail)volumes.push({id:p.s.id,center:at,radius:p.radius,
          axis:up.clone().applyQuaternion(p.orientation).applyQuaternion(q),
          half:p.pad||p.s.shape==='ball'?0:Math.max(0,p.half),mass:weight})
        world.contactPairsWith(collider,other=>{
          if(other.isSensor())return
          const peer=members.get(other.handle)
          const own=peer?.owner===parts
          const support=!peer||!r.recovery?.bilateralReplant
          world.contactPair(collider,other,(m,flipped)=>{
            normal.copy(m.normal()).multiplyScalar(flipped?1:-1)
            if((probe||sensor)&&!peer){
              sensor?.collect(p,other,m,flipped,normal)
              probe?.contact(p,m,flipped,normal)
            }
            // Solver points are not indexed like geometric contacts.
            // Sum the external upward impulse once per manifold.
            if(response&&support&&!own&&normal.y>=.55){
              let ns=0
              for(let i=0;i<m.numContacts();i++)if(m.contactDist(i)<=.002)ns+=Math.max(0,m.contactImpulse(i))*normal.y
              if(ns>0){
                const row={id:p.s.id,ns}
                if(r.recovery?.bilateralReplant&&!peer&&
                    (p.pad||p.role==='palm'||p.role==='elbow'))
                  row.patch=reactionPatch(p,other,m,flipped,normal)
                reactions.push(row)
              }
            }
            if(own && collider.handle<other.handle && m.numSolverContacts())selfPairs++
            for(let i=0;i<m.numSolverContacts();i++){
              const distance=m.solverContactDist(i)
              if(-distance>penetration){
                penetration=-distance
                deepest={a:p.s.id,b:peer?.s.id??null,own,signed:distance}
              }
              if(own||!support||normal.y<.55||distance>.006)continue
              contacts.push({id:p.s.id,pad:!!p.pad,handle:other.handle,subshape:flipped?m.subshape1():m.subshape2(),point:V().copy(m.solverContactPoint(i)),
                normal:normal.clone(),signed:distance,radius:p.s.radius*scale,impulse:m.numContacts()===1&&m.numSolverContacts()===1?m.contactImpulse(0):null})
            }
          })
        })
      }
      rig.root.updateWorldMatrix(false,true)
      center.divideScalar(mass)
      velocity.divideScalar(mass)
      // One patch per supporting limb. A box can contribute many solver
      // contacts on a heightfield, never let it crowd out the other feet.
      const feet=[]
      for(const p of parts)if(p.pad && contacts.some(c=>c.id===p.s.id)) {
        // On the approach a nearby speculative point can predict a
        // collision. Only a compressed shoe may drive the stance moment.
        if(r.recovery?.loadFeedback&&!supported(p,contacts,reactions))continue
        const rising=response&&state==='rising'
        const point=rising&&r.recovery.bilateralReplant
          ?solePressure(p.s.id,reactions)
          :position(p.body).addScaledVector(up,-p.s.radius*scale)
        if(!point||rising&&!r.recovery.bilateralReplant&&!supported(p,contacts,reactions))continue
        feet.push({point,radius:p.pad.radius*scale})
      }
      const base=supportBase(center,feet)
      const capture=center.clone().addScaledVector(velocity,Math.sqrt(Math.max(0,center.y-base.pressure.y)/9.81))
      const margin=supportBase(capture,feet).margin
      const tilt=up.angleTo(up.clone().applyQuaternion(inv).applyQuaternion(rotation(parts[0].body)))
      const grounded=feet.length>0
      missed=grounded?0:missed+1
      if(state==='rising'){
        const balanced=grounded && margin>=-.02*scale && tilt<.18 && velocity.length()<.16 && spin<2.5
        stable=balanced?stable+1:0
        if(stable>=12){state='controlled';restoreDamping()}
      } else if(state!=='falling'&&state!=='resting') {
        if((guard && (active||response?.committed) && contacts.some(c=>!c.pad)) || tilt>1 || missed>24 || (margin!=null && margin<-.55*scale)) {
          state='falling';step=null
        } else if(step) {
          if(++phase>=18){step=null;state='balancing'}
        } else if(grounded && margin<-.08*scale) {
          state='balancing'
          tryStep(capture.clone().sub(base.pressure).setY(0))
        }
        const recovered=grounded && margin>=-.012*scale && tilt<.3 && velocity.length()<.12 &&
          V().copy(parts[0].body.angvel()).length()<.35 && spin<2.5
        stable=recovered?stable+1:0
        if(stable>=12 && !step)state='controlled'
        else if(!recovered && state==='controlled')state='balancing'
      } else {
        const quiet=response?.settled?spin<1.2&&motion/mass<.055**2:spin<.18
        stable=contacts.length && quiet && velocity.length()<.045?stable+1:0
        if(stable>=24)state='resting'
      }
      const sockets={}
      for(const s of r.sockets)sockets[s.id]=vec(s.point).applyMatrix4(rig.bones[s.bone].matrixWorld)
      frame={id,...(sensor?{supportAudit:sensor.finish()}:{}),lod:detail?'near':distance>=r.lod.far?'far':'reduced',state,center,velocity,mass,spin,tilt,contacts,joints,volumes,sockets,base,margin,gap,penetration,selfPairs,
        ...(response?{control:response.status(),reactions,...(protection?{armPlan:protection.plan,armActive:protection.active}:{}),...(state==='controlled'?{headingDelta:twist(inv.clone().multiply(rotation(parts[0].body)),up)}:{})}:{}),
        ...(guard?{protection:response?.strength??strength,braced:contacts.some(c=>guard.contact.includes(c.id))}:{}),
        deepest,displacement:rig.bones[r.root].getWorldPosition(V()).sub(origin)}
      if(response)frame.auxiliaryAngularNs=auxiliary
      if(motor)frame.motor={...motor.status(),internalOnly,auxiliary}
      probe?.observe(frame)
    }
    function impact(id,impulse,point) {
      check()
      handoffTicket=null
      const p=byId.get(id)
      if(!p||!valid(impulse)||(point!==undefined&&!valid(point)))throw RangeError('Invalid body impulse')
      if(state==='rising')restoreDamping()
      response?.impact(impulse)
      protection?.impact(impulse,point??p.body.worldCom())
      send('impact',p.body,impulse,point)
      if(state!=='falling'&&state!=='resting')state='balancing'
      else state='falling'
      stable=phase=0
      step=null
    }
    // Called only at a host sector barrier, alongside the shift of the
    // KCC and terrain. Keep the same lease, handles, joint frames and sleep.
    function rebase(delta){
      check()
      handoffTicket=null
      if(!valid(delta))throw RangeError('Invalid body rebase')
      const states=parts.map(p=>captureNativeRigidBody(p.body))
      for(const [i,p] of parts.entries()){
        const s=states[i]
        restoreNativeRigidBody(p.body,{...s,translation:V().copy(s.translation).add(delta)})
        p.center.add(delta)
      }
      floorY+=delta.y
      origin.add(delta)
      if(frame){
        for(const v of [frame.center,frame.base.pressure,...Object.values(frame.sockets)])v.add(delta)
        for(const c of frame.contacts)c.point.add(delta)
        for(const row of frame.reactions??[]){
          row.patch?.point.add(delta)
          if(row.patch?.surfaceY!=null)row.patch.surfaceY+=delta.y
        }
        for(const v of frame.volumes)v.center.add(delta)
        for(const j of frame.joints)j.point.add(delta)
      }
    }
    function sectors(bounds){
      check()
      const keys=new Set()
      for(const p of parts){
        const radius=p.length+p.radius+(p.pad?.radius??0)*scale
        const sweep=rigidSupportFootprint(captureNativeRigidBody(p.body),radius,world.timestep)
        for(const key of terrainFootprintKeys(sweep,bounds))keys.add(key)
      }
      return [...keys]
    }
    function observeAquatic(tick){
      if(!aquaticGate||!frame)return
      // Receipt was applied during this exact integration; reactions and
      // contacts are actual solver readback from that same native step.
      const loaded=new Set((frame.reactions??[]).filter(r=>r.ns>0).map(r=>r.id))
      const reachableFloor=frame.contacts.some(c=>loaded.has(c.id)&&c.signed<=.002&&c.normal.y>=r.recovery.slope)
      aquaticGate.observe({tick,mass:frame.mass,fluid:parts.map(p=>p.fluidReceipt),contacts:frame.contacts,
        reactions:frame.reactions??[],supports:parts.filter(p=>p.pad).map(p=>p.s.id),phase:state,
        restReady:state==='resting',reachableFloor,recoverAllowed:true})
    }
    let handoffTicket=null
    function prepareHandoff(){
      check()
      handoffTicket=null
      const evidence=aquaticGate?.current
      if(!evidence||state!=='controlled'||evidence.adoptionDecision==='defer')return null
      // Wet-supported re-entry still needs the actual existing standing
      // clearance query before any host KCC adoption. Restore its local
      // witness field after probing: this permission cannot move anything.
      if(evidence.adoptionDecision==='existing-probe-required'){
        const before=floorY
        let clear
        try{clear=clearance()}finally{floorY=before}
        if(!clear)return null
      }
      handoffTicket={frame,evidence,token:Object.freeze({})}
      return handoffTicket.token
    }
    function cancelHandoff(token){if(handoffTicket?.token===token)handoffTicket=null}
    function loadedFloor(){
      return !r.recovery?.bilateralReplant||!!frame?.reactions.some(row=>loadedSole(row,r.recovery.slope))
    }
    function handoff(token){
      check()
      if(state!=='controlled')return false
      if(!loadedFloor())return false
      if(aquaticGate){
        // A never-wet direct lease keeps its legacy behavior; a wet-history
        // lease cannot bypass the pre-adopt permission or reuse stale frame.
        if(aquaticGate.current?.adoptionDecision!=='legacy'||token!==undefined){
          if(!handoffTicket||handoffTicket.token!==token||handoffTicket.frame!==frame||handoffTicket.evidence!==aquaticGate.current)return false
        }
        handoffTicket=null
      }
      release()
      return true
    }
    const api={drive,finish,release,impact,intent,revise,...(aquaticGate?{observeAquatic}:{}),get frame(){return frame},
      get pressing(){return state==='rising'&&response?.pressing},
      get preciseContacts(){return state==='rising'&&r.recovery.bilateralReplant}}
    try {
      for(const s of r.segments)build(s)
      if(observeBody)probe=observeBody(r,parts,basis,world.timestep,Math.abs(world.gravity.y),surfaces,rig)
      if(motorPolicy!=null)motor=motorAdapter(motorPolicy,r,parts,world.timestep,scale,Math.abs(world.gravity.y))
      if(r.recovery?.contactTransfer)response=contactResponse(r,parts,basis,world.timestep,scale,Math.abs(world.gravity.y),surfaces,send,probe,motor)
      if(adaptiveReach===true&&response)
        protection=armReach(r,parts,basis,world.timestep,Math.abs(world.gravity.y),surfaces,scale)
      if(response&&(auditSupport===true||auditSupport?.instances instanceof WeakSet))
        sensor=supportSensor(rig,parts,world.timestep,auditSupport.instances)
      if(r.recovery){
        const soles=parts.filter(p=>p.pad).map(p=>p.center.y-p.s.radius*scale)
        height=parts[0].center.y-Math.min(...soles)
        if(!soles.length || height<.05)throw RangeError('Missing recovery stance')
      }
      for(const [a,b] of r.ignore){byId.get(a).exclude.add(b);byId.get(b).exclude.add(a)}
      leases.add(api)
      rigs.add(rig)
      if(id!==undefined)identities.set(id,api)
      return {id,impact,intent,recover,setDistance,rebase,sectors,loadedFloor,get frame(){return frame},get aquaticReceipt(){return aquaticGate?.current??null},dispose:release,
        handoff,...(aquaticGate?{prepareHandoff,cancelHandoff}:{})}
    } catch(error){release();throw error}
  }
  return {attach,hooks,owns:id=>members.has(id),has:id=>identities.has(id),
    revise:shape=>{for(const lease of leases)lease.revise(shape)},get count(){return members.size},
    get joints(){return members.size-leases.size},
    get pressing(){for(const lease of leases)if(lease.pressing)return true;return false},
    get preciseContacts(){for(const lease of leases)if(lease.preciseContacts)return true;return false},
    before(tick,clock){
      if(!fluidParts.size){for(const b of leases)b.drive();return null}
      if(!clock||!Number.isFinite(clock.time)||clock.time<0||clock.time<lastFluidTime||!Number.isFinite(clock.swell)||clock.swell<0)
        throw RangeError('Missing articulated fluid clock')
      const parts=[...fluidParts],segments=parts.map(p=>p.fluid)
      const prior=fluid.audit?parts.map(p=>({force:V().copy(p.body.userForce()),torque:V().copy(p.body.userTorque())})):null
      const batch=prepareFluidBatch(segments,{tick,time:clock.time,swell:clock.swell,sample:fluid.sample})
      let staged=false
      try{
        batch.stage();staged=true
        const receipts=batch.commit()
        for(let i=0;i<parts.length;i++)parts[i].fluidReceipt=receipts[i]
        // Native drag is bounded relative to the pre-drive water velocity.
        // Subsequent physical motors may add their own independently bounded
        // energy; no drag, motor or world integration is repeated.
        for(const b of leases)b.drive()
        lastFluidTime=clock.time
        const rows=receipts.map((r,i)=>({body:parts[i].leaseId??null,segment:parts[i].s.id,...r}))
        return {batch,receipts:rows,verifyCleanup:prior?()=>{
          for(let i=0;i<parts.length;i++){
            rows[i].forceResidual=V().copy(parts[i].body.userForce()).sub(prior[i].force).length()
            rows[i].torqueResidual=V().copy(parts[i].body.userTorque()).sub(prior[i].torque).length()
          }
        }:undefined}
      }catch(error){
        let cause=error
        if(staged)try{batch.finish()}catch(cleanup){cause=new AggregateError([error,cleanup],'Native fluid stage cleanup failed')}
        throw new ArticulatedFluidStepFault(cause)
      }
    },
    after(tick){for(const b of leases){b.finish();b.observeAquatic?.(tick)}},
    dispose(){for(const b of leases)b.release()}}
}
