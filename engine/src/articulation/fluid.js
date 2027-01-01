// Optional native articulated fluid response. No world, clocks, pose writes
// or recovery policy here. The host owns environment and fixed tick; native
// Rapier owns the only integration. Calibrate displaced volume per segment:
// overlapping collision proxies must not be summed as anatomical volume.
import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'

const PI=Math.PI, MAX_DENSITY=2000, MAX_BUOYANCY_RATIO=4
const finite=(...values)=>values.every(Number.isFinite)
const vector=v=>v&&finite(v.x,v.y,v.z)
const clamp01=x=>Math.min(1,Math.max(0,x))
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const positive=x=>Number.isFinite(x)&&x>0

// The existing river/wading contract reports water depth above the feet;
// ask at terrain support (y/support=0), not at the segment's y. The result
// already includes waves and returns zero on dry banks, bridge/ice. Its
// authored horizontal current is used directly, not the KCC drift fraction.
// This does not invent wave orbital velocities or water under excluded decks.
// Shallow water is explicit: use the host's existing, sealed basin, not
// a second fluid plane or an implicit fallback from the river authority.
export function fieldFluidSampler(field,{density=1000,waterSource='river'}={}){
  const shallow=waterSource==='shallow',water=shallow?field?.shallowWater:field
  if(!['river','shallow'].includes(waterSource)||typeof field?.height!=='function'||
    typeof water?.submerged!=='function'||(shallow&&(field.riverWater!=null||typeof water.surface!=='function'))||
    !positive(density)||density>MAX_DENSITY)throw RangeError('Invalid fluid field')
  const current=water.current??[0,0]
  if(!Array.isArray(current)||current.length!==2||!finite(...current)||Math.hypot(...current)>100)
    throw RangeError('Invalid fluid current')
  const velocity=Object.freeze({x:current[0],y:0,z:current[1]})
  return (x,z,time,swell=1)=>{
    if(!finite(x,z,time,swell)||swell<0)throw RangeError('Invalid fluid sample clock')
    if(shallow&&(field.shallowWater!==water||field.riverWater!=null))
      throw RangeError('Shallow fluid authority changed; recreate sampler')
    const depth=water.submerged({x,z,y:0,support:0,grounded:true,vy:0},time,swell)
    if(!Number.isFinite(depth)||depth<0)throw RangeError('Invalid submerged depth')
    if(depth===0)return null
    const surface=field.height(x,z)+depth
    if(!Number.isFinite(surface))throw RangeError('Invalid fluid surface')
    if(shallow){
      const native=water.surface(x,z,time,swell)
      if(!Number.isFinite(native)||Math.abs(surface-native)>1e-6)
        throw RangeError('Shallow fluid bed mismatch')
    }
    return {surface,density,velocity}
  }
}

// Small deterministic volume quadrature in the native collider's own frame.
// Weights sum to the analytic shape volume and approximate first/second
// moments. Partial immersion/shores are quadrature, not a mesh clipping claim.
// At most 24 sites for the three collider types used by bodyPool.
function shapeModel(shape){
  const sites=[]
  const add=(x,y,z,volume)=>{if(volume>0)sites.push({p:V(x,y,z),volume})}
  let volume,verticalRadius,area,ballRadius
  if(shape.type===R.ShapeType.Ball){
    const r=shape.radius
    if(!positive(r))throw RangeError('Invalid fluid ball')
    volume=4*PI*r**3/3;ballRadius=r
    const at=r*Math.sqrt(3/5)
    for(const [x,y,z] of [[at,0,0],[-at,0,0],[0,at,0],[0,-at,0],[0,0,at],[0,0,-at]])add(x,y,z,volume/6)
    verticalRadius=()=>r
    area=()=>PI*r*r
  }else if(shape.type===R.ShapeType.Capsule){
    const r=shape.radius,h=shape.halfHeight
    if(!positive(r)||!Number.isFinite(h)||h<0)throw RangeError('Invalid fluid capsule')
    const cylinder=2*h*PI*r*r,hemisphere=2*PI*r**3/3
    volume=cylinder+2*hemisphere
    const radial=r/Math.SQRT2,radialCap=r*Math.sqrt(2/5)
    const axialMean=3/8,axialSpread=Math.sqrt(1/5-axialMean**2)
    for(const side of [-1,1]){
      if(cylinder>0)for(const [x,z] of [[radial,0],[-radial,0],[0,radial],[0,-radial]])add(x,side*h/Math.sqrt(3),z,cylinder/8)
      for(const u of [axialMean-axialSpread,axialMean+axialSpread])
        for(const [x,z] of [[radialCap,0],[-radialCap,0],[0,radialCap],[0,-radialCap]])add(x,side*(h+r*u),z,hemisphere/8)
    }
    verticalRadius=localUp=>r+h*Math.abs(localUp.y)
    area=localDir=>PI*r*r+4*r*h*Math.sqrt(Math.max(0,1-localDir.y**2))
  }else if(shape.type===R.ShapeType.Cuboid){
    const h=shape.halfExtents
    if(!h||![h.x,h.y,h.z].every(positive))throw RangeError('Invalid fluid cuboid')
    volume=8*h.x*h.y*h.z
    for(const sx of [-1,1])for(const sy of [-1,1])for(const sz of [-1,1])
      add(sx*h.x/Math.sqrt(3),sy*h.y/Math.sqrt(3),sz*h.z/Math.sqrt(3),volume/8)
    verticalRadius=localUp=>Math.abs(localUp.x)*h.x+Math.abs(localUp.y)*h.y+Math.abs(localUp.z)*h.z
    area=localDir=>4*(Math.abs(localDir.x)*h.y*h.z+Math.abs(localDir.y)*h.x*h.z+Math.abs(localDir.z)*h.x*h.y)
  }else throw RangeError('Unsupported articulated fluid shape')
  if(!positive(volume)||volume>100||sites.length===0||sites.length>24)throw RangeError('Invalid fluid geometry volume')
  for(const site of sites){
    site.weight=site.volume/volume
    // Smoothing radius is the equivalent-volume cell's radius, not an
    // extra collision surface; true collider vertical support still bounds it.
    site.thickness=Math.cbrt(3*site.volume/(4*PI))
  }
  return {sites,volume,verticalRadius,area,ballRadius}
}

// Only after native staging begins can a failure consume a segment tick
// or irreversible impulse. The owning world must stop until disposed.
export class ArticulatedFluidStepFault extends Error {
  constructor(cause){super('Native articulated fluid integration failed; dispose owning world',{cause});this.name='ArticulatedFluidStepFault'}
}
// Single-collider solid: its native geometric volume is the displaced
// volume. This path never substitutes anatomical/calibrated proxy volume.
export function validateSolidFluidGeometry(shape,mass,maxDensity=MAX_DENSITY){
  if(!shape||![R.ShapeType.Ball,R.ShapeType.Cuboid].includes(shape.type)||
     !positive(mass)||!positive(maxDensity)||maxDensity>MAX_DENSITY)
    throw RangeError('Invalid solid fluid geometry')
  const volume=shapeModel(shape).volume
  if(maxDensity*volume>mass*MAX_BUOYANCY_RATIO)throw RangeError('Unbounded displaced volume relative to geometry/mass')
  return volume
}
export function createSolidFluidSegment({body,collider,dragCoefficient,maxDensity}){
  if(!body||!collider)throw RangeError('Invalid solid fluid body')
  const displacedVolume=validateSolidFluidGeometry(collider.shape,body.mass(),maxDensity)
  return createFluidSegment({body,collider,displacedVolume,dragCoefficient,maxDensity})
}
const receiptZero=()=>({wetVolume:0,displacedMass:0,center:null,current:null,buoyancyImpulse:0,dragImpulse:[0,0,0],dragWork:0})

// Precompute once per native segment. The physical volume is mandatory and
// versioned by the anatomy/host, rather than guessing from overlapping
// collision proxies. Density ratio bounds acceleration without a lift target.
export function createFluidSegment({body,collider,displacedVolume,dragCoefficient,step=1/60,gravity=9.81,maxDensity=MAX_DENSITY}){
  if(!body?.isDynamic?.()||!collider||collider.isSensor()||collider.parent()?.handle!==body.handle||
    !positive(displacedVolume)||!finite(dragCoefficient,step,gravity)||dragCoefficient<0||dragCoefficient>3||
    step<=0||step>1/30||gravity<0||gravity>30||!positive(maxDensity)||maxDensity>MAX_DENSITY)throw RangeError('Invalid fluid segment')
  const model=shapeModel(collider.shape), mass=body.mass()
  if(!positive(mass)||displacedVolume>model.volume*4||maxDensity*displacedVolume>mass*MAX_BUOYANCY_RATIO)
    throw RangeError('Unbounded displaced volume relative to geometry/mass')
  let lastTick=-1,pending=null,prepared=null
  const q=new Quaternion(),inv=new Quaternion(),at=V(),world=V(),up=V(0,1,0),center=V(),current=V(),relative=V(),localDir=V()
  // One host-authorized application per fixed tick. Query every site before
  // any native impulse, so an invalid sampler cannot apply a partial force.
  function prepare({tick,time,swell=1,sample}){
    if(prepared||pending||!Number.isSafeInteger(tick)||tick<=lastTick||!finite(time,swell)||swell<0||typeof sample!=='function'||
      !body.isValid()||!collider.isValid()||body.mass()!==mass)throw RangeError('Invalid or repeated fluid tick')
    at.copy(collider.translation());q.copy(collider.rotation());inv.copy(q).invert()
    if(!vector(at)||!finite(q.x,q.y,q.z,q.w)||Math.abs(q.lengthSq()-1)>1e-4)throw RangeError('Invalid native fluid transform')
    const extent=model.verticalRadius(up.clone().applyQuaternion(inv)),low=at.y-extent,high=at.y+extent
    let wetVolume=0,displacedMass=0,uniform=null,uniformPlane=!!model.ballRadius
    center.set(0,0,0);current.set(0,0,0)
    for(const site of model.sites){
      world.copy(site.p).applyQuaternion(q).add(at)
      const fluid=sample(world.x,world.z,time,swell)
      if(fluid==null){uniformPlane=false;continue}
      if(!Number.isFinite(fluid.surface)||!positive(fluid.density)||fluid.density>maxDensity||
         !vector(fluid.velocity)||Math.hypot(fluid.velocity.x,fluid.velocity.y,fluid.velocity.z)>100)
        throw RangeError('Invalid native fluid sample')
      if(uniformPlane){
        if(!uniform)uniform={surface:fluid.surface,density:fluid.density,velocity:{...fluid.velocity}}
        else if(uniform.surface!==fluid.surface||uniform.density!==fluid.density||
          uniform.velocity.x!==fluid.velocity.x||uniform.velocity.y!==fluid.velocity.y||uniform.velocity.z!==fluid.velocity.z)uniformPlane=false
      }
      const f=fluid.surface<=low?0:fluid.surface>=high?1:
        clamp01((fluid.surface-world.y+site.thickness)/(2*site.thickness))
      if(f===0)continue
      const volume=displacedVolume*site.weight*f,dm=fluid.density*volume
      wetVolume+=volume;displacedMass+=dm
      center.addScaledVector(world,dm)
      current.addScaledVector(fluid.velocity,dm)
    }
    // For a sphere in a uniform horizontal fluid, use the exact spherical
    // cap volume and first moment (no quadrature approximation needed).
    // Shoreline or nonuniform waves fall back to bounded sample cells.
    if(uniformPlane&&uniform){
      const r=model.ballRadius,u=Math.max(-r,Math.min(r,uniform.surface-at.y)),h=u+r
      const cap=PI*h*h*(r-h/3)
      wetVolume=displacedVolume*clamp01(cap/model.volume)
      displacedMass=uniform.density*wetVolume
      if(displacedMass>0){
        const moment=-PI*(r*r-u*u)**2/4
        center.copy(at).add(V(0,moment/cap,0)).multiplyScalar(displacedMass)
        current.copy(uniform.velocity).multiplyScalar(displacedMass)
      }
    }
    // All environment samples validated before even the first native write.
    // Keep the planned values private; a batch can prepare every segment
    // and cancel all plans if a later sampler fails.
    const plan=Object.freeze({tick})
    if(displacedMass===0){prepared={plan,receipt:receiptZero(),force:V(),torque:V(),drag:V()};return plan}
    center.divideScalar(displacedMass);current.divideScalar(displacedMass)
    relative.copy(body.linvel()).sub(current)
    const speed=relative.length(), density=displacedMass/wetVolume
    if(!finite(speed,density,wetVolume,displacedMass)||!vector(center)||!vector(current)){
      throw RangeError('Invalid wet native state')
    }
    let drag=0,dragWork=0
    if(speed>0&&dragCoefficient>0){
      localDir.copy(relative).divideScalar(speed).applyQuaternion(inv)
      const wettedArea=model.area(localDir)*Math.min(1,wetVolume/displacedVolume)
      // Drag acts at COM (linear damping); no artificial angular damping.
      // Cap the impulse to one tick's relative momentum so drag cannot
      // reverse relative velocity or add relative kinetic energy.
      drag=Math.min(mass*speed,.5*density*dragCoefficient*wettedArea*speed*speed*step)
      dragWork=-speed*drag+drag*drag/(2*mass)
    }
    const lift=displacedMass*gravity*step
    const force=V(0,lift/step,0),torque=center.clone().sub(body.worldCom()).cross(force)
    const dragDelta=speed>0?relative.clone().multiplyScalar(-drag/speed):V()
    const receipt={wetVolume,displacedMass,center:center.toArray(),current:current.toArray(),buoyancyImpulse:lift,
      dragImpulse:dragDelta.toArray(),dragWork}
    prepared={plan,force,torque,drag:dragDelta,receipt}
    return plan
  }
  function cancel(plan){
    if(!prepared||prepared.plan!==plan)throw RangeError('Unmatched fluid plan')
    prepared=null
  }
  // Stage only continuous forces first. Batch callers may stage every
  // segment before applying any irreversible native impulse. A failed host
  // integration must abort, not report a completed step or continue.
  function stage(plan){
    if(pending||!prepared||prepared.plan!==plan)throw RangeError('Unmatched fluid plan')
    const proposal=prepared
    prepared=null
    if(!body.isValid()||!collider.isValid()||body.mass()!==mass)throw RangeError('Invalid native fluid stage')
    lastTick=plan.tick
    pending={tick:plan.tick,plan,force:null,torque:null,proposal,committed:false}
    let completed=false
    try{
      const {force,torque}=proposal
      if(force.lengthSq()>0){
        const oldForce=V().copy(body.userForce()),oldTorque=V().copy(body.userTorque())
        // Record the actual f32 contribution even if a native write throws.
        try{body.addForce(force,true)}finally{pending.force=V().copy(body.userForce()).sub(oldForce)}
        if(torque.lengthSq()>0){
          try{body.addTorque(torque,true)}finally{pending.torque=V().copy(body.userTorque()).sub(oldTorque)}
        }
      }
      completed=true
    }finally{if(!completed)finish(plan.tick)}
  }
  function commit(plan){
    if(!pending||pending.plan!==plan||pending.committed)throw RangeError('Unmatched fluid commit')
    const {drag,receipt}=pending.proposal
    if(drag.lengthSq()>0)body.applyImpulse(drag,true)
    pending.committed=true
    return receipt
  }
  function apply(input){
    const plan=prepare(input)
    stage(plan)
    let completed=false
    try{const receipt=commit(plan);completed=true;return receipt}
    finally{if(!completed)finish(plan.tick)}
  }
  // The host must call this in finally around its sole native world.step.
  // If native cleanup fails, retain the remaining token rather than claim
  // success or allow another tick to stack a persistent force.
  function finish(tick){
    if(!pending||pending.tick!==tick)throw RangeError('Unmatched fluid step')
    if(!body.isValid()){pending=null;return}
    try{
      if(pending.force?.lengthSq()>0)body.addForce(pending.force.clone().negate(),false)
      pending.force=null
    }finally{
      if(pending.torque?.lengthSq()>0)body.addTorque(pending.torque.clone().negate(),false)
      pending.torque=null
      if(!pending.force)pending=null
    }
  }
  return {prepare,cancel,stage,commit,apply,finish,geometryVolume:model.volume,sites:model.sites.length,displacedVolume}
}

// One all-segment transaction for an existing native fixed-step host. A
// malformed sample fails before ANY segment has a native force or impulse.
// Force staging is reversible; if the native solver or irreversible drag
// dispatch throws, abort the owning world rather than advance/retry it.
export function prepareFluidBatch(segments,input){
  if(!Array.isArray(segments)||segments.length>120||new Set(segments).size!==segments.length)
    throw RangeError('Invalid fluid batch')
  const plans=[]
  try{for(const segment of segments)plans.push({segment,plan:segment.prepare(input)})}
  catch(error){for(const {segment,plan} of plans.reverse())segment.cancel(plan);throw error}
  let state='prepared',staged=[]
  const cancel=()=>{
    if(state!=='prepared')throw RangeError('Unmatched fluid batch')
    for(const {segment,plan} of plans)segment.cancel(plan)
    state='finished'
  }
  function stage(){
    if(state!=='prepared')throw RangeError('Unmatched fluid batch')
    try{
      for(let i=0;i<plans.length;i++){
        const entry=plans[i]
        try{entry.segment.stage(entry.plan)}catch(error){
          // The segment stage cleans its own forces on native failure;
          // remaining segments are still pure plans and are discarded.
          for(const {segment,plan} of plans.slice(i+1))segment.cancel(plan)
          throw error
        }
        staged.push(entry)
      }
      state='staged'
    }catch(error){
      const failures=[error]
      for(const {segment,plan} of staged.reverse()){try{segment.finish(plan.tick)}catch(cleanup){failures.push(cleanup)}}
      state='finished'
      if(failures.length>1)throw new AggregateError(failures,'Fluid stage and cleanup failed')
      throw error
    }
  }
  function commit(){
    if(state!=='staged')throw RangeError('Unmatched fluid batch')
    state='committed'
    return plans.map(({segment,plan})=>segment.commit(plan))
  }
  function finish(){
    if(state!=='staged'&&state!=='committed')throw RangeError('Unmatched fluid batch')
    let failure
    for(const {segment,plan} of staged.reverse()){
      try{segment.finish(plan.tick)}catch(error){failure??=error}
    }
    state='finished';if(failure)throw failure
  }
  return {cancel,stage,commit,finish}
}
