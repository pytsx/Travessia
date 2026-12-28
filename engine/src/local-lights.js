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
