import {rotateView} from '@travessia/engine'
import {studioSpec,physicalTerrainExtent} from './world.js'
import {characterController} from '@travessia/engine/character-controller'
import {studioInteractions} from './world-interaction.js'

// The existing player owns its body/control/motion for a visit. The scene
// binding owns the native physics reference and scene-scoped interaction
// session, not another actor, timestep, renderer or authority. No transfer
// or rebinding API is exposed by this extraction.
export function createStudioPlayerSceneBinding({sim,field,document,sectors,topology}){
 const owned=!sectors,physics=sectors?.physics??characterController(studioSpec,field,{extent:physicalTerrainExtent(document),splitSupport:false})
 try{physics.sync(sim.colliders())}catch(error){if(owned)physics.dispose();throw error}
 let interactions,physicsReleased=false
 return {
  sim,field,document,physics,residency:sectors?.residency,topology,support:null,
  get interactions(){return interactions},
  attachInteractions(readBody,{onOperationPresentation,saved}={}){
   if(physicsReleased||interactions)throw Error('Vínculo de interação indisponível.')
   interactions=studioInteractions(sim,{saved,
    contact:{radius:studioSpec.character.radius,face(yaw){
      const body=readBody()
      rotateView(body,Math.atan2(Math.sin(yaw-body.yaw),Math.cos(yaw-body.yaw)),0)
    }},
    actor:()=>{const body=readBody();return body&&{x:body.x,y:field.height(body.x,body.z)+body.y+.9,z:body.z,yaw:body.yaw}},
    clearSegment:(from,to,id)=>physics.clearSegment(from,to,id),document,
    canReach:()=>{const body=readBody();return body?.grounded===true&&Math.abs(body.y)<=.45},
    ...(onOperationPresentation===undefined?{}:{onOperationPresentation})
   });return interactions
  },
  assertResident(activeSim,activeField){if(physicsReleased||activeSim!==sim||activeField!==field)throw Error('Vínculo físico do jogador não residente.')},
  releasePhysics(){if(physicsReleased)return;physicsReleased=true;if(owned)physics.dispose()},
  releaseInteractions(){const visit=interactions;interactions=undefined;visit?.dispose()}
 }
}

// Presentation-only view of the same player's native support list. The
// floor predicate is exactly the former viewport closure; the root/follow/
// animation stay owned by the existing viewport player, not by this binding.
function insideSupport(o,x,z){
 const dx=x-o.x,dz=z-o.z
 if(!o.halfX)return Math.hypot(dx,dz)<o.r
 const c=Math.cos(o.yaw||0),s=Math.sin(o.yaw||0)
 return Math.abs(dx*c-dz*s)<=o.halfX&&Math.abs(dx*s+dz*c)<=o.halfZ
}
export function createStudioPlayerViewBinding(field,root){
 const binding={field,supports:[],floor(x,z){let y=binding.field.height(x,z);for(const o of binding.supports)if(o.walkable&&o.top<=root.position.y+.025&&insideSupport(o,x,z))y=Math.max(y,o.top);return y}}
 return binding
}
