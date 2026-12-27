// Opt-in laboratory data, not a gift, gameplay action or default.
import { composeHandGestures,extendHandPoseCatalog,standardHandCatalog } from '@travessia/engine/hand-poses'
import { Matrix4,Quaternion,Vector3 } from '@travessia/engine/three'
const slots=['l','r']
const q=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(-1,0,0),new Vector3(0,.8,.6),new Vector3(0,.6,-.8))).toArray()
const forward=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(-1,0,0),new Vector3(0,0,1),new Vector3(0,1,0))).toArray()
const hands=(d,pose,orientation=q)=>Object.fromEntries(slots.map(side=>[side,{
  pose,target:{space:'shoulders',position:[side==='l'?d:-d,.09,.37],orientation},
}]))
const fullMask=Object.fromEntries(slots.map(s=>[s,['wrist',...['index','middle','ring','pinky','thumb'].flatMap(d=>[1,2,3].map(j=>d+'-'+j))]]))
const hold=(d,pose,orientation=q)=>({hands:slots,mask:fullMask,phases:[0,1].map(at=>({at,hands:hands(d,pose,orientation)})),
 markers:{held:.5}})
export const experimentCatalog=extendHandPoseCatalog(standardHandCatalog,{
 version:'1.1.0',poses:{
   // A game-specific shape composed exclusively from existing authored
   // tracks, distinct from the built-in hand grasp.
   'ritual-cup':{source:{clip:'prepare',phase:.42},fingers:{index:{clip:'prepare',phase:.75},thumb:{clip:'prepare',phase:.25}}},
 },
})
export const experimentPipeline=composeHandGestures(experimentCatalog,[
 {gesture:'palms-apart',duration:.25},
 {gesture:'palms-approach',duration:.25,transition:.42},
 {gesture:hold(.14,'ritual-cup'),duration:.22,transition:.30},
 {gesture:hold(.14,'ritual-cup',forward),duration:.24,transition:.32},
 {gesture:'palms-apart',duration:.25,transition:.42},
])
// Individually addressed digits only. This is an example of two-index
// extension layered onto the cup, not an interlaced hand pose.
const indexMask=Object.fromEntries(slots.map(s=>[s,['index-1','index-2','index-3']]))
export const indexOverlay={hands:slots,mask:indexMask,phases:[
 {at:0,hands:Object.fromEntries(slots.map(s=>[s,{pose:'ritual-cup'}]))},
 {at:.3,hands:Object.fromEntries(slots.map(s=>[s,{pose:'point'}]))},
 {at:.7,hands:Object.fromEntries(slots.map(s=>[s,{pose:'point'}]))},
 {at:1,hands:Object.fromEntries(slots.map(s=>[s,{pose:'ritual-cup'}]))},
]}

// The laboratory game controls the activation window from the composed action
// clock. It is not another timer. During hold, only the index layer changes.
export function experimentLayers(phase){
  const clamp=x=>Math.max(0,Math.min(1,x))
  const t=phase*experimentPipeline.duration
  return {phases:{indicators:clamp((t-1.13)/1.15)},gains:{indicators:clamp((t-1.13)/.16)*clamp((2.28-t)/.16)}}
}
