// Authored direct lighting only. Native Three PointLight/SpotLight are the
// sole renderer authority; no shadow pass, probe, volumetric or gameplay light.
import * as T from 'three'
export const localLightBudget=4
const owners=new WeakSet()
const validNumber=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))
const exactKeys=(v,keys)=>plain(v)&&Object.keys(v).every(k=>keys.includes(k))
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v)
const common=['id','kind','color','intensity','range','position','anchor','spot']
const empty=Object.freeze({version:1,lights:Object.freeze([])})
export function defineLocalLights(value){
 if(value===undefined)return empty
 if(!exactKeys(value,['version','lights'])||value.version!==1||!Array.isArray(value.lights)||value.lights.length>localLightBudget)throw RangeError('Invalid local light document or budget')
 const ids=new Set(),lights=value.lights.map(l=>{
  if(!exactKeys(l,common)||!key(l.id)||ids.has(l.id)||!['point','spot'].includes(l.kind)||!Number.isInteger(l.color)||l.color<0||l.color>0xffffff||
    !validNumber(l.intensity,0,50)||!validNumber(l.range,.5,12)||!exactKeys(l.position,['x','y','z'])||!['x','y','z'].every(k=>validNumber(l.position[k],-10000,10000))||
    (l.anchor!==undefined&&!key(l.anchor)))throw RangeError('Invalid local light recipe')
  ids.add(l.id)
  if(l.kind==='spot'){
   const s=l.spot
   if(!exactKeys(s,['yaw','pitch','halfAngle','penumbra'])||!validNumber(s.yaw,-360,360)||!validNumber(s.pitch,-90,90)||!validNumber(s.halfAngle,5,75)||!validNumber(s.penumbra,0,1))throw RangeError('Invalid spot light cone')
  }else if(l.spot!==undefined)throw RangeError('Point light cannot declare a spot cone')
  return Object.freeze({id:l.id,kind:l.kind,color:l.color,intensity:l.intensity,range:l.range,position:Object.freeze({...l.position}),...(l.anchor===undefined?{}:{anchor:l.anchor}),...(l.spot?{spot:Object.freeze({...l.spot})}:{})})
 })
 return Object.freeze({version:1,lights:Object.freeze(lights)})
}
function inScene(scene,parent){for(let p=parent;p;p=p.parent)if(p===scene)return true;return false}
function createSlot(recipe){
 const root=new T.Group();root.name='Authored light '+recipe.id
 const light=recipe.kind==='point'?new T.PointLight():new T.SpotLight()
 light.castShadow=false;root.add(light)
 if(light.isSpotLight)root.add(light.target)
 return {root,light,parent:null,signature:null}
}
function applySlot(slot,recipe,parent){
 const signature=JSON.stringify(recipe)
 if(slot.signature!==signature){
  const {light}=slot,p=recipe.position
  light.name=recipe.id;light.color.setHex(recipe.color,T.SRGBColorSpace);light.intensity=recipe.intensity;light.distance=recipe.range;light.decay=2
  light.position.set(p.x,p.y,p.z)
  if(light.isSpotLight){const s=recipe.spot,yaw=T.MathUtils.degToRad(s.yaw),pitch=T.MathUtils.degToRad(s.pitch),c=Math.cos(pitch)
   light.angle=T.MathUtils.degToRad(s.halfAngle);light.penumbra=s.penumbra
   light.target.position.set(p.x+Math.sin(yaw)*c,p.y+Math.sin(pitch),p.z-Math.cos(yaw)*c)
  }
  slot.signature=signature
 }
 if(slot.parent!==parent){parent.add(slot.root);slot.parent=parent}
}
function release(slot){slot.root.removeFromParent();slot.root.clear();slot.light.dispose?.();slot.parent=null}
// One authored pool per real scene, independent of the host's native sun,
// gameplay / camera lights. Existing pointLightVolumes observes this same
// scene graph; spot lights use Three's native spot loop. Sync only on author
// changes or scene rebuild, never per-frame or as a quality scheduler.
export function createLocalLights(scene,{resolveAnchor=()=>null}={}){
 if(!scene?.isScene||typeof resolveAnchor!=='function'||owners.has(scene))throw Error('Expected one authored local light owner per scene')
 owners.add(scene)
 const slots=new Map();let disposed=false
 function sync(value){
  if(disposed)throw Error('Local lights disposed')
  const profile=defineLocalLights(value)
  // Resolve every reference before any scene mutation. Detached/unknown
  // anchors fail closed; no fallback to an unrelated global position.
  const plan=profile.lights.map(recipe=>{const parent=recipe.anchor===undefined?scene:resolveAnchor(recipe.anchor)
   if(!parent?.isObject3D||!inScene(scene,parent)||[...slots.values()].some(s=>inScene(s.root,parent)))throw Error('Local light anchor unavailable')
   return {recipe,parent}
  })
  const wanted=new Set(plan.map(p=>p.recipe.id)),fresh=new Map()
  try{for(const {recipe,parent} of plan){const old=slots.get(recipe.id);if(!old||(old.light.isPointLight?'point':'spot')!==recipe.kind)fresh.set(recipe.id,createSlot(recipe))}}
  catch(e){for(const slot of fresh.values())release(slot);throw e}
  for(const [id,slot] of slots)if(!wanted.has(id)||fresh.has(id)){release(slot);slots.delete(id)}
  for(const {recipe,parent} of plan){const slot=slots.get(recipe.id)??fresh.get(recipe.id);applySlot(slot,recipe,parent);slots.set(recipe.id,slot)}
  return profile
 }
 return {sync,detach(){if(disposed)return;for(const slot of slots.values()){slot.root.removeFromParent();slot.parent=null}},get count(){return slots.size},get(id){return slots.get(id)?.light??null},dispose(){if(disposed)return;disposed=true;for(const slot of slots.values())release(slot);slots.clear();owners.delete(scene)}}
}

// Reusable native point-light residency for many positioned sources. This
// is distinct from the Studio document limit above: only the bounded slots
// exist as Three PointLights, and the host owns source life and intensity.
const spatialLightMaxSlots=6
export function defineSpatialLightBudget(input={}){
 const allowed=['low','high','aperture','hysteresis','fadeSeconds']
 if(!plain(input)||Object.keys(input).some(k=>!allowed.includes(k)))throw RangeError('Invalid spatial light budget')
 const {low=4,high=6,aperture=6,hysteresis=.85,fadeSeconds=.28}=input
 if(!Number.isInteger(low)||!Number.isInteger(high)||low<1||high<low||high>spatialLightMaxSlots||!validNumber(aperture,0,16)||!validNumber(hysteresis,0,8)||!validNumber(fadeSeconds,.08,2))throw RangeError('Invalid spatial light budget')
 return Object.freeze({low,high,aperture,hysteresis,fadeSeconds})
}
export function spatialPointLightCount(sourceCount,quality,budget=defineSpatialLightBudget()){
 if(!Number.isSafeInteger(sourceCount)||sourceCount<0||!Number.isInteger(quality)||quality<0||quality>2)throw RangeError('Invalid spatial light count')
 const normalized=defineSpatialLightBudget(budget)
 return Math.min(sourceCount,quality===2?normalized.high:normalized.low)
}
const unit=x=>Math.max(0,Math.min(1,x)),ease=x=>x*x*(3-2*x)
export function createSpatialPointLightPool(scene,sources,{quality=1,budget=defineSpatialLightBudget(),createLight,intensityFor}={}){
 if(!scene?.isScene||!Array.isArray(sources)||new Set(sources).size!==sources.length||sources.some(s=>!s||!['x','y','z'].every(k=>Number.isFinite(s[k])))||typeof createLight!=='function'||typeof intensityFor!=='function')throw TypeError('Invalid spatial light sources')
 budget=defineSpatialLightBudget(budget)
 const n=spatialPointLightCount(sources.length,quality,budget),rows=sources.map((source,id)=>({source,id,score:0})),rank=rows.slice()
 const lights=[],slots=[]
 try{
  for(let i=0;i<n;i++){
   const light=createLight(i)
   if(!light?.isPointLight||light.parent||lights.includes(light))throw TypeError('Spatial slots require unique detached PointLights')
   light.intensity=0;light.castShadow=false;scene.add(light);lights.push(light);slots.push({light,row:null,level:0,retire:false})
  }
 }catch(error){for(const l of lights){l.removeFromParent();l.dispose()}throw error}
 Object.freeze(lights)
 let initialized=false,disposed=false
 function update(camera,dt){
  if(disposed)throw Error('Spatial light pool disposed')
  if(!camera?.isCamera||!Number.isFinite(dt)||dt<0)throw RangeError('Spatial light elapsed time')
  if(!n)return
  // Parent rigs move the rendered eye without changing its local position.
  // Refresh only the ancestor chain; detached cameras retain the existing path.
  if(camera.parent)camera.updateWorldMatrix(true,false)
  const e=camera.matrixWorld.elements,px=camera.parent?e[12]:camera.position.x,pz=camera.parent?e[14]:camera.position.z,dx=-e[8],dz=-e[10],length=Math.hypot(dx,dz),ux=length>1e-5?dx/length:0,uz=length>1e-5?dz/length:0
  // No hard viewport cutoff: a lamp behind the eye illuminates nearby
  // surfaces. A forward aperture also retains lighting on the viewed path.
  for(const r of rows){
   const x=r.source.x-px,z=r.source.z-pz,k=Math.max(0,Math.min(budget.aperture,x*ux+z*uz))
   r.score=.58*Math.hypot(x,z)+.42*Math.hypot(x-k*ux,z-k*uz)
  }
  rank.sort((a,b)=>a.score-b.score||a.id-b.id)
  if(!initialized){for(let i=0;i<n;i++){slots[i].row=rank[i];slots[i].level=1}initialized=true}
  let retiring=slots.find(slot=>slot.retire),incoming=rank.find(row=>!slots.some(slot=>slot.row===row))
  if(retiring&&(!incoming||incoming.score+budget.hysteresis>=retiring.row.score)){retiring.retire=false;retiring=null}
  if(!retiring&&incoming&&slots.every(slot=>slot.level>=1)){
   let weakest=null
   for(const slot of slots)if(!weakest||slot.row.score>weakest.row.score)weakest=slot
   if(incoming.score+budget.hysteresis<weakest.row.score){weakest.retire=true;retiring=weakest}
  }
  // At most one fading/reassigned slot. Position changes at exactly zero,
  // retaining at least budget-1 fully available native lights.
  const step=Math.min(.12,dt)/budget.fadeSeconds
  for(const slot of slots){
   if(slot.retire){
    slot.level=unit(slot.level-step)
    if(slot.level===0){incoming=rank.find(row=>!slots.some(s=>s.row===row));if(incoming&&incoming.score+budget.hysteresis<slot.row.score)slot.row=incoming;slot.retire=false}
   }else slot.level=unit(slot.level+step)
   const source=slot.row.source,value=intensityFor(source)
   if(!Number.isFinite(value)||value<0)throw RangeError('Invalid spatial light intensity')
   slot.light.position.set(source.x,source.y,source.z);slot.light.intensity=value*ease(slot.level)
  }
 }
 function dispose(){if(disposed)return;disposed=true;for(const l of lights){l.intensity=0;l.removeFromParent();l.dispose()}}
 return {lights,get count(){return n},update,receipt:()=>slots.map(s=>({id:s.row?.id??null,gain:ease(s.level),retire:s.retire,position:s.light.position.toArray(),intensity:s.light.intensity})),dispose}
}
