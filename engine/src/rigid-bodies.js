// Bounded reusable rigid-body world for authored playgrounds. Rapier alone
// advances body poses; callers may read them and submit finite impulses.
// prepareCharacters() initializes the shared Rapier/WASM module before use.
import R from '@dimforge/rapier3d-compat'
export { planarWorld } from './planar.js'
import { rapierTerrain } from './character-controller.js'
import { bodyPool } from './articulation/dynamics.js'
import {ArticulatedFluidStepFault,createSolidFluidSegment,prepareFluidBatch,validateSolidFluidGeometry} from './articulation/fluid.js'
import {captureNativeRigidBody,restoreNativeRigidBody,validateRigidResidenceState} from './rigid-residency.js'
import {physicalMaterialProfile} from './physical-materials.js'
export {createRigidResidence,planRigidResidence,rigidSupportFootprint,terrainFootprintKeys,createTerrainPortGroup,validateRigidResidenceState} from './rigid-residency.js'

export const rigidStep = 1 / 60
const GROUND = 1, SOLID = 2, GHOST = 4
const groups = (member, filter) => (member << 16) | filter
const rotation = yaw => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
const finite = (...values) => values.every(Number.isFinite)

// Pre-admit the same f32 primitive that Rapier will create; admission
// is confirmed again against the actual native collider/body mass.
export function validateRigidFluidBody({shape,r,halfX,halfZ,height,mass,fluid},maxDensity=1000){
  if(!fluid||typeof fluid!=='object'||Array.isArray(fluid)||![Object.prototype,null].includes(Object.getPrototypeOf(fluid))||Object.keys(fluid).length!==2||
     !Object.hasOwn(fluid,'version')||!Object.hasOwn(fluid,'dragCoefficient')||
     fluid.version!==1||!Number.isFinite(fluid.dragCoefficient)||fluid.dragCoefficient<0||fluid.dragCoefficient>3||
     !['box','ball'].includes(shape))throw RangeError('Invalid solid fluid profile')
  if(typeof mass!=='number'||typeof height!=='number'||
     (shape==='ball'?typeof r!=='number':typeof halfX!=='number'||typeof halfZ!=='number'))
    throw RangeError('Invalid solid fluid geometry')
  return validateSolidFluidGeometry(shape==='ball'?{type:R.ShapeType.Ball,radius:Math.fround(r)}:
    {type:R.ShapeType.Cuboid,halfExtents:{x:Math.fround(halfX),y:Math.fround(height/2),z:Math.fround(halfZ)}},Math.fround(mass),maxDensity)
}

export function rigidWorld(field, { extent = field.step * field.resolution / 2, terrainExtent = extent, limit = 120, staticOnly = false, streamedTerrain = false, residentKinematics = false, restoreBodies = false, terrainOcclusion = false, bodyLimit = 120, jointLimit = 115, contactHz, articulatedFluid, rigidFluid, articulationBackend=null } = {}) {
  if(articulationBackend!==null&&(articulationBackend.id!=='motor-research-v1'||typeof articulationBackend.createPool!=='function'))throw RangeError('Unknown articulation backend')
  const researchMode=articulationBackend!==null
  if(typeof restoreBodies!=='boolean'||restoreBodies&&staticOnly)throw RangeError('Dynamic host required')
  if(typeof residentKinematics!=='boolean'||residentKinematics&&!streamedTerrain)throw RangeError('Resident proxies require terrain parts')
  if(typeof terrainOcclusion!=='boolean'||terrainOcclusion&&!streamedTerrain)throw RangeError('Terrain occlusion requires streamed terrain')
  if(articulatedFluid!==undefined&&(!articulatedFluid||typeof articulatedFluid.sample!=='function'||articulatedFluid.audit!==undefined&&typeof articulatedFluid.audit!=='boolean'))throw RangeError('Invalid articulated fluid environment')
  if(rigidFluid!==undefined&&(!rigidFluid||typeof rigidFluid.sample!=='function'||
    !Number.isFinite(rigidFluid.maxDensity)||rigidFluid.maxDensity<=0||rigidFluid.maxDensity>2000||
    rigidFluid.audit!==undefined&&typeof rigidFluid.audit!=='boolean'||staticOnly||streamedTerrain||
    articulatedFluid!==undefined||researchMode))throw RangeError('Invalid ordinary rigid fluid environment')
  const solidFluid=rigidFluid===undefined?null:Object.freeze({sample:rigidFluid.sample,maxDensity:rigidFluid.maxDensity,audit:rigidFluid.audit===true})
  if(contactHz!==undefined && (!Number.isFinite(contactHz)||contactHz<1||contactHz>240))throw RangeError('Invalid contact frequency')
  if(!Number.isSafeInteger(bodyLimit)||bodyLimit<0||bodyLimit>120||
    !Number.isSafeInteger(jointLimit)||jointLimit<0||jointLimit>115)throw RangeError('Invalid articulation budget')
  if (!Number.isFinite(extent) || extent <= 0 || !Number.isFinite(terrainExtent) || terrainExtent < extent || (streamedTerrain&&terrainExtent!==extent) || !Number.isSafeInteger(limit) || limit < 1 || limit > 120 || typeof staticOnly!=='boolean'||typeof streamedTerrain!=='boolean'||(staticOnly&&streamedTerrain))
    throw new RangeError('Invalid rigid world bounds')
  const world = new R.World({ x: 0, y: -9.81, z: 0 })
  const events = new R.EventQueue(true)
  const objects = new Map(), ids = new Map(),terrainParts=new Map(),terrainMechanicalProfiles=new Map()
  let disposed = false, steps = 0, fluidFault=null
  let articulated,nativeHeightfield=null
  const live = () => { if (disposed) throw new Error('Rigid world disposed');if(fluidFault)throw new ArticulatedFluidStepFault(fluidFault) }
  const material = (desc, friction, restitution, collisionGroups) => desc
    .setFriction(friction).setRestitution(restitution)
    // No artificial bounce from the terrain. Body/body and boundary contacts
    // may rebound according to the less bouncy surface, preserving ball feel.
    .setRestitutionCombineRule(R.CoefficientCombineRule.Min)
    .setCollisionGroups(collisionGroups)
  try {
    world.timestep = rigidStep
    if(contactHz!==undefined)world.integrationParameters.contact_natural_frequency=contactHz
    world.integrationParameters.numSolverIterations = 8
    world.integrationParameters.maxCcdSubsteps = 2
    const boundary = groups(GROUND, SOLID | GHOST)
    if(!staticOnly&&!streamedTerrain)nativeHeightfield=world.createCollider(material(rapierTerrain(field, terrainExtent, field.resolution), 0.65, 0, boundary))
    // The inner faces lie at the authored map edge. No per-body clamp or
    // second integration; CCD and the same Rapier world own containment.
    const wallHeight = extent * 2
    for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
      const alongX = axis === 'x'
      world.createCollider(material(R.ColliderDesc.cuboid(alongX ? 0.5 : extent + 1, wallHeight, alongX ? extent + 1 : 0.5)
        .setTranslation(alongX ? sign * (extent + 0.5) : 0, 0, alongX ? 0 : sign * (extent + 0.5)), 0.35, 0.55, boundary))
    }
  } catch (error) {
    events.free()
    world.free()
    throw error
  }
  function add({ id, shape, x, y, z, r, height, halfX, halfZ, yaw = 0, dynamic = false, solid = true, mass = 1,
    sensor = false, kinematic = false, friction = shape === 'ball' ? 0.25 : 0.6,
    restitution = shape === 'box' && dynamic ? 0.05 : 0.55, state, fluid }) {
    live()
    if (objects.size >= limit || !Number.isSafeInteger(id) || id < 1 || objects.has(id) ||
        !finite(friction, restitution) || friction < 0 || restitution < 0 || restitution > 1 ||
        typeof sensor !== 'boolean' || (sensor && (dynamic || !solid)) ||
        typeof kinematic !== 'boolean' || (kinematic && (dynamic || !solid || sensor || staticOnly || (streamedTerrain&&!residentKinematics))) ||
        !finite(x, y, z, height, yaw, mass) || height <= 0 || mass <= 0 ||
        Math.abs(x) > extent || Math.abs(z) > extent ||
        !['ball', 'box', 'cylinder'].includes(shape) || (shape !== 'box' && (!finite(r) || r <= 0)) ||
        (shape === 'box' && (!finite(halfX, halfZ) || halfX <= 0 || halfZ <= 0)) ||
        (shape === 'ball' && Math.abs(height - 2 * r) > 1e-8) ||
        typeof dynamic !== 'boolean' || typeof solid !== 'boolean' || (staticOnly&&dynamic)) throw new RangeError('Invalid rigid body')
    if(fluid!==undefined){
      if(!solidFluid||!dynamic||!solid||sensor||kinematic)throw RangeError('Solid fluid profile requires an ordinary dynamic collider')
      validateRigidFluidBody({shape,r,halfX,halfZ,height,mass,fluid},solidFluid.maxDensity)
    }
    if(state!==undefined){
      if(!dynamic||!streamedTerrain&&!restoreBodies)throw Error('Native state requires streamed dynamic body')
      state=validateRigidResidenceState(state)
      if(Math.abs(state.translation.x)>extent||Math.abs(state.translation.z)>extent)throw RangeError('Native state outside bounds')
    }
    const half = height / 2
    const pose = state?{x:state.translation.x,y:state.translation.y-half,z:state.translation.z}:{ x,y,z }
    if (!solid && !dynamic) {
      objects.set(id, { pose, height, dynamic, solid })
      return
    }
    const q = rotation(yaw)
    const desc = shape === 'box' ? R.ColliderDesc.cuboid(halfX, half, halfZ) :
      shape === 'ball' ? R.ColliderDesc.ball(r) : R.ColliderDesc.cylinder(half, r)
    const group = solid ? groups(SOLID, GROUND | SOLID) : groups(GHOST, GROUND)
    const colliderDesc = material(desc, friction, restitution, group)
    if (sensor) colliderDesc.setSensor(true).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS)
    let body, collider, fluidSegment
    if (dynamic) {
      const bodyDesc = R.RigidBodyDesc.dynamic().setTranslation(x, y + half, z).setRotation(q)
        .setLinearDamping(0.45).setAngularDamping(0.15).setCcdEnabled(true).setSoftCcdPrediction(0.6)
      // The box pilot is translation-only. Yaw remains the authored angle;
      // the existing renderer and character query proxies do not tumble.
      if (shape !== 'ball') bodyDesc.lockRotations()
      body = world.createRigidBody(bodyDesc)
      try {
        collider = world.createCollider(colliderDesc.setMass(mass).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body)
        if(state)restoreNativeRigidBody(body,state)
        if(fluid!==undefined){
          // Fluid samples run before the first solver step. Rapier's
          // restored body pose otherwise leaves its collider transform
          // at the authored spawn until the next propagation.
          if(state)world.propagateModifiedBodyPositionsToColliders()
          fluidSegment=createSolidFluidSegment({body,collider,dragCoefficient:fluid.dragCoefficient,maxDensity:solidFluid.maxDensity})
        }
      } catch (error) {
        world.removeRigidBody(body)
        throw error
      }
    } else collider = world.createCollider(colliderDesc.setTranslation(x, y + half, z).setRotation(q))
    ids.set(collider.handle, id)
    objects.set(id, { pose, height, dynamic, solid, body, collider, sensor, kinematic, yaw, lease:null, ...(fluidSegment?{fluidSegment}:{}), ...(researchMode?{shape,r}:{}) })
    if(researchMode&&!body&&!sensor&&!kinematic&&shape==='cylinder')articulated?.revise({x,z,r})
  }
  function addTerrain(id,vertices,indices,mechanical){
    live();if(!streamedTerrain||terrainParts.has(id))throw Error('Invalid streamed rigid terrain add')
    // Static homogeneous terrain has no authored mass; density and work
    // values belong to other material consumers. Preserve original defaults.
    const profile=mechanical===undefined?null:physicalMaterialProfile(mechanical)
    // Native 0.19.3 internal-edge manifold treatment prevents artificial
    // bumps from flat triangle joins while retaining the exact mesh surface.
    const collider=world.createCollider(material(R.ColliderDesc.trimesh(vertices,indices,R.TriMeshFlags.FIX_INTERNAL_EDGES),profile?.friction??.65,profile?.restitution??0,groups(GROUND,SOLID|GHOST)))
    terrainParts.set(id,collider)
    if(profile)terrainMechanicalProfiles.set(id,profile)
  }
  // Read the coefficients from the actual native collider, not from a visual
  // recipe or predicted contact result. Null denotes an unregistered ID.
  function terrainMaterial(id){
    live();const collider=terrainParts.get(id);if(!collider)return null
    const profile=terrainMechanicalProfiles.get(id)??null
    return Object.freeze({mode:profile?'mechanical':'uniform-fallback',profile,friction:collider.friction(),restitution:collider.restitution()})
  }
  function removeTerrain(id){
    live();const collider=terrainParts.get(id);if(!collider)return false
    world.removeCollider(collider,false);terrainParts.delete(id);terrainMechanicalProfiles.delete(id);return true
  }
  function capture(id){live();const item=objects.get(id);return item?.body?captureNativeRigidBody(item.body):null}
  function removeDynamic(id){
    live();const item=objects.get(id);if(!streamedTerrain||!item?.body)return false
    ids.delete(item.collider.handle);world.removeRigidBody(item.body);objects.delete(id);return true
  }
  function pose(id) {
    live()
    const item = objects.get(id)
    if (!item) return null
    if (!item.body || !steps) return { ...item.pose }
    const { x, y, z } = item.body.translation()
    return { x, y: y - item.height / 2, z }
  }
  // A host that has explicitly registered a kinematic proxy can bind one
  // movement owner at a time. Rapier receives the authoritative accepted
  // character pose; dynamic bodies/ordinary static scenery cannot be moved.
  function claimKinematic(id){
    live()
    const item=objects.get(id)
    if(!item?.kinematic||item.lease)throw Error('Kinematic collider unavailable')
    const token={},initial={...item.pose,yaw:item.yaw}
    item.lease=token
    const set=({x,y,z,yaw})=>{
      if(!finite(x,y,z,yaw)||Math.abs(x)>extent||Math.abs(z)>extent)throw RangeError('Invalid kinematic pose')
      item.collider.setTranslation({x,y:y+item.height/2,z})
      item.collider.setRotation(rotation(yaw))
      item.pose={x,y,z};item.yaw=yaw
    }
    return Object.freeze({
      move(p){live();if(item.lease!==token)throw Error('Kinematic lease closed');set(p)},
      read(){live();if(item.lease!==token)throw Error('Kinematic lease closed')
        const {x,y,z}=item.collider.translation()
        return {x,y:y-item.height/2,z,yaw:item.yaw}
      },
      dispose(){if(disposed||item.lease!==token)return;set(initial);item.lease=null},
    })
  }
  function supported(id) {
    live()
    const item = objects.get(id)
    if (!item?.dynamic || !item.solid) return false
    // Creation has not advanced the world yet; an authored ground body may
    // receive its first manual impulse without spending a hidden frame.
    if (!steps) return Math.abs(item.pose.y - field.height(item.pose.x, item.pose.z)) < 0.015
    let grounded = false
    world.contactPairsWith(item.collider, other => {
      world.contactPair(item.collider, other, (manifold, flipped) => {
        // The manifold normal is oriented from its first collider to its
        // second; flipped indicates Rapier stored the opposite of our query
        // order. Only an upward normal toward this body can support it.
        const upward = (flipped ? 1 : -1) * manifold.normal().y
        if (manifold.numSolverContacts() > 0 && upward > 0.4) grounded = true
      })
    })
    return grounded
  }
  function impulseProposal(id,x,z) {
    live()
    if (!finite(x, z)) throw new TypeError('Invalid rigid impulse')
    const item = objects.get(id)
    if (!item?.body || !item.solid) return false
    // Bound externally submitted movement, including tiny scaled blocks.
    // This caps the resulting requested horizontal speed, not the simulated
    // position or contacts: Rapier remains the only integrator.
    const mass = item.body.mass(), velocity = item.body.linvel()
    const vx = velocity.x + x / mass, vz = velocity.z + z / mass
    const speed = Math.hypot(vx, vz)
    if (!Number.isFinite(speed)) throw new RangeError('Rigid impulse outside bounds')
    const scale = Math.min(1, 140 / (speed || 1))
    return {item,velocity:{x:vx*scale,y:velocity.y,z:vz*scale},impulse:{x:(vx*scale-velocity.x)*mass,y:0,z:(vz*scale-velocity.z)*mass}}
  }
  function predictImpulseState(id,x,z){
    const p=impulseProposal(id,x,z);return p?validateRigidResidenceState({...captureNativeRigidBody(p.item.body),linear:p.velocity,sleeping:false}):null
  }
  function impulse(id,x,z){
    const p=impulseProposal(id,x,z);if(!p)return false
    p.item.body.applyImpulse(p.impulse,true);return true
  }
  // Apply a continuous force for exactly one fixed tick.
  function force(id, x, y, z) {
    live()
    if (!finite(x, y, z)) throw new TypeError('Invalid force')
    const item = objects.get(id)
    if (!item?.body) return false
    item.body.applyImpulse({ x: x * rigidStep, y: y * rigidStep, z: z * rigidStep }, true)
    return true
  }
  const emptyFluid=Object.freeze([])
  let lastFluid=emptyFluid,lastRigidFluidTime=null
  function ordinaryBefore(tick,clock){
    if(!solidFluid)return null
    const parts=[...objects.entries()].filter(([,part])=>part.fluidSegment)
    if(!parts.length)return null
    if(!clock||!finite(clock.time,clock.swell)||clock.time<0||clock.swell<0||
      lastRigidFluidTime!==null&&(clock.time<=lastRigidFluidTime||
        Math.abs(clock.time-(lastRigidFluidTime+rigidStep))>Math.max(1e-9,Math.abs(clock.time)*Number.EPSILON*8)))
      throw RangeError('Missing ordinary rigid fluid fixed clock')
    const segments=parts.map(([,part])=>part.fluidSegment)
    const prior=solidFluid.audit?parts.map(([,part])=>({force:part.body.userForce(),torque:part.body.userTorque()})):null
    // Query all shapes before the first force/impulse; a bad sampler is
    // retryable at the same tick, a native staging failure is not.
    const batch=prepareFluidBatch(segments,{tick,time:clock.time,swell:clock.swell,sample:solidFluid.sample})
    let staged=false
    try{
      batch.stage();staged=true
      const receipts=batch.commit().map((r,i)=>({id:parts[i][0],volume:segments[i].displacedVolume,...r}))
      lastRigidFluidTime=clock.time
      return {batch,receipts,verifyCleanup:prior?()=>{
        for(let i=0;i<parts.length;i++){
          const {body}=parts[i][1],f=body.userForce(),t=body.userTorque(),p=prior[i]
          receipts[i].forceResidual=Math.hypot(f.x-p.force.x,f.y-p.force.y,f.z-p.force.z)
          receipts[i].torqueResidual=Math.hypot(t.x-p.torque.x,t.y-p.torque.y,t.z-p.torque.z)
        }
      }:undefined}
    }catch(error){
      let cause=error
      if(staged)try{batch.finish()}catch(cleanup){cause=new AggregateError([error,cleanup],'Ordinary fluid stage cleanup failed')}
      throw new ArticulatedFluidStepFault(cause)
    }
  }
  function integrate(){
    // Opt-in, isolated pilot only. Tighten the same contact rows as the
    // feet take load, then restore both parameters even on a failed step.
    const transfer=!researchMode&&contactHz!==undefined&&articulated?.transferringLoad&&
      world.bodies.len()===articulated.count
    if(!transfer&&(!researchMode||!articulated?.preciseContacts))return world.step(events,articulated?.hooks)
    const params=world.integrationParameters,previous=params.normalizedAllowedLinearError
    const press=transfer||(contactHz!==undefined&&articulated.pressing)
    params.normalizedAllowedLinearError=0
    try{if(press)params.contact_natural_frequency=Math.min(240,2*contactHz);world.step(events,articulated.hooks)}
    finally{if(press)params.contact_natural_frequency=contactHz;params.normalizedAllowedLinearError=previous}
  }
  function step(onTrigger,fluidClock) {
    live()
    let fluid
    try{fluid=solidFluid?ordinaryBefore(steps,fluidClock):articulated?.before(steps,fluidClock)}
    catch(error){if(error instanceof ArticulatedFluidStepFault)fluidFault=error;throw error}
    if(fluid){
      let failure
      try{integrate()}catch(error){failure=error}
      try{fluid.batch.finish();fluid.verifyCleanup?.()}catch(error){
        failure=failure?new AggregateError([failure,error],'Native fluid step and cleanup failed'):error
      }
      if(failure){fluidFault=failure;throw new ArticulatedFluidStepFault(failure)}
    }else integrate()
    lastFluid=fluid?.receipts??emptyFluid
    steps++
    articulated?.after(steps-1)
    let contacts = 0
    const triggers = []
    events.drainCollisionEvents((a, b, started) => {
      const first = ids.get(a), second = ids.get(b)
      // A jointed lease has no authored gameplay ID. Never emit a trigger
      // with an undefined target or count a lease as an authored object.
      if (articulated?.owns(a) || articulated?.owns(b)) return
      const sensor = objects.get(first)?.sensor ? first : objects.get(second)?.sensor ? second : null
      if (sensor != null) {
        if (onTrigger) triggers.push({ sensor, body: first === sensor ? second : first, entered: started })
      } else if (started) contacts++
    })
    for (const trigger of triggers) onTrigger(trigger)
    return contacts
  }
  // Existing object-only LOS remains the default. A host that certifies its
  // monolithic surface as exposed physical terrain may explicitly request the
  // same native heightfield collider (not a second world or a height sampler).
  // Streamed terrain and walk-support caps require separate host authority.
  function clearSegment(from,to,except=null,options) {
    if(disposed||!from||!to||!finite(from.x,from.y,from.z,to.x,to.y,to.z))return false
    const withHeightfield=options?.terrain==='native-heightfield'
    if(options!==undefined&&(!withHeightfield||!nativeHeightfield?.isValid()||
      [from.x,from.z,to.x,to.z].some(v=>Math.abs(v)>terrainExtent)))return false
    const direction={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
    if(!finite(direction.x,direction.y,direction.z))return false
    if(Math.hypot(direction.x,direction.y,direction.z)<1e-8)return true
    const ray=new R.Ray(from,direction)
    if(withHeightfield){
      const hit=nativeHeightfield.castRay(ray,1,true)
      if(Number.isFinite(hit)&&hit>=0&&hit<=1)return false
    }
    if(terrainOcclusion)for(const collider of terrainParts.values()){
      const hit=collider.castRay(ray,1,true)
      if(hit>=0&&hit<=1)return false
    }
    for(const [id,item] of objects){
      if(item.retired||id===except||!item.solid||item.sensor||!item.collider)continue
      const hit=item.collider.castRay(ray,1,true)
      if(hit>=0&&hit<=1)return false
    }
    return true
  }
  // Strict, direct native occupancy query for rectangular edit bounds.
  // Articulated leases are deliberately not implied by authored object IDs:
  // reject an edit conservatively when any such unenumerated lease is live.
  function occupiesBounds({min,max}={}){
    live()
    if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3||
      !finite(...min,...max)||min.some((v,i)=>v>=max[i]))throw RangeError('Invalid native occupancy bounds')
    if(articulated?.count)return true
    const h=min.map((v,i)=>(max[i]-v)/2),m=min.map((v,i)=>v+h[i])
    if(!finite(...h,...m))throw RangeError('Invalid native occupancy bounds')
    const shape=new R.Cuboid(...h),point={x:m[0],y:m[1],z:m[2]},q={x:0,y:0,z:0,w:1}
    for(const item of objects.values()){
      if(item.retired||item.sensor||!item.collider||!item.solid&&!item.dynamic)continue
      if(item.collider.intersectsShape(shape,point,q))return true
    }
    return false
  }
  return {
    // Remove a solid proxy for the rest of this simulation only. Keep
    // its pose so the owner can still release a kinematic lease safely.
    retireProxy(id){
      live()
      const item=objects.get(id)
      if(!item?.solid||item.dynamic||item.sensor||item.retired)return false
      item.collider.setEnabled(false)
      item.retired=true
      return true
    },
    ...(researchMode?{removeFixedCylinder(id){
      live();if(!researchMode)return false
      const item=objects.get(id)
      if(!item?.solid||item.shape!=='cylinder'||item.body||item.sensor||item.kinematic)return false
      const {collider,pose,r}=item
      ids.delete(collider.handle);world.removeCollider(collider,true);objects.delete(id);articulated?.revise({...pose,r});return true
    },
    hasArticulation(id){return articulated?.has(id)??false}}:{}),
    add, pose, claimKinematic, supported, impulse, force, step, clearSegment, occupiesBounds,
    attachBody(options) {
      live()
      if(staticOnly)throw Error('Static host cannot own a dynamic body')
      if(solidFluid)throw Error('Ordinary fluid host cannot own an articulated lease')
      articulated ??= (researchMode?articulationBackend.createPool:bodyPool)(world, bodyLimit, () => !disposed && steps>0, jointLimit, articulatedFluid)
      return articulated.attach(options)
    },
    canAttachBody(count){
      return !disposed&&!fluidFault&&!staticOnly&&!solidFluid&&Number.isInteger(count)&&count>0&&count<=24&&
        (articulated?.count??0)+count<=bodyLimit&&(articulated?.joints??0)+count-1<=jointLimit
    },
    get articulatedFluidReceipt(){return structuredClone(solidFluid?emptyFluid:lastFluid)},
    get rigidFluidReceipt(){return structuredClone(solidFluid?lastFluid:emptyFluid)},
    get articulatedJoints(){return articulated?.joints ?? 0},
    get articulatedCount() { return articulated?.count ?? 0 },
    addTerrain,removeTerrain,terrainMaterial,capture,removeDynamic,predictImpulseState,get terrainCount(){return terrainParts.size},
    get size() { return objects.size },
    dispose() {
      if (disposed) return
      disposed = true
      articulated?.dispose()
      objects.clear()
      ids.clear();terrainParts.clear();terrainMechanicalProfiles.clear()
      events.free()
      world.free()
    },
  }
}
