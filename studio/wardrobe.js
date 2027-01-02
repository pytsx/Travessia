import * as T from '@travessia/engine/three'
import { createRigWardrobe } from '@travessia/engine/garments'
import { defaultActorOutfit, studioActorOutfits } from './wardrobe-catalog.js'

// Neutral authored waist-to-chest garment, not a game costume. The
// existing fitted outfit remains the base; only this optional layer adds
// two skinned panels and a small bone-mounted utility clip.
const rows=[
  [1.015,.190,.162,-.026],
  [1.09,.190,.170,-.026],
  [1.17,.184,.170,-.026],
  [1.26,.215,.186,-.026],
  [1.35,.238,.196,-.026],
  [1.435,.190,.178,-.026],
]
const bands=[[.88,'pelvis'],[1.22,'spine_02'],[1.58,'spine_03']]

export function applyStudioOutfit(rig,owned,id=defaultActorOutfit,model='man'){
  if(!Object.hasOwn(studioActorOutfits,id))throw RangeError('Vestimenta do NPC inválida.')
  if(id===defaultActorOutfit)return null
  // Both neutral recipes share the shoulder and waist landmarks.
  // Leave ease over the skin before the per-recipe fit is applied.
  const width=1.05,offset=0
  const fabric=new T.MeshPhongMaterial({color:0x485b65,shininess:6,side:T.DoubleSide})
  const trim=new T.MeshPhongMaterial({color:0xa7b8be,shininess:14})
  const strap=new T.MeshPhongMaterial({color:0x27363c,shininess:4})
  const box=new T.BoxGeometry(1,1,1)
  const wardrobe=createRigWardrobe(rig,{materials:{fabric,trim,strap},geometries:{box}})
  const contour={material:'fabric',rows,bands,segments:16,arc:Math.PI/2,widthScale:width,yOffset:offset,fold:.002,harmonics:[[8,3,1]],uv:[1,2]}
  wardrobe.panel({...contour,centre:0})
  wardrobe.panel({...contour,centre:Math.PI})
  const panel=wardrobe.merge('fabric')
  panel.name='Studio utility vest'
  const socket=wardrobe.attachment({
    bone:'spine_03',name:'Studio utility clip',
    at:[.095*width,1.365+offset,.174],
    pieces:[
      {geometry:'box',material:'strap',at:[0,0,.008],scale:[.064,.087,.024]},
      {geometry:'box',material:'trim',at:[0,.012,.024],scale:[.047,.021,.009]},
    ],
  })
  // The temporary panels were replaced and disposed by merge; only the
  // resulting resources and caller-created registries belong to this actor.
  owned.push(panel.geometry,fabric,trim,strap,box)
  return {panel,socket}
}
