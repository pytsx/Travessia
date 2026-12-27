import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'
import { clamp } from '../physics.js'
import { validateBody } from './recipe.js'
import { segmentFrame, supportBase } from './support.js'
import { surfaceQueries } from './surface.js'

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
export function bodyPool(world, capacity, ready) {
  const leases=new Set(), members=new Map(), rigs=new Set()
  const surfaces=surfaceQueries(world,ready,id=>members.has(id))
  const hooks={
    filterContactPair(a,b) {
      const x=members.get(a),y=members.get(b)
      return x && y && x.owner===y.owner && x.exclude.has(y.s.id)
        ? null : R.SolverFlags.COMPUTE_IMPULSE
    },
    filterIntersectionPair(){return true},
  }
  function attach({rig,recipe,velocity={x:0,y:0,z:0},locked=false}) {
    if (locked || rigs.has(rig) || !valid(velocity)) throw Error('Invalid body lease')
    const r=validateBody(structuredClone(recipe),rig)
    if (members.size+r.segments.length>capacity) throw RangeError('Body pool capacity')
    rig.root.updateWorldMatrix(true,true)
    const basis=rig.root.getWorldQuaternion(Q()), inv=basis.clone().invert()
    const scale=rig.root.getWorldScale(V()).y
    const parts=[], byId=new Map(), byBone=new Map()
    const pads=new Map(r.supports.map(p=>[p.bones[2],p]))
    const origin=rig.bones[r.root].getWorldPosition(V())
    let live=true, state='balancing', phase=0, stable=0, missed=0, frame=null, step=null
    const check=()=>{if(!live)throw Error('Released body')}
    function release() {
      if(!live)return
      live=false
      for(const p of parts) {
        if(p.collider)members.delete(p.collider.handle)
        world.removeRigidBody(p.body)
      }
      rigs.delete(rig)
      leases.delete(api)
    }
    function build(s) {
      const {a,b,center,bone}=segmentFrame(rig,s)
      const length=a.distanceTo(b), pad=pads.get(s.from)
      if(!valid(center)||length<1e-5||!(scale>0))throw RangeError('Degenerate segment '+s.id)
      const radius=s.radius*scale
      const axis=V().subVectors(b,a).normalize().applyQuaternion(inv)
      const orientation=Q().setFromUnitVectors(up,axis)
      const desc=s.shape==='ball'||length<=2*radius ? R.ColliderDesc.ball(radius)
        : R.ColliderDesc.capsule(length/2-radius,radius).setRotation(orientation)
      if(pad) {
        // The distal collision sphere is tangent at the declared sole.
        center.copy(vec(pad.point).applyMatrix4(bone.matrixWorld))
          .addScaledVector(vec(pad.normal).transformDirection(bone.matrixWorld),radius)
      }
      // A sole needs a finite pressure patch. A ball under a loaded
      // ankle permits rolling even with static friction.
      const shape=pad?R.ColliderDesc.cuboid(pad.radius*scale,radius,pad.radius*scale*1.65)
        .setRotation(Q().setFromUnitVectors(up,vec(pad.normal).transformDirection(bone.matrixWorld).applyQuaternion(inv))):desc
      shape.setFriction(s.friction).setRestitution(0).setCollisionGroups((2<<16)|3)
        .setActiveHooks(R.ActiveHooks.FILTER_CONTACT_PAIRS)
      if(s.inertia)shape.setMassProperties(s.mass,vec(s.com),vec(s.inertia),Q())
      else shape.setMass(s.mass)
      const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
        .setTranslation(center.x,center.y,center.z).setRotation(basis)
        .setLinvel(velocity.x,velocity.y,velocity.z).setAngularDamping(s.damping).setAdditionalSolverIterations(6)
        .setLinearDamping(.32).setCcdEnabled(true))
      const p={owner:parts,body,s,bone,pad,center,a,b,exclude:new Set(),
        local:V().subVectors(a,center).applyQuaternion(inv),
        bind:inv.clone().multiply(bone.getWorldQuaternion(Q()))}
      parts.push(p)
      p.collider=world.createCollider(shape,body)
      members.set(p.collider.handle,p)
      byId.set(s.id,p)
      byBone.set(s.from,p)
      if (!s.parent)return
      const parent=p.parent=byId.get(s.parent)
      const j=s.joint
      p.axis=vec(j.axis)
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
      const descriptor=R.JointData.revolute(p.anchor,p.local,p.axis)
      p.joint=world.createImpulseJoint(descriptor,parent.body,body,true)
      p.joint.setContactsEnabled(false)
      p.joint.setLimits(j.min-p.rest,j.max-p.rest)
      p.joint.configureMotorModel(R.MotorModel.ForceBased)
      p.target=0
    }
    let boosted=false
    function drive() {
      // Only the contact island negotiating a transfer needs extra iterations.
      const high=state==='stepping'||state==='balancing'
      if(high!==boosted){parts[0].body.setAdditionalSolverIterations(high?20:6);boosted=high}
      if(state==='resting'&&parts.every(p=>p.body.isSleeping()))return
      // Stance controller. Bound the requested ground moment by the
      // loaded footprint and the declared actuator budget. Only grounded
      // pads can contribute, and no stabilisation acts in free fall.
      if(frame && frame.margin!==null && state!=='falling' && state!=='resting' && r.control) {
        const loaded=parts.filter(p=>p.pad && frame.contacts.some(c=>c.id===p.s.id))
        const centroid=V()
        for(const p of loaded)centroid.addScaledVector(p.body.translation(),1/loaded.length)
        const correction=frame.center.clone().sub(centroid.lerp(frame.base.pressure,.45))
          .addScaledVector(frame.velocity,.42).setY(0)
        const limit=loaded.reduce((sum,p)=>sum+p.s.joint.torque,0)
        const lever=Math.max(...loaded.map(p=>p.pad.radius))*scale
        const weight=frame.mass*Math.abs(world.gravity.y)
        const torque=V().crossVectors(correction,up).multiplyScalar(weight*3.5)
          .addScaledVector(V().copy(parts[0].body.angvel()).setY(0),-frame.mass*.55)
          .clampLength(0,Math.min(limit,weight*lever*1.7))
        parts[0].body.applyTorqueImpulse(torque.multiplyScalar(world.timestep*r.control),true)
      }
      for(const p of parts)if(p.joint) {
        const j=p.s.joint
        if(state==='falling'||state==='resting'||!r.control) {
          if(!p.passive)p.joint.configureMotor(0,0,0,0)
          p.passive=true
          continue
        }
        p.passive=false
        const parent=rotation(p.parent.body)
        const axis=p.axis.clone().applyQuaternion(parent)
        const speed=V().copy(p.body.angvel()).sub(p.parent.body.angvel()).dot(axis)
        const angle=twist(relative(parent,rotation(p.body)),p.axis)
        let target=p.target
        if(step) {
          const swing=Math.sin(Math.PI*phase/18)
          if(p===step.hip)target+=step.stride*swing
          if(p===step.knee)target+=.42*swing
        }
        target=clamp(target,j.min-p.rest,j.max-p.rest)
        // No setMotorMaxForce in JS 0.19.3. Bound the requested PD effort
        // by scaling both gains; this is not a hard solver torque ceiling.
        const demand=Math.abs((target-angle)*j.stiffness-speed*j.damping)
        const gain=r.control*Math.min(1,j.torque/Math.max(1e-6,demand))
        p.joint.configureMotor(target,0,j.stiffness*gain,j.damping*gain)
      }
    }
    function intent(source) {
      check()
      if(state==='falling'||state==='resting')return false
      source.root.updateWorldMatrix(true,true)
      const targets=[]
      for(const p of parts)if(p.joint) {
        // Under load the planted chain owns its sampled stance. A fresh
        // uncorrected walking clip may only drive the free joints.
        if(r.supports.some(s=>s.bones.includes(p.s.from)))continue
        const target=b=>source.bones[b.s.from].getWorldQuaternion(Q()).multiply(b.bind.clone().invert())
        const q=relative(target(p.parent),target(p))
        targets.push([p,twist(q,p.axis)])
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
    function finish() {
      if(state==='resting'&&parts.every(p=>p.body.isSleeping()))return
      const center=V(), velocity=V(), contacts=[], joints=[], volumes=[]
      let mass=0, spin=0, gap=0, penetration=0, selfPairs=0
      let deepest=null
      for(const p of parts) {
        const {body,bone,collider}=p, q=rotation(body), at=position(body)
        const start=p.local.clone().applyQuaternion(q).add(at)
        const weight=body.mass()
        mass+=weight
        center.addScaledVector(body.worldCom(),weight)
        velocity.addScaledVector(body.linvel(),weight)
        spin=Math.max(spin,V().copy(body.angvel()).length())
        if(p.joint){
          const parent=rotation(p.parent.body)
          const anchor=p.anchor.clone().applyQuaternion(parent).add(p.parent.body.translation())
          const angle=p.rest+twist(relative(parent,q),p.axis)
          joints.push({id:p.s.id,angle,error:anchor.distanceTo(start)})
          gap=Math.max(gap,anchor.distanceTo(start))
        } else bone.position.copy(bone.parent.worldToLocal(start.clone()))
        // Keep lengths from the asset. Report any native anchor drift.
        bone.quaternion.copy(bone.parent.getWorldQuaternion(Q()).invert().multiply(q).multiply(p.bind))
        bone.updateWorldMatrix(false,true)
        volumes.push({id:p.s.id,center:at,radius:p.s.radius*scale})
        world.contactPairsWith(collider,other=>{
          if(other.isSensor())return
          const own=members.get(other.handle)?.owner===parts
          world.contactPair(collider,other,(m,flipped)=>{
            const normal=V().copy(m.normal()).multiplyScalar(flipped?1:-1)
            if(own && collider.handle<other.handle && m.numSolverContacts())selfPairs++
            for(let i=0;i<m.numSolverContacts();i++){
              const distance=m.solverContactDist(i)
              if(-distance>penetration){
                penetration=-distance
                deepest={a:p.s.id,b:members.get(other.handle)?.s.id??null,own,signed:distance}
              }
              if(own||normal.y<.55||distance>.006)continue
              contacts.push({id:p.s.id,pad:!!p.pad,point:V().copy(m.solverContactPoint(i)),
                normal,signed:distance,radius:p.s.radius*scale})
            }
          })
        })
      }
      center.divideScalar(mass)
      velocity.divideScalar(mass)
      // One patch per supporting limb. A box can contribute many solver
      // contacts on a heightfield, never let it crowd out the other feet.
      const feet=[]
      for(const p of parts)if(p.pad && contacts.some(c=>c.id===p.s.id)) {
        const point=position(p.body).addScaledVector(up,-p.s.radius*scale)
        feet.push({point,radius:p.pad.radius*scale})
      }
      const base=supportBase(center,feet)
      const capture=center.clone().addScaledVector(velocity,Math.sqrt(Math.max(0,center.y-base.pressure.y)/9.81))
      const margin=supportBase(capture,feet).margin
      const tilt=up.angleTo(up.clone().applyQuaternion(inv).applyQuaternion(rotation(parts[0].body)))
      const grounded=feet.length>0
      missed=grounded?0:missed+1
      if(state!=='falling'&&state!=='resting') {
        if(tilt>1 || missed>24 || (margin!=null && margin<-.55*scale)) {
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
        stable=contacts.length && spin<.18 && velocity.length()<.045?stable+1:0
        if(stable>=24)state='resting'
      }
      const sockets=Object.fromEntries(r.sockets.map(s=>[s.id,vec(s.point).applyMatrix4(rig.bones[s.bone].matrixWorld)]))
      frame={state,center,velocity,mass,spin,tilt,contacts,joints,volumes,sockets,base,margin,gap,penetration,selfPairs,
        deepest,displacement:rig.bones[r.root].getWorldPosition(V()).sub(origin)}
    }
    function impact(id,impulse,point) {
      check()
      const p=byId.get(id)
      if(!p||!valid(impulse)||(point!==undefined&&!valid(point)))throw RangeError('Invalid body impulse')
      if(point)p.body.applyImpulseAtPoint(impulse,point,true)
      else p.body.applyImpulse(impulse,true)
      if(state!=='falling'&&state!=='resting')state='balancing'
      else state='falling'
      stable=phase=0
      step=null
    }
    const api={drive,finish,release,impact,intent,get frame(){return frame}}
    try {
      for(const s of r.segments)build(s)
      for(const [a,b] of r.ignore){byId.get(a).exclude.add(b);byId.get(b).exclude.add(a)}
      leases.add(api)
      rigs.add(rig)
      return {impact,intent,get frame(){return frame},dispose:release,
        handoff(){
          check()
          if(state!=='controlled')return false
          release()
          return true
        }}
    } catch(error){release();throw error}
  }
  return {attach,hooks,owns:id=>members.has(id),get count(){return members.size},
    before(){for(const b of leases)b.drive()},
    after(){for(const b of leases)b.finish()},
    dispose(){for(const b of leases)b.release()}}
}
