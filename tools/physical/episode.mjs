// The same actor, movement composer, character controller and native
// world as the interactive Studio. The test caller owns cadence only.
import {MeshBasicMaterial} from 'three'
import {actor,humans,data} from '../../tests/body-rig.mjs'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {previewHost} from '../../studio/body-preview.js'
import {compileNpc,npcDocument,driveNpc,fitNpcProfile} from '../../studio/body-npc.js'
await prepareCharacters()

export function episode({terrain='flat',commands,slopeDegrees},activeControl){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain,recover:true})
  doc.commands=commands
  const spec=compileNpc(doc)
  const sim=previewHost(spec,{slopeDegrees})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({activeControl,rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(body,t,resolve,dt){pose(dt,body,spec.recipe,t,{resolve})}})
  return {sim,model,rig,parent,mesh,apply,dispose(){
    model.dispose()
    sim.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
    rig.skeleton.dispose()
  }}
}
