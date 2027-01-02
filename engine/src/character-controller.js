// Rapier is initialized once per application. Worlds own their colliders and
// must be disposed on map change. Public positions are feet-relative-to-field.
import R from '@dimforge/rapier3d-compat'
import { clamp } from './physics.js'
import { surfaceQueries } from './articulation/surface.js'

let ready
export const prepareCharacters = () => (ready ??= R.init())

// One native geometry/pose contract for static KCC solids and projectile
// sweeps. Shape queries are independent of the movement world lifecycle (e.g.
// a headless simulation before its KCC is prepared). No duplicate collider.
function solidPose(o){
  const angle=o.yaw||0
  return {position:{x:o.x,y:(o.bottom+o.top)/2,z:o.z},rotation:{x:0,y:Math.sin(angle/2),z:0,w:Math.cos(angle/2)}}
}
function solidShape(o){
  const half=Math.max(.005,(o.top-o.bottom)/2)
  if(o.mesh)return new R.TriMesh(o.mesh.vertices,o.mesh.indices)
  return o.halfX&&o.halfZ?new R.Cuboid(o.halfX,half,o.halfZ):o.shape==='ball'?new R.Ball(o.r):new R.Cylinder(half,o.r)
}
// Static meshes are immutable buffers by default. A host may revise an
// existing buffer in place by supplying a new nonnegative mesh.revision.
// Compare identities only on ordinary sync frames; validate arrays when
// creating a native shape, never by hashing or walking them per frame.
function meshRevision(o){
  const revision=o.mesh?.revision
  if(revision!==undefined&&(!Number.isSafeInteger(revision)||revision<0))
    throw RangeError('Invalid static mesh revision')
  return revision
}
const solidDimensions=o=>[Math.round((o.top-o.bottom)*1e5),o.r,o.halfX,o.halfZ,o.shape].join('/')
const solidSignature=(o,dimensions)=>[o.x,o.z,o.bottom,o.yaw,dimensions].join('/')
function matchesShape(old,o,dimensions,revision){
  return old?.dimensions===dimensions&&old.hasMesh===!!o.mesh&&
    old.vertices===o.mesh?.vertices&&old.indices===o.mesh?.indices&&old.meshRevision===revision
}
function geometryRecord(o,dimensions,revision,signature,collider){
  return {signature,dimensions,hasMesh:!!o.mesh,vertices:o.mesh?.vertices,indices:o.mesh?.indices,
    meshRevision:revision,collider}
}
function checkedPose(o){
  const pose=solidPose(o)
  if(![...Object.values(pose.position),...Object.values(pose.rotation)].every(Number.isFinite))
    throw RangeError('Invalid static solid pose')
  return pose
}
function createStaticCollider(world,o,{position,rotation}){
  if(o.mesh){
    const {vertices,indices}=o.mesh
    const array=v=>Array.isArray(v)||ArrayBuffer.isView(v)&&!(v instanceof DataView)
    if(!array(vertices)||!array(indices)||vertices.length<9||vertices.length%3||
       indices.length<3||indices.length%3)throw RangeError('Invalid static mesh buffers')
    for(let i=0;i<vertices.length;i++)if(!Number.isFinite(vertices[i]))throw RangeError('Invalid static mesh vertex')
    for(let i=0;i<indices.length;i++)if(!Number.isSafeInteger(indices[i])||indices[i]<0||indices[i]>=vertices.length/3)
      throw RangeError('Invalid static mesh index')
  }
  return world.createCollider(new R.ColliderDesc(solidShape(o))
    .setTranslation(position.x,position.y,position.z).setRotation(rotation))
}
// Query-only native mesh resources. The cache owns no moving bodies, does not
// step a simulation, and never changes the navigation/KCC world. Build each
// static BVH once per mesh identity; release it with the host map.
export function staticSolidContactCache(){
  let world
  const entries=new Map()
  return {
    collider(target,solid){
      const old=entries.get(target),dimensions=solidDimensions(solid),revision=meshRevision(solid),
        signature=solidSignature(solid,dimensions),same=matchesShape(old,solid,dimensions,revision)
      if(same&&old.signature===signature)return old.collider
      const pose=checkedPose(solid)
      if(same){
        old.collider.setTranslation(pose.position)
        old.collider.setRotation(pose.rotation)
        old.signature=signature
        return old.collider
      }
      world??=new R.World({x:0,y:0,z:0})
      // Cook the replacement first: failure still leaves the accepted BVH
      // and its native identity available to the caller.
      const collider=createStaticCollider(world,solid,pose)
      if(old)world.removeCollider(old.collider,false)
      entries.set(target,geometryRecord(solid,dimensions,revision,signature,collider))
      return collider
    },
    dispose(){entries.clear();world?.free();world=undefined}
  }
}
// Optional tool-only native refinement. The sphere cast still owns first
// contact. Signed native proximity only refines its local TOI; no fallback
// surface or approximate material witness is manufactured.
function refineToolContact(shape,position,orientation,ball,start,delta,rotation,local,radius){
 const len=Math.hypot(delta.x,delta.y,delta.z);if(!len||local<=1e-7)return null
 const center=t=>({x:start.x+delta.x*t,y:start.y+delta.y*t,z:start.z+delta.z*t})
 const sample=t=>shape.contactShape(position,orientation,ball,center(t),rotation,.014)
 let t=local,c=sample(t);if(!c)return null
 if(Math.abs(c.distance)>.000025){
  let lo=Math.max(0,t-.009/len),hi=Math.min(1,t+.009/len),a=sample(lo),b=sample(hi)
  if(!a||!b||a.distance<0||b.distance>0)return null
  for(let i=0;i<14;i++){const mid=(lo+hi)/2,m=sample(mid);if(!m||m.distance>0)lo=mid;else hi=mid}
  t=(lo+hi)/2;c=sample(t);if(!c)return null
 }
 const p=c.point1,n=c.normal1,o=center(t)
 if(![p?.x,p?.y,p?.z,n?.x,n?.y,n?.z,c.distance].every(Number.isFinite)||Math.abs(c.distance)>.0001||
   Math.abs(Math.hypot(o.x-p.x,o.y-p.y,o.z-p.z)-radius)>.0001||Math.abs(Math.hypot(n.x,n.y,n.z)-1)>.001)return null
 return {local:t,witness:{x:p.x-position.x,y:p.y-position.y,z:p.z-position.z},normal:{x:n.x,y:n.y,z:n.z}}
}
export function sweepSolidContact(from,to,targets,radius,describe,meshCache,{refineTool=false}={}){
  if(![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z,radius].every(Number.isFinite)||radius<0||radius>4||!targets?.[Symbol.iterator]||typeof describe!=='function')
    throw new TypeError('Invalid native solid contact')
  const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
  const zero={x:0,y:0,z:0},rotation={x:0,y:0,z:0,w:1},ball=radius?new R.Ball(radius):null
  let first=Infinity,body=null,classification=null
  if(typeof refineTool!=='boolean')throw TypeError('Invalid tool refinement policy')
  const refineMargin=refineTool?.009/Math.max(1e-8,Math.hypot(velocity.x,velocity.y,velocity.z)):0
  for(const target of targets){
    const limit=Math.min(1,first+refineMargin),solid=describe(target,{from,to,radius,maxFraction:limit})
    if(!solid)continue
    const classify=solid.mesh?.classify
    if(classify!==undefined&&(typeof classify!=='function'||solid.transient!==true||(solid.yaw||0)!==0))throw new TypeError('Invalid transient surface classifier')
    if(![solid.x,solid.z,solid.bottom,solid.top].every(Number.isFinite)||solid.top<solid.bottom)throw new TypeError('Invalid solid bounds')
    const {position,rotation:orientation}=solidPose(solid)
    // Clip only the query interval to a conservative expanded AABB. Native
    // shape casts across large displacements near rounded cylinder caps can
    // miss with their iterative tolerance; clipping avoids that long empty
    // travel while retaining the exact native narrow phase on the solid.
    const radial=solid.halfX&&solid.halfZ?Math.hypot(solid.halfX,solid.halfZ):solid.r
    const vertical=solid.shape==='ball'&&!(solid.halfX&&solid.halfZ)?solid.r:Math.max(.005,(solid.top-solid.bottom)/2)
    if(!Number.isFinite(radial)||radial<=0||!Number.isFinite(vertical)||vertical<=0)throw new TypeError('Invalid solid dimensions')
    const pad=radius+.001+(refineTool?.009:0)
    let lo=0,hi=limit
    for(const axis of ['x','y','z']){
      const extent=(axis==='y'?vertical:radial)+pad,delta=from[axis]-position[axis],speed=velocity[axis]
      if(!speed){if(Math.abs(delta)>extent){lo=Infinity;break};continue}
      const a=(-extent-delta)/speed,b=(extent-delta)/speed
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b))
    }
    if(lo>hi)continue
    const collider=solid.mesh&&meshCache&&!solid.transient?meshCache.collider(target,solid):null
    const shape=collider?null:solidShape(solid)
    const start={x:from.x+velocity.x*lo,y:from.y+velocity.y*lo,z:from.z+velocity.z*lo}
    const delta={x:velocity.x*(hi-lo),y:velocity.y*(hi-lo),z:velocity.z*(hi-lo)}
    const hit=ball?(collider?collider.castShape(zero,ball,start,rotation,delta,0,1,true):shape.castShape(position,orientation,zero,ball,start,rotation,delta,0,1,true)):null
    const ray=ball?null:new R.Ray(start,delta)
    const rayHit=!ball&&classify?shape.castRayAndGetNormal(ray,position,orientation,1,true):null
    let local=ball?hit?.time_of_impact:classify?rayHit?.timeOfImpact:(collider?collider.castRay(ray,1,true):shape.castRay(ray,position,orientation,1,true))
    if(local==null||local<0||local>1)continue
    const refined=refineTool&&ball&&classify&&solid.transient?refineToolContact(shape,position,orientation,ball,start,delta,rotation,local,radius):null
    if(refined)local=refined.local
    const fraction=lo+local*(hi-lo)
    if(fraction>=first)continue
    first=fraction;body=target
    classification=classify?{classify,position,witness:refined?.witness??hit?.witness1,normal:refined?.normal,featureId:rayHit?.featureId,localTOI:local}:null
  }
  if(body===null)return null
  const result={body,fraction:first,x:from.x+velocity.x*first,y:from.y+velocity.y*first,z:from.z+velocity.z*first}
  if(classification){
    const {classify,position,witness,normal,featureId,localTOI}=classification
    const center={x:result.x-position.x,y:result.y-position.y,z:result.z-position.z}
    const surface=classify({center,witness,featureId,radius,localTOI})
    if(!surface||!['unknown','surface'].includes(surface.status))throw new TypeError('Invalid native surface classification')
    if(surface.status==='surface'){
      const p=surface.point
      if(![p?.x,p?.y,p?.z].every(Number.isFinite)||typeof surface.materialId!=='string')throw new TypeError('Invalid native surface witness')
      result.surface=Object.freeze({...surface,point:Object.freeze({x:p.x+position.x,y:p.y+position.y,z:p.z+position.z})})
      result.contactPoint=result.surface.point
      if(normal)result.contactNormal=Object.freeze(normal)
    }else {const articulation=surface.articulation;if(articulation&&(!Number.isInteger(articulation.group)||articulation.group<1||articulation.group>31||!Number.isFinite(articulation.lever)||articulation.lever<0||articulation.lever>1))throw new TypeError('Invalid native limb classification');result.surface=Object.freeze({status:'unknown',...(articulation?{articulation:Object.freeze({...articulation})}:{})})}
  }
  return result
}

// A single-use native heightfield receipt can reuse samples already produced
// by an authoritative, immutable staged terrain. The caller supplies a
// conservative revision/identity guard; receipts are never a world cache.
const preparedHeightfields=new WeakMap()
export function prepareHeightfieldRows(field,extent,resolution,current){
  if(typeof field?.height!=='function'||!Number.isFinite(extent)||extent<=0||!Number.isInteger(resolution)||resolution<1||resolution>1024||typeof current!=='function')
    throw new TypeError('Invalid prepared heightfield authority')
  const stride=resolution+1, height=field.height, xs=new Float32Array(stride)
  for(let x=0;x<stride;x++)xs[x]=(2*extent*x)/resolution-extent
  let heights=new Float32Array(stride*stride), covered=new Uint8Array(stride),offset,closed=false
  const valid=()=>{try{return field.height===height&&current()===true}catch{return false}}
  const dispose=()=>{closed=true;heights=covered=null}
  const reject=()=>{dispose();return false}
  return Object.freeze({
    // Input is an existing row-major XYZ mesh; output matches Rapier's
    // column-major X/Z ordering. Verify lattice and consistent seam samples.
    // No field.height call, second mesh, or change of world-space transform.
    addRows(vertices,first,last,offsetZ=0){
      if(closed)return false
      if(!(vertices instanceof Float32Array)||!Number.isInteger(first)||!Number.isInteger(last)||first<0||last>resolution||first>=last||
        vertices.length!==(last-first+1)*stride*3||!Number.isFinite(offsetZ)||offset!==undefined&&offset!==offsetZ)return reject()
      offset=offsetZ
      let k=0
      for(let z=first;z<=last;z++){
        const pz=Math.fround((2*extent*z)/resolution-extent+offsetZ),duplicate=covered[z]
        for(let x=0;x<stride;x++,k+=3){
          const y=vertices[k+1],i=x*stride+z
          if(vertices[k]!==xs[x]||vertices[k+2]!==pz||!Number.isFinite(y)||duplicate&&!Object.is(heights[i],y))return reject()
          heights[i]=y
        }
        covered[z]=1
      }
      return true
    },
    finish(){
      if(closed)return null
      if(!covered.every(v=>v===1)||!valid()){dispose();return null}
      const receipt=Object.freeze({})
      preparedHeightfields.set(receipt,{field,extent,resolution,heights,valid})
      dispose();return receipt
    },
    dispose,
  })
}
export function discardPreparedHeightfield(receipt){return preparedHeightfields.delete(receipt)}
function takePreparedHeightfield(field,extent,resolution,receipt){
  const row=preparedHeightfields.get(receipt)
  if(!row)return null
  preparedHeightfields.delete(receipt)
  return row.field===field&&row.extent===extent&&row.resolution===resolution&&row.valid()?row.heights:null
}
function nativeHeightfield(extent,resolution,heights){
  return R.ColliderDesc.heightfield(resolution,resolution,heights,
    {x:2*extent,y:1,z:2*extent},R.HeightFieldFlags.FIX_INTERNAL_EDGES)
}

// Match terrainGrid's diagonal exactly. For application-specific surfaces
// (e.g. a bridge), sample its authoritative walkable height instead.
export function rapierTerrain(field, extent, resolution, preparedTerrain=null) {
  const prepared=takePreparedHeightfield(field,extent,resolution,preparedTerrain)
  if(prepared)return nativeHeightfield(extent,resolution,prepared)
  const stride = resolution + 1
  // Rapier stores heightfield columns in X, rows in Z. Its diagonal
  // matches terrainGrid's (verified by an asymmetric cell regression).
  const heights = new Float32Array(stride * stride)
  for (let i = 0; i <= resolution; i++)
    for (let j = 0; j <= resolution; j++)
      heights[i * stride + j] = field.height(
        (2 * extent * i) / resolution - extent,
        (2 * extent * j) / resolution - extent,
      )
  return nativeHeightfield(extent,resolution,heights)
}

export function characterWorld(field, {
  extent = field.step * field.resolution / 2,
  resolution = field.resolution,
  bounds = { x: extent, z: extent },
  height = 1.8, maxStep = 0.28, snap = 0.16,
  acceleration = 9.81, jumpSpeed = 5.2,
  splitSupport = false,
  streamedTerrain = false,
  terrainOcclusion = false,
  walkableGrounded = false,
  preparedTerrain = null,

} = {}) {
  if(typeof walkableGrounded!=='boolean')throw new TypeError('Invalid walkable support policy')
  if(typeof terrainOcclusion!=='boolean'||terrainOcclusion&&!streamedTerrain)throw RangeError('Terrain occlusion requires streamed terrain')
  const world = new R.World({ x: 0, y: -acceleration, z: 0 })
  let preparedHeights=streamedTerrain?null:takePreparedHeightfield(field,extent,resolution,preparedTerrain)
  const terrainPrepared=!!preparedHeights
  const heightfieldCollider=streamedTerrain?null:world.createCollider(preparedHeights?nativeHeightfield(extent,resolution,preparedHeights):rapierTerrain(field,extent,resolution))
  preparedHeights=null
  const heightfieldBody=heightfieldCollider?Object.freeze({kind:'terrain',id:'heightfield'}):null
  const terrainParts=new Map()
  const offset = 0.015
  function sweepContext(){
    const controller=world.createCharacterController(offset)
    controller.enableAutostep(maxStep,0.15,false)
    controller.enableSnapToGround(snap)
    controller.setMaxSlopeClimbAngle(Math.PI/4)
    controller.setMinSlopeSlideAngle(Math.PI/4)
    const radius=Math.min(0.36,height*0.49)
    const probe=world.createCollider(R.ColliderDesc.capsule(height/2-radius,radius).setSensor(true))
    return {controller,probe,contactSeen:new Set(),supportBall:walkableGrounded?new R.Ball(radius):null}
  }
  const movement=sweepContext(),adoption=sweepContext()
  const {probe}=movement
  const objects = new Map(), contacts = new Map(), movementClearances = new Map()
  let dirty = true, disposed = false
  function addTerrain(id, vertices, indices) {
    if(!streamedTerrain||disposed||terrainParts.has(id))throw new Error('Invalid streamed terrain add')
    const collider=world.createCollider(R.ColliderDesc.trimesh(vertices,indices))
    terrainParts.set(id,collider)
    dirty=true
  }
  function removeTerrain(id) {
    const collider=terrainParts.get(id)
    if(!collider)return false
    world.removeCollider(collider,false)
    terrainParts.delete(id);dirty=true
    return true
  }
  function sync(solids, { retain = null } = {}) {
    // Last descriptor wins, just like the old sequential sync. Native
    // construction is staged before modifying any accepted obstacle or pose.
    const requested=new Map()
    for(const o of solids)requested.set(o.id??o,o)
    const staged=[],moves=[]
    try{
      for(const [id,o] of requested){
        const padding=o.movementPadding??0
        if(!Number.isFinite(padding)||padding<0||padding>0&&(o.mesh||o.halfX||o.halfZ||o.shape==='ball'))
          throw RangeError('Movement padding requires a cylinder and a finite nonnegative distance')
        const dimensions=solidDimensions(o),revision=meshRevision(o),signature=solidSignature(o,dimensions),
          old=objects.get(id),same=matchesShape(old,o,dimensions,revision)&&old.padding===padding
        if(same&&old.signature===signature)continue
        const pose=checkedPose(o)
        if(same){moves.push({old,signature,pose});continue}
        const collider=createStaticCollider(world,o,pose)
        const next={...geometryRecord(o,dimensions,revision,signature,collider),padding}
        staged.push({id,old,next})
        if(padding>0)next.clearance=createStaticCollider(world,{...o,r:o.r+padding},pose)
      }
    }catch(error){
      // No accepted reference or pose was changed and no simulation tick
      // has occurred; discard only the private replacements made so far.
      for(const {next} of staged.reverse()){
        if(next.clearance)world.removeCollider(next.clearance,false)
        world.removeCollider(next.collider,false)
      }
      throw error
    }
    for(const {old,signature,pose} of moves){
      for(const collider of old.clearance?[old.collider,old.clearance]:[old.collider]){
        collider.setTranslation(pose.position)
        collider.setRotation(pose.rotation)
      }
      old.signature=signature
      dirty=true
    }
    function remove(old){
      contacts.delete(old.collider.handle)
      world.removeCollider(old.collider,false)
      if(old.clearance){
        movementClearances.delete(old.clearance.handle)
        world.removeCollider(old.clearance,false)
      }
    }
    for(const {id,old,next} of staged){
      if(old)remove(old)
      objects.set(id,next)
      contacts.set(next.collider.handle,id)
      if(next.clearance)movementClearances.set(next.clearance.handle,id)
      dirty=true
    }
    for(const [id,old] of objects)
      if(!requested.has(id)&&!retain?.has(id)){
        remove(old)
        objects.delete(id)
        dirty=true
      }
    if(dirty){
      // Refit broadphase only when geometry changes, not once per character.
      world.step()
      dirty=false
    }
  }
  const defaultHeight=height
  function resolveMovement({controller,probe,contactSeen,supportBall},body,dt,{dx=body.vx*dt,dz=body.vz*dt,jump=false,descent=0,ramp=false,onContact,onSupport,exceptId,useMovementClearance=false}={}){
    // A registered moving character may exclude only its own known collider.
    // Legacy callers omit the option and preserve the original native query.
    const except=exceptId===undefined?undefined:objects.get(exceptId)?.collider
    if(exceptId!==undefined&&!except)throw Error('Unknown movement collider')
    const filter=except||movementClearances.size?collider=>{
      const handle=collider.handle
      if(handle===except?.handle)return false
      if(movementClearances.has(handle))return useMovementClearance&&(!except||movementClearances.get(handle)!==exceptId)
      return true
    }:undefined
    const x = body.x, z = body.z
    const height=body.bodyPhysics?.height??defaultHeight
    const feet = field.height(x, z) + body.y + (splitSupport ? body.support || 0 : 0)
    const r = Math.min(height * 0.49, body.r)
    if (Math.abs(probe.radius()-r)>1e-7 || Math.abs(probe.halfHeight()-(height/2-r))>1e-7) {
      probe.setRadius(r)
      probe.setHalfHeight(height / 2 - r)
    }
    if(supportBall)supportBall.radius=r
    const wasGrounded = body.grounded ?? body.y === 0
    if (jump && wasGrounded) body.vy = jumpSpeed
    // A grounded re-entry may cross a descending tread. Include
    // the observed drop in this same sweep, subject to normal step limits.
    const drop=wasGrounded&&!jump&&Number.isFinite(descent)?clamp(descent,0,ramp?Math.hypot(dx,dz):maxStep):0
    const deltaY = ((body.vy || 0) - acceleration * dt / 2) * dt - drop
    body.vy = (body.vy || 0) - acceleration * dt
    probe.setTranslation({ x, y: feet + height / 2 + offset, z })
    // Resolve a down-step in two swept segments. A diagonal motion
    // can stick on the lip even if the path above the tread is clear.
    const clear=drop>0&&!world.castShape(probe.translation(),probe.rotation(),
      {x:dx,y:0,z:dz},probe.shape,0,1,false,R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,probe,undefined,filter)
    if(clear)probe.setTranslation({x:x+dx,y:feet+height/2+offset,z:z+dz})
    controller.computeColliderMovement(probe,{x:clear?0:dx,y:deltaY,z:clear?0:dz},R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,filter)
    const m = controller.computedMovement()
    if(clear){m.x+=dx;m.z+=dz}
    if (onContact) {
      const hit = contactSeen;hit.clear()
      for (let i = 0; i < controller.numComputedCollisions(); i++) {
        const c = controller.computedCollision(i), handle=c.collider?.handle,
          id = contacts.get(handle)??movementClearances.get(handle)
        if (id == null || hit.has(id)) continue
        const speed = Math.max(0, -(dx * c.normal1.x + dz * c.normal1.z) / dt)
        if (speed > 0.05) {
          hit.add(id)
          onContact(id, -c.normal1.x * speed, -c.normal1.z * speed)
        }
      }
    }
    // Ignore sub-10-micrometre lateral drift from f32 ground contacts.
    // Preserve the requested heading only when the solver found no wall.
    if (Math.abs(m.x-dx)<1e-5 && Math.abs(m.z-dz)<1e-5) {
      m.x=dx
      m.z=dz
    }
    body.x = clamp(x + m.x, -bounds.x + r, bounds.x - r)
    body.z = clamp(z + m.z, -bounds.z + r, bounds.z - r)
    body.grounded = controller.computedGrounded() && deltaY <= 0

    if (walkableGrounded) {
      // A capsule may report grounded on a wall/lip that has no support for
      // the lower cap. Query that actual cap in the final resolved pose;
      // only the native skin gap is support, not a distant snap candidate.
      const walkable=n=>n&&[n.x,n.y,n.z].every(Number.isFinite)&&n.y>=Math.SQRT1_2-1e-4
      const center={x:body.x,y:feet+m.y+height/2+offset,z:body.z}
      const hit=body.grounded&&world.castShape(
        {x:center.x,y:feet+m.y+r+offset,z:center.z},
        {x:0,y:0,z:0,w:1},{x:0,y:-1,z:0},supportBall,
        0,snap+offset*2,false,R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,probe,undefined,filter)
      let receipt=null
      const accept=(c,source)=>Object.freeze({source,normal:Object.freeze({x:c.normal1.x,y:c.normal1.y,z:c.normal1.z}),
        point:Object.freeze({x:c.witness1.x,y:c.witness1.y,z:c.witness1.z})})
      const witness=c=>c?.witness1&&c?.witness2&&[c.witness1.x,c.witness1.y,c.witness1.z,c.witness2.x,c.witness2.y,c.witness2.z].every(Number.isFinite)
      if(hit&&witness(hit)&&walkable(hit.normal1)&&hit.witness2.y<=1e-4&&hit.time_of_impact<=offset*2+1e-4)
        receipt=accept(hit,'lower-cap')
      if(body.grounded&&!receipt){
        // A side overlap can mask the lower cap in a down cast. Accept
        // only an actual lower-cap collision still close to the final pose.
        for(let i=0;i<controller.numComputedCollisions();i++){
          const c=controller.computedCollision(i)
          if(!witness(c)||!walkable(c.normal1)||!c.translationDeltaApplied||![c.translationDeltaApplied.x,c.translationDeltaApplied.y,c.translationDeltaApplied.z].every(Number.isFinite))continue
          const origin=probe.translation(),at={x:origin.x+c.translationDeltaApplied.x,y:origin.y+c.translationDeltaApplied.y,z:origin.z+c.translationDeltaApplied.z}
          if(c.witness2.y-at.y>-height/2+r+1e-4)continue
          const distance=Math.hypot(c.witness1.x-c.witness2.x-center.x+at.x,c.witness1.y-c.witness2.y-center.y+at.y,c.witness1.z-c.witness2.z-center.z+at.z)
          if(distance<=offset*2+1e-4){receipt=accept(c,'resolved-contact');break}
        }
      }
      body.grounded=!!receipt
      onSupport?.(receipt?.normal??null,receipt)
    } else if (onSupport) {
      // The KCC snap-to-ground path can report grounded without a computed
      // collision (especially descending slopes). Query the actual final
      // capsule against the same native colliders within the snap distance.
      // Not a synthetic height derivative or another movement.
      const hit=body.grounded&&world.castShape(
        {x:body.x,y:feet+m.y+height/2+offset,z:body.z},
        {x:0,y:0,z:0,w:1},{x:0,y:-1,z:0},probe.shape,
        0,snap+offset*2,false,R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,probe,undefined,filter)
      const walkable=n=>n&&[n.x,n.y,n.z].every(Number.isFinite)&&n.y>=Math.SQRT1_2-1e-4
      let n=hit?.normal1
      // Initial overlap with an edge can yield a different cast normal
      // than the support already accepted by the KCC. In that case use
      // its actual walkable collision, preferring the same collider.
      if(body.grounded&&!walkable(n)){
        n=null
        let same=null
        for(let i=0;i<controller.numComputedCollisions();i++){
          const c=controller.computedCollision(i)
          if(!walkable(c?.normal1))continue
          n=c.normal1
          if(hit&&c.collider?.handle===hit.collider?.handle)same=n
        }
        n=same??n
      }
      onSupport(walkable(n)?{x:n.x,y:n.y,z:n.z}:null)
    }
    if (body.grounded || (deltaY > 0 && m.y < deltaY - 0.001)) body.vy = 0

    // A genuine upward-facing native obstruction can also stop downward
    // travel without becoming walkable support (e.g. a narrow wedge).
    // Retain resolved vertical speed only when the loss exceeds the native skin.
    // A tiny deflection from a near-vertical wall must not erase gravity.
    if(walkableGrounded&&!body.grounded&&deltaY<0&&m.y>deltaY+offset){
      let blocked=false
      for(let i=0;i<controller.numComputedCollisions();i++){
        const n=controller.computedCollision(i)?.normal1
        if(n&&Number.isFinite(n.y)&&n.y>1e-4){blocked=true;break}
      }
      if(blocked)body.vy=Math.max(body.vy,Math.min(0,m.y/dt))
    }
    const relative = feet + m.y - field.height(body.x, body.z)
    body.support = body.grounded ? relative : 0
    body.y = splitSupport && body.grounded ? 0 : relative
    body.moving = Math.hypot(body.x - x, body.z - z) / dt
    if (body.moving > 0.01) body.travel = Math.atan2(body.x - x, z - body.z)
  }
  function step(body,dt,options){
    if(disposed||!(dt>0))return
    if(dirty){world.step();dirty=false}
    resolveMovement(movement,body,dt,options)
  }
  // A recovering body is still owned by its rigid lease. Use the identical
  // native sweep on dedicated scratch state, never the ordinary movement
  // controller/sensor, events, or actual actor. Do not advance a dirty world.
  // The caller may synchronously adopt the returned candidate only after its
  // documented contract validates support and displacement.
  function probeAdoption(body,dt,{dx,dz,descent=0,ramp=false}={}){
    if(disposed||dirty||!(dt>0)||![dt,dx,dz,descent].every(Number.isFinite))return null
    const next={...body}
    resolveMovement(adoption,next,dt,{dx,dz,descent,ramp})
    // A single diagonal sweep can slide along a riser instead of
    // stepping up. Retry the same path with bounded native sweeps on
    // scratch state. Every intermediate landing needs ground contact.
    const radius=adoption.probe.radius()
    if(next.grounded&&descent===0&&Math.hypot(dx,dz)>radius&&Math.hypot(next.x-body.x-dx,next.z-body.z-dz)>.012){
      const count=Math.ceil(Math.hypot(dx,dz)/radius)
      if(count>16)return null
      const step={...body}
      for(let i=1;i<=count;i++){
        resolveMovement(adoption,step,dt/count,{dx:body.x+dx*i/count-step.x,dz:body.z+dz*i/count-step.z,descent,ramp})
        if(!step.grounded)return null
      }
      Object.assign(next,step)
    }
    return next.grounded&&Math.hypot(next.x-body.x-dx,next.z-body.z-dz)<=.012?next:null
  }
  // Query physical scenery. The host may exclude the intended breakable.
  function clearSegment(from,to,except=null) {
    if (disposed || ![from.x,from.y,from.z,to.x,to.y,to.z].every(Number.isFinite)) return false
    const direction={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
    if(Math.hypot(direction.x,direction.y,direction.z)<1e-8)return true
    const ray=new R.Ray(from,direction)
    // Opt-in volume terrain may include walls and ceilings. The existing
    // solid visibility behavior remains unchanged for heightfield hosts.
    // Direct native collider queries see the committed surface immediately,
    // without refitting the broadphase or spending a hidden simulation tick.
    if(terrainOcclusion){
      if(![direction.x,direction.y,direction.z].every(Number.isFinite))return false
      for(const collider of terrainParts.values()){
        const hit=collider.castRay(ray,1,true)
        if(hit>=0&&hit<=1)return false
      }
    }
    return !world.castRay(ray,1,true,R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,probe,undefined,
      collider=>contacts.has(collider.handle)&&contacts.get(collider.handle)!==except)
  }
  // Optional thick native scenery query for tools; no movement or tick.
  function toolOcclusion(from,to,radius,except=null,{witness=false,excludeIds=null}={}){
    if(excludeIds!==null&&!(excludeIds instanceof Set))throw TypeError('Invalid tool exclusion set')
    if(disposed||![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z,radius].every(Number.isFinite)||radius<.01||radius>.5)
      throw new TypeError('Invalid native tool sample')
    const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
    const hit=world.castShape(from,{x:0,y:0,z:0,w:1},velocity,new R.Ball(radius),0,1,true,
      R.QueryFilterFlags.EXCLUDE_SENSORS,undefined,probe,undefined,
      collider=>!movementClearances.has(collider.handle)&&
        (!contacts.has(collider.handle)||(contacts.get(collider.handle)!==except&&!excludeIds?.has(contacts.get(collider.handle)))))
    if(!hit)return null
    // Scenery IDs may be live objects; keep them out of generic diagnostics.
    const id=contacts.get(hit.collider.handle)
    const result={id:typeof id==='string'||Number.isSafeInteger(id)?id:null,fraction:hit.time_of_impact,blocking:true}
    if(witness&&result.fraction>1e-7){
      // World.castShape reports collider-side witness1 in world space.
      // A starting overlap is not a proven surface contact.
      const p=hit.witness1,n=hit.normal1,t=result.fraction
      const x=from.x+velocity.x*t,y=from.y+velocity.y*t,z=from.z+velocity.z*t
      if([p?.x,p?.y,p?.z,n?.x,n?.y,n?.z].every(Number.isFinite)&&
         Math.abs(Math.hypot(n.x,n.y,n.z)-1)<=1e-3&&
         Math.abs(Math.hypot(x-p.x,y-p.y,z-p.z)-radius)<=Math.max(.001,radius*.025)){
        result.contactPoint={x:p.x,y:p.y,z:p.z}
        result.contactNormal={x:n.x,y:n.y,z:n.z}
      }
    }
    return result
  }
  // Query the very same committed triangle colliders, including ceilings
  // and sidewalls, without advancing the world or refitting its broadphase.
  // Host admission separately verifies residence for the entire swept ball.
  function sweepTerrainContact(from,to,radius){
    if(disposed||!streamedTerrain||![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z,radius].every(Number.isFinite)||radius<=0||radius>4)
      throw new TypeError('Invalid native terrain contact')
    const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z}
    const ball=new R.Ball(radius),zero={x:0,y:0,z:0},rotation={x:0,y:0,z:0,w:1}
    let result=null
    // A seam tie is resolved by registered stable terrain identity, not
    // by stream acquisition order or a recycled native handle.
    for(const [id,collider] of [...terrainParts].sort(([a],[b])=>String(a)<String(b)?-1:String(a)>String(b)?1:0)){
      const hit=collider.castShape(zero,ball,from,rotation,velocity,0,1,true)
      const fraction=hit?.time_of_impact,witness=hit?.witness1
      if(!Number.isFinite(fraction)||fraction<0||fraction>1||result&&fraction>=result.fraction)continue
      if(![witness?.x,witness?.y,witness?.z].every(Number.isFinite))throw Error('Invalid native terrain witness')
      // Terrain colliders were registered at identity. The contact witness
      // lies on the native surface, not on the swept projectile's centre.
      result={body:Object.freeze({kind:'terrain',id}),fraction,
        x:from.x+velocity.x*fraction,y:from.y+velocity.y*fraction,z:from.z+velocity.z*fraction,
        contactPoint:{x:witness.x,y:witness.y,z:witness.z}}
    }
    return result
  }
  // Opt-in classic projectile surface query against the *same* KCC
  // heightfield. No second world, broadphase refit, or terrain mutation.
  // Start-overlap is a contact, but exact witness/normal is not claimed.
  function sweepHeightfieldContact(from,to,radius,{materialAt}={}){
    if(disposed||!heightfieldCollider||![from?.x,from?.y,from?.z,to?.x,to?.y,to?.z,radius].every(Number.isFinite)||radius<=0||radius>4||
      materialAt!==undefined&&typeof materialAt!=='function')throw new TypeError('Invalid native heightfield contact')
    const velocity={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z},zero={x:0,y:0,z:0},rotation={x:0,y:0,z:0,w:1}
    const hit=heightfieldCollider.castShape(zero,new R.Ball(radius),from,rotation,velocity,0,1,true),fraction=hit?.time_of_impact
    if(!Number.isFinite(fraction)||fraction<0||fraction>1)return null
    const result={body:heightfieldBody,fraction,x:from.x+velocity.x*fraction,y:from.y+velocity.y*fraction,z:from.z+velocity.z*fraction}
    if(fraction<=1e-6)return result
    const witness=hit.witness1,normal=hit.normal1
    if(![witness?.x,witness?.y,witness?.z,normal?.x,normal?.y,normal?.z].every(Number.isFinite)||
      Math.abs(Math.hypot(normal.x,normal.y,normal.z)-1)>1e-3)throw Error('Invalid native heightfield witness')
    const point={x:witness.x,y:witness.y,z:witness.z},contactNormal={x:normal.x,y:normal.y,z:normal.z}
    result.contactPoint=point;result.contactNormal=contactNormal
    const materialId=materialAt?.(point)
    if(materialId!==undefined){
      if(typeof materialId!=='string'||!/^[a-z][a-z0-9-]*$/.test(materialId))throw TypeError('Invalid native heightfield material')
      result.surface={status:'surface',materialId,triangle:null,point}
    }
    return result
  }
  // Prepare a replacement shape in the existing world. Opt-in host owns
  // safe-tick ordering with every other terrain consumer and rollback.
  // This does not advance the native movement clock or replace the collider.
  function stageHeightfieldEdit(candidate,bounds=null){
    if(disposed||!heightfieldCollider||typeof candidate?.height!=='function')throw Error('Heightfield edit unavailable')
    const prior=heightfieldCollider.shape,wasDirty=dirty
    let next
    if(bounds&&prior instanceof R.Heightfield&&prior.nrows===resolution&&prior.ncols===resolution){
      const {minX,maxX,minZ,maxZ}=bounds
      if(![minX,maxX,minZ,maxZ].every(Number.isFinite)||minX>maxX||minZ>maxZ||
        Math.max(Math.abs(minX),Math.abs(maxX),Math.abs(minZ),Math.abs(maxZ))>extent)throw Error('Invalid heightfield edit bounds')
      // Candidate's declared support comes from the same immutable sparse
      // receiver. Resample its closed native vertex rectangle, retaining
      // prior columns exactly elsewhere. The native shape itself is rebuilt.
      const stride=resolution+1,heights=prior.heights.slice(),step=2*extent/resolution
      for(let i=Math.floor((minX+extent)/step);i<=Math.ceil((maxX+extent)/step);i++)
        for(let j=Math.floor((minZ+extent)/step);j<=Math.ceil((maxZ+extent)/step);j++)
          heights[i*stride+j]=candidate.height(2*extent*i/resolution-extent,2*extent*j/resolution-extent)
      next=new R.Heightfield(resolution,resolution,heights,prior.scale,prior.flags)
    }else next=rapierTerrain(candidate,extent,resolution).shape
    let applied=false
    return {commit(){if(disposed||applied)throw Error('Invalid heightfield shape stage');applied=true;heightfieldCollider.setShape(next);dirty=true},
      rollback(){if(applied){heightfieldCollider.setShape(prior);dirty=wasDirty;applied=false}}}
  }
  // A not-yet-active bridge may hold the same visit surface in a
  // pre-staged terrain part. Update the existing collider in the same
  // transaction; ownership and safe phase remain the host's responsibility.
  function stageTerrainPartEdit(id,vertices,indices){
    const collider=terrainParts.get(id)
    if(disposed||!collider||!(vertices instanceof Float32Array)||vertices.length%3||
      !(indices instanceof Uint32Array)||indices.length%3)throw Error('Streamed terrain edit unavailable')
    const prior=collider.shape,next=new R.TriMesh(vertices,indices),wasDirty=dirty
    let applied=false
    return {commit(){if(disposed||terrainParts.get(id)!==collider||applied)throw Error('Stale streamed terrain stage');applied=true;collider.setShape(next);dirty=true},
      rollback(){if(applied){collider.setShape(prior);dirty=wasDirty;applied=false}}}
  }
  const surfaces = surfaceQueries(world, () => !dirty && !disposed, handle=>movementClearances.has(handle))
  return { sync, step, probeAdoption, clearSegment, toolOcclusion, sweepTerrainContact, sweepHeightfieldContact, stageHeightfieldEdit, stageTerrainPartEdit, addTerrain, removeTerrain, surfaces, get terrainCount(){return terrainParts.size}, terrainPrepared, dispose() {
    if (disposed) return
    disposed = true
    world.removeCharacterController(movement.controller)
    world.removeCharacterController(adoption.controller)
    world.free()
  } }
}

export function characterController(spec, field, settings = {}) {
  const { height, maxStep, acceleration, jumpSpeed } = spec.character
  const extent = Math.max(...spec.world.size) / 2 + (spec.world.margin ?? 0)
  return characterWorld(field, {
    extent, resolution: field.resolution ?? spec.world.resolution ?? 2,
    bounds: field.bounds ?? { x: spec.world.size[0] / 2, z: spec.world.size[1] / 2 },
    height, maxStep, acceleration, jumpSpeed, splitSupport: true, ...settings,
  })
}
