import {Vector3,Quaternion} from '@travessia/engine/three'
import * as standard from '@travessia/engine/articulated-body'
import * as research from '@travessia/engine/articulated-research-v1'
import {researchNpc,walkSpeed} from './body-npc-document.js'
export * from './body-npc-document.js'
const backend = npc => researchNpc(npc) ? research : standard
export function driveNpc({rig,mesh,sim,person,spec,sample,resetMotion,referenceOnly=false,activeControl=false}){
  const {npc,articulation,walk,event,at,commands}=spec
  const place=(b,headingDelta)=>{
    person.position.set(b.x,sim.field.height(b.x,b.z)+b.y+b.support,b.z)
    // Adopt the solved heading before the handoff preserves the root.
    // Otherwise a sideways landing can bind each foot to the opposite lane.
    if(commands&&headingDelta!=null){
      heading+=headingDelta
      person.rotation.y+=headingDelta
      b.yaw=Math.PI-person.rotation.y
    }
  }
  if(activeControl&&researchNpc(npc))throw Error('Select one physical controller')
  const {createArticulatedContacts,prepareHumanoidIntentProfile,createIntentBody}=backend(npc)
  const contacts=createArticulatedContacts({rig,mesh})
  const profile=prepareHumanoidIntentProfile(articulation,rig,mesh,{rocker:!!commands,contacts})
  if(npc.bilateralReplant===true)Object.assign(profile.recovery,{bilateralReplant:true,loadFeedback:true})
  const model=createIntentBody({id:1,rig,activeControl,recipe:profile,...(researchNpc(npc)?{motorPolicy:referenceOnly?undefined:npc.motorPolicy,internalOnly:npc.internalOnly,adaptiveReach:npc.adaptiveReach===true}:{}),planSteps:true,walkingResponse:!!commands,loadGait:!!commands,
    freeHands:!!commands&&spec.recipe.steps.every(s=>s.action==='rest'),character:sim.character,physics:sim.physics,
    body:sim.body,place,contacts})
  const toes=articulation.supports.map(({bones})=>{
    const foot=rig.bones[bones[2]],toe=rig.bones[foot.name.replace('foot','ball')]
    const bind=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(b)]
    const local=bind(foot).clone().multiply(bind(toe).clone().invert())
    return {toe,q:new Quaternion().setFromRotationMatrix(local.extractRotation(local))}
  })
  const loads={}
  let pace=walkSpeed,stance=0,returned=0,move=0,turn=0,heading=0,rate=0,index=0
  function apply(body,t,resolve,dt){
    let x=0,z=walk.find(([a,b])=>t>=a&&t<b)?.[2]??0
    let impact=t>=at?event:undefined
    if(commands){
      const c=commands[index],edge=c?.tick===sim.ticks
      if(edge){move=c.move;turn=c.turn;pace=c.speed??pace;index++}
      if(!model.dynamic&&model.frame?.mode!=='handoff'){
        // Only steer the host while it owns the actor. Releasing the
        // direction keys decelerates through the same KCC intent path.
        rate+=(turn*(move?1.5:2.1)-rate)*(1-Math.exp(-dt*12))
        heading+=rate*dt
        person.rotation.y=heading
        body.yaw=Math.PI-heading
        // Limit arc speed so the outside foot can complete its swing.
        const speed=(move>0?pace:move*.75*pace/walkSpeed)/(1+.28*Math.abs(rate))
        // Leave braking and impact space inside the preview heightfield.
        const bounded=(v,p)=>v*p>0?Math.sign(v)*Math.min(Math.abs(v),Math.sqrt(6.8*Math.max(0,5.5-Math.abs(p)))):v
        x=bounded(speed*Math.sin(heading),body.x)
        z=bounded(speed*Math.cos(heading),body.z)
      }else rate=0
      if(edge&&c.force){
        const a=heading+c.angle*Math.PI/180
        const torso=profile.protection.counterpart
        const anchor=c.site==='chest'?torso:c.site?.startsWith('shoulder_')?
          profile.segments.find(s=>s.from==='upperarm_'+c.site.at(-1)).id:undefined
        impact={serial:c.tick,segment:anchor?torso:articulation.segments[0].id,anchor,
          impulse:{x:Math.sin(a)*c.force,y:0,z:Math.cos(a)*c.force}}
      }
    }
    model.step({x,z,turnRate:commands?rate:undefined,impact,action:impact?'react':x||z?'walk':commands?(turn?'turn':'stand'):npc.action,recover:npc.recover,
      distance:referenceOnly?articulation.lod.far:0},()=>{
      if(returned!==model.state.returns){
        returned=model.state.returns
        resetMotion?.(t)
      }
      if(commands){
        body.plannedSupport=!model.dynamic&&!referenceOnly&&!!(move||turn||model.frame?.plantPhase!=null)
        body.plantPhase=model.frame?.plantPhase
      }
      sample(body,t,resolve,dt)
      // The new support owner rolls the whole sole. Suppress the
      // independent toe rocker of the source gait under that load.
      if(!referenceOnly)for(const {toe,q} of toes)toe.quaternion.copy(q)
      const gait=rig.root.userData.gait
      let strongest=0
      for(const [i,pad] of articulation.supports.entries()){
        const load=body.moving>.025?gait.contact(i):1
        loads[pad.bones[2]]=load
        if(load>strongest&&load>=.15){strongest=load;stance=i}
      }
      // No flight phase at walking speed. Keep requesting toe support
      // until the opposite heel takes load. Only the IK witness can
      // confirm that contact was physically reached.
      if(!strongest&&body.grounded&&body.moving<1.65)loads[articulation.supports[stance].bones[2]]=.18
      return loads
    })
  }
  return {model,apply,get heading(){return heading}}
}
