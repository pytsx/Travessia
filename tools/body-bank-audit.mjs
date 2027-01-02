// Field audit only. Same Studio rig with a real immutable terrain, no
// game events or remapping of the host's wetness to mechanical support.
import { MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters,characterWorld } from '@travessia/engine/character-controller'
import { rigidWorld,rigidStep } from '@travessia/engine/rigid-bodies'
import { compileNpc,npcDocument,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
import { relief } from '../games/divina-comedia/src/relevo.js'
import assert from 'node:assert/strict'

await prepareCharacters()
const dt=rigidStep
function run(seed,side,hit){
  const field=relief(1,seed)
  const start=[-7.2,8.8],direction=[.6585411173009724,side*.7525447473898063]
  const impulse=hit??[-direction[0],-direction[1]]
  const norm=Math.hypot(...impulse)
  const [dx,dz]=direction,yaw=Math.atan2(dx,dz)
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const spec=compileNpc(npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free'}))
  const body={x:start[0],y:0,z:start[1],r:.21,yaw:Math.PI-yaw,grounded:true,moving:0,vy:0}
  parent.rotation.y=yaw
  const character=characterWorld(field,{splitSupport:true}),physics=rigidWorld(field,{contactHz:120})
  const sim={field,body,character,physics}
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:field.height})
  const pose=createBodyActions(rig,clips,motion)
  const {model}=driveNpc({activeControl:process.argv.includes('--active-control'),rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,sample(){}})
  const terrain=(x,z)=>{
    const g=u=>(field.height(x+.05*u,z+.05*(1-u))-field.height(x-.05*u,z-.05*(1-u)))/.1
    return {x,z,height:field.height(x,z),depth:field.depth(x,z),degrees:Math.atan(Math.hypot(g(0),g(1)))*180/Math.PI}
  }
  const phases=[]
  let shot,previous,peakDepth=0,maxSlope=0,firstWet=null,blocked=null
  try{
    for(let tick=0;tick<1060;tick++){
      // Start from spawn and let the KCC accelerate along the supplied ray.
      const fire=!shot&&Math.hypot(body.x-start[0],body.z-start[1])>=1.17
      if(fire)shot={tick,...terrain(body.x,body.z),speed:body.moving}
      const speed=shot&&!fire?0:2.45
      const impact=fire?{serial:tick,segment:spec.articulation.root,impulse:{x:impulse[0]*110.56/norm,y:0,z:impulse[1]*110.56/norm}}:undefined
      model.step({x:dx*speed,z:dz*speed,impact,action:fire?'react':speed?'walk':'stand',recover:true},()=>{
        pose(dt,body,spec.recipe,tick*dt)
        const gait=rig.root.userData.gait
        return Object.fromEntries(spec.articulation.supports.map(({bones},i)=>[bones[2],body.moving>.025?gait.contact(i):1]))
      })
      if(physics.articulatedCount)physics.step()
      if(!shot)continue
      const f=model.frame
      const pos=f?.volumes?.[0]?.center??body
      const ground=terrain(pos.x,pos.z)
      peakDepth=Math.max(peakDepth,ground.depth)
      maxSlope=Math.max(maxSlope,ground.degrees)
      if(ground.depth>.08)firstWet??=tick
      const state=f?.control?.stage??model.state.owner
      if(state!==previous)phases.push([tick,state,ground.depth])
      if(model.state.recovery==='blocked')blocked??=tick
      previous=state
      if(model.state.returns||model.state.impacts===0)break
    }
    return {seed,side,impulse,shot,events:model.state.impacts,peakDepth,maxSlope,firstWet,blocked,
      returned:model.state.returns,phases}
  }finally{
    model.dispose()
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
    physics.dispose();character.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}
console.log(JSON.stringify([[234891,-1,[-.263715,.321730]],[234891,-1],[234898,1],[234891,1]].map(args=>run(...args)),null,2))
