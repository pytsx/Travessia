import * as T from '@travessia/engine/three'

// The actual pair belongs to one outgoing regional mouth. Reserve it while
// that scene is built, before its existing renderer prime, so the first
// corridor entry does not add a new NUM_POINT_LIGHTS shader variant. Zero
// intensity is intentionally visible to Three's light census (but ignored
// by pointLightVolumes). This trades two inactive slots BEFORE entry for
// stable program identity; physical GPU overhead must be measured on A/B.
const reservations=new WeakMap(),incomingPadding=new WeakMap()
const reset=lights=>{for(const lamp of lights){lamp.intensity=0;lamp.position.set(0,0,0)}}
function dormantPair(scene,name){
  const root=new T.Group();root.name=name
  const lights=Object.freeze([new T.PointLight(0xffa64c,0,10,1.7),new T.PointLight(0xffa64c,0,10,1.7)])
  root.add(...lights);scene.add(root)
  return {root,lights}
}
// A directly loaded departure has no rendered incoming corridor, whereas
// its nonterminal staged destination has both incoming live lamps and the
// next outgoing reserve. Keep that census stable from the existing source
// prime through rebase: two zero lights, source-owned, never claimed/moved.
// Only direct View.build invokes this; a staged destination NEVER does.
// They remain fixed in the source until retirement or a reversible return.
// Explicit trade-off: two additional zero slots in direct-load source frames;
// hardware A/B/C must confirm the warm steady cost before integration.
export function reserveCampaignIncomingPadding(scene){
  if(!reservations.has(scene))throw Error('Incoming shader padding requires a real outgoing reserve')
  let value=incomingPadding.get(scene)
  if(!value){value=dormantPair(scene,'Ponte · vagas de entrada inativas');incomingPadding.set(scene,value)}
  return value
}
export function reserveCampaignBridgeLights(scene){
  if(!scene?.isScene)throw new TypeError('Bridge light owner requires scene')
  let value=reservations.get(scene)
  if(value)return value
  value={...dormantPair(scene,'Ponte · luzes reservadas'),owner:null};reservations.set(scene,value)
  return value
}
export function acquireCampaignBridgeLights(scene){
  const preallocated=reservations.has(scene),reserve=reserveCampaignBridgeLights(scene)
  if(reserve.owner)throw Error('Outgoing bridge light slots already owned')
  const token={},lights=reserve.lights;reserve.owner=token
  let mounted=false,closed=false
  return {
    lights,preallocated,
    mount(root){
      if(closed||reserve.owner!==token||mounted||!root?.isGroup||root.parent)throw Error('Invalid bridge light mount')
      root.add(...lights);mounted=true
    },
    // Uncommitted retry or preparation failure restores the original
    // dormant pair. A committed arrival must NOT call this: the old lamps
    // are the real residual entrance lighting on the destination silhouette.
    restore(){
      if(closed)return false
      if(reserve.owner!==token)throw Error('Stale bridge light owner')
      reset(lights);reserve.root.add(...lights);reserve.owner=null;closed=true
      return true
    },
  }
}
