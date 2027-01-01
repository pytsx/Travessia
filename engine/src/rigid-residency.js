// Lifecycle and bounded support bookkeeping for the existing rigid solver.
// No pose integration, contact logic, frame clock, or new Rapier World.
import {physicalMaterialProfile} from './physical-materials.js'
const finite=v=>Number.isFinite(v)
function vector(v){if(!v||![v.x,v.y,v.z].every(finite))throw new TypeError('Invalid native rigid vector');return Object.freeze({x:v.x,y:v.y,z:v.z})}
function quaternion(v){if(!v||![v.x,v.y,v.z,v.w].every(finite)||Math.abs(Math.hypot(v.x,v.y,v.z,v.w)-1)>1e-3)throw new TypeError('Invalid native rigid rotation');return Object.freeze({x:v.x,y:v.y,z:v.z,w:v.w})}
export function validateRigidResidenceState(value){
  if(!value||value.version!==1||typeof value.sleeping!=='boolean')throw new TypeError('Invalid native rigid residence state')
  return Object.freeze({version:1,translation:vector(value.translation),rotation:quaternion(value.rotation),linear:vector(value.linear),angular:vector(value.angular),sleeping:value.sleeping})
}
export function captureNativeRigidBody(body){
  if(!body?.isDynamic?.())throw new TypeError('Expected a native dynamic body')
  return validateRigidResidenceState({version:1,translation:body.translation(),rotation:body.rotation(),linear:body.linvel(),angular:body.angvel(),sleeping:body.isSleeping()})
}
export function restoreNativeRigidBody(body,value){
  if(!body?.isDynamic?.())throw new TypeError('Expected a native dynamic body')
  const state=validateRigidResidenceState(value) // validate all before mutation
  body.setTranslation(state.translation,false);body.setRotation(state.rotation,false)
  body.setLinvel(state.linear,false);body.setAngvel(state.angular,false)
  if(state.sleeping)body.sleep();else body.wakeUp()
  return state
}
// The host supplies its actual body bounding radius. This is an anticipatory
// footprint, not collision or integration. Guard every accepted force/impulse
// and step against missing support; native world remains the only solver.
export function rigidSupportFootprint(value,radius,horizon=1/60){
  const s=validateRigidResidenceState(value)
  if(!finite(radius)||radius<=0||radius>16||!finite(horizon)||horizon<=0||horizon>.5)throw new RangeError('Invalid rigid support footprint')
  const from=Object.freeze({x:s.translation.x,z:s.translation.z}),to=Object.freeze({x:from.x+s.linear.x*horizon,z:from.z+s.linear.z*horizon})
  if(!finite(to.x)||!finite(to.z))throw new RangeError('Rigid support footprint overflow')
  return Object.freeze({from,to,radius})
}
export function terrainFootprintKeys(footprint,{extent,size}){
  const {from,to,radius:r}=footprint??{}
  if(![from?.x,from?.z,to?.x,to?.z,r,extent,size].every(finite)||r<=0||r>16||size<=0||extent<=0||!Number.isInteger(extent/size)||extent/size>8)throw new RangeError('Invalid terrain pin bounds')
  // Outer walls still own containment: only in-world terrain intersects the
  // support footprint. There is no clamp of an actor/body position.
  if(Math.abs(from.x)>extent||Math.abs(from.z)>extent)throw new RangeError('Body outside authored terrain')
  const min=-extent/size,max=extent/size-1,keys=[]
  const x0=Math.max(min,Math.floor((Math.min(from.x,to.x)-r)/size)),x1=Math.min(max,Math.floor((Math.max(from.x,to.x)+r)/size))
  const z0=Math.max(min,Math.floor((Math.min(from.z,to.z)-r)/size)),z1=Math.min(max,Math.floor((Math.max(from.z,to.z)+r)/size))
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)keys.push(x+','+z)
  return Object.freeze(keys)
}
// Compose the terrain ports from existing native worlds. Same exact mesh
// geometry enters both worlds; a failed addition rolls back prior additions.
// The group owns only its terrain registrations, not the underlying worlds.
export function createTerrainPortGroup(ports){
  if(!Array.isArray(ports)||ports.length<1||ports.length>4||new Set(ports).size!==ports.length||ports.some(p=>typeof p?.addTerrain!=='function'||typeof p?.removeTerrain!=='function'))throw new TypeError('Invalid native terrain ports')
  const registrations=new Map();let disposed=false,failure=null
  const safe=()=>{if(disposed||failure)throw Error('Native terrain ports unavailable')}
  function removeRegistered(id,entry){
    const errors=[]
    for(const port of [...entry.ports].reverse())try{
      if(port.removeTerrain(id)===false)throw Error('Native terrain removal refused')
      entry.ports.delete(port)
    }catch(error){errors.push(error)}
    entry.ready=false
    if(!entry.ports.size)registrations.delete(id)
    return errors
  }
  function addTerrain(id,vertices,indices,mechanical){
    safe();if(registrations.has(id))throw Error('Duplicate native terrain registration')
    // Validate before any native registration, then forward the same frozen
    // optional homogeneous material description to every existing port.
    const profile=mechanical===undefined?undefined:physicalMaterialProfile(mechanical)
    const entry={ports:new Set(),ready:false};registrations.set(id,entry)
    try{for(const port of ports){if((profile===undefined?port.addTerrain(id,vertices,indices):port.addTerrain(id,vertices,indices,profile))===false)throw Error('Native terrain port rejected');entry.ports.add(port)};entry.ready=true}
    catch(error){const rollback=removeRegistered(id,entry);if(rollback.length){failure=new AggregateError([error,...rollback],'Native terrain rollback failed');throw failure}throw error}
  }
  function removeTerrain(id){
    const entry=registrations.get(id);if(!entry)return false
    const errors=removeRegistered(id,entry)
    if(errors.length){failure=new AggregateError(errors,'Native terrain removal incomplete');throw failure}return true
  }
  return {addTerrain,removeTerrain,get terrainCount(){return [...registrations.values()].filter(e=>e.ready).length},get pendingCleanup(){return [...registrations.values()].filter(e=>!e.ready).length},get failed(){return failure},dispose(){
    if(disposed)return;const errors=[];for(const id of [...registrations.keys()])try{removeTerrain(id)}catch(e){errors.push(e)}
    if(errors.length)throw new AggregateError(errors,'Native terrain group disposal incomplete');disposed=true
  }}
}
// Stable authored identity, explicit suspension (not an invisible simulation),
// native state read/capture, and atomic host add/remove. The caller owns
// active distance policy, simulation clock, collider/visual/interaction
// admission, and *must* pin every active body's required terrain footprint.
export function createRigidResidence({capture,remove,restore,limit=120,capacity=32}){
  if(![capture,remove,restore].every(f=>typeof f==='function')||!Number.isSafeInteger(limit)||limit<1||limit>120||!Number.isSafeInteger(capacity)||capacity<1||capacity>limit)throw new RangeError('Invalid rigid residence host')
  const records=new Map();let active=0,disposed=false
  const get=id=>{if(disposed)throw Error('Rigid residence disposed');const entry=records.get(id);if(!entry)throw Error('Unknown rigid identity');return entry}
  function register(id,value){
    if(disposed||!Number.isSafeInteger(id)||id<1||records.has(id)||records.size>=limit)throw Error('Invalid rigid identity registration')
    records.set(id,{active:false,state:validateRigidResidenceState(value)})
  }
  function activate(id,ready){
    const entry=get(id);if(entry.active)return false
    if(typeof ready!=='function'||active>=capacity||!ready(entry.state))return false
    if(restore(id,entry.state)!==true)return false // host commits native add or cleans up
    entry.state=null;entry.active=true;active++;return true
  }
  function suspend(id){
    const entry=get(id);if(!entry.active)return false
    const state=validateRigidResidenceState(capture(id))
    if(remove(id)!==true)return false // host commits removal or leaves body live
    entry.state=state;entry.active=false;active--;return true
  }
  function unregister(id){const entry=get(id);if(entry.active&&!suspend(id))return false;records.delete(id);return true}
  return {register,activate,suspend,unregister,state(id){const entry=get(id);return entry.active?validateRigidResidenceState(capture(id)):entry.state},isActive(id){return get(id).active},get stats(){return {total:records.size,active,suspended:records.size-active}},dispose(){
    if(disposed)return
    // Retire independent leases even if one host removal fails. Only the
    // unsuccessful lease stays registered for an explicit subsequent retry.
    const errors=[]
    for(const id of [...records.keys()])try{if(!unregister(id))throw Error('Native rigid removal refused')}catch(error){errors.push(error)}
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Native rigid residence disposal incomplete')
    disposed=true
  }}
}

// Finite, deterministic admission/pin proposal for an existing terrain
// stream. The caller supplies the base player/editor terrain keys and actual
// available native terrain keys. It applies `suspend` BEFORE releasing tiles
// and `activate` only after all required pins are resident. `selected` bodies
// without ready support request tiles but do not run in the meantime.
export function planRigidResidence({focus,bounds,candidates,baseKeys,readyKeys,maxTiles=9,maxBodies=32,enter=32,retain=40,horizon=1/60}){
  const {extent,size}=bounds??{}
  if(![focus?.x,focus?.z,extent,size,enter,retain].every(finite)||extent<=0||size<=0||!Number.isInteger(extent/size)||extent/size>8||enter<=0||retain<enter||retain>extent*2||
     !Array.isArray(candidates)||candidates.length>120||!Array.isArray(baseKeys)||!Array.isArray(readyKeys)||!Number.isSafeInteger(maxTiles)||maxTiles<1||maxTiles>64||!Number.isSafeInteger(maxBodies)||maxBodies<1||maxBodies>120)throw new RangeError('Invalid dynamic terrain plan')
  const min=-extent/size,max=extent/size-1
  const keyValid=key=>{if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))return false;const [x,z]=key.split(',').map(Number);return x>=min&&x<=max&&z>=min&&z<=max&&key===x+','+z}
  if(![...baseKeys,...readyKeys].every(keyValid))throw new RangeError('Invalid terrain plan keys')
  const wanted=new Set(baseKeys),ready=new Set(readyKeys)
  if(wanted.size>maxTiles)throw new RangeError('Player terrain exceeds residency budget')
  const seen=new Set(),rows=candidates.map(item=>{
    if(!Number.isSafeInteger(item?.id)||item.id<1||seen.has(item.id)||typeof item.active!=='boolean')throw new RangeError('Invalid dynamic candidate')
    seen.add(item.id)
    const footprint=rigidSupportFootprint(item.state,item.radius,horizon),keys=terrainFootprintKeys(footprint,bounds)
    const distance=Math.hypot(footprint.from.x-focus.x,footprint.from.z-focus.z)
    return {id:item.id,active:item.active,distance,keys}
  })
  // Favor existing admissions within hysteresis, then nearest stable id.
  rows.sort((a,b)=>Number(b.active)-Number(a.active)||a.distance-b.distance||a.id-b.id)
  const selected=[],activate=[],suspend=[],waiting=[]
  for(const row of rows){
    const extra=row.keys.filter(key=>!wanted.has(key)).length
    const eligible=row.distance<=(row.active?retain:enter)&&selected.length<maxBodies&&wanted.size+extra<=maxTiles
    if(!eligible){if(row.active)suspend.push(row.id);continue}
    selected.push(row.id);for(const key of row.keys)wanted.add(key)
    const available=row.keys.every(key=>ready.has(key))
    if(!available){waiting.push(row.id);if(row.active)suspend.push(row.id)}else if(!row.active)activate.push(row.id)
  }
  return Object.freeze({wanted:Object.freeze([...wanted]),selected:Object.freeze(selected),activate:Object.freeze(activate),suspend:Object.freeze(suspend),waiting:Object.freeze(waiting)})
}
