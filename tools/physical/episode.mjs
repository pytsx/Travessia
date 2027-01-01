// The same actor, movement composer, character controller and native
// world as the interactive Studio. The test caller owns cadence only.
import {MeshBasicMaterial} from 'three'
import {actor,humans,data} from '../../tests/body-rig.mjs'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {previewHost} from '../../studio/body-preview.js'
import {compileNpc,npcDocument,driveNpc,fitNpcProfile} from '../../studio/body-npc.js'
await prepareCharacters()

export function episode({terrain='flat',commands,slopeDegrees,run,obstacle,seed},activeControl){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain,recover:true})
  doc.commands=commands
  const spec=compileNpc(doc)
  // Test-only host inputs. Do not change Studio document validation.
  if(run){
    if(!(run>1.55&&run<=3.6))throw RangeError('Invalid test speed')
    spec.commands=spec.commands.map(c=>c.move?{...c,speed:run}:c)
  }
  if(obstacle){
    if(!(obstacle>0&&obstacle<=1.2))throw RangeError('Invalid barrier')
    spec.npc={...spec.npc,obstacle}
  }
  const sim=seed?uneven(seed):previewHost(spec,{slopeDegrees})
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

// Same native host calls on a seeded height field shared by both worlds.
function uneven(seed){
  const a=seed%541,b=seed%79
  const field={step:.25,resolution:64,height:(x,z)=>.034*(Math.sin(3*x+a)+Math.sin(5*z+b)+Math.cos(4*x-3*z+a))}
  const body={x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
  const character=characterWorld(field,{splitSupport:true}),physics=rigidWorld(field,{contactHz:120})
  character.sync([])
  let ticks=0
  return {body,character,physics,field,floor:field.height,get ticks(){return ticks},
    advance(dt,sample){
      sample(body,ticks*dt+1e-9,()=>null,dt)
      if(physics.articulatedCount)physics.step()
      ticks++
    },
    dispose(){character.dispose();physics.dispose()}}
}
