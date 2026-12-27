import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { Vector3, Quaternion } from '@travessia/engine/three'
import { protectiveBody, validateBodyDefinition, createIntentBody, createArticulatedContacts } from '@travessia/engine/articulated-body'

export const actions={route:'Andar, acenar e reagir',stand:'Permanecer de pé',walk:'Andar e parar',
  wave:'Acenar',point:'Apontar',push:'Receber impulso'}
export const terrains={flat:'Plano',slope:'Inclinação lateral · 10°',steps:'Degraus · 10 cm'}
export const directions={forward:'Para a frente',back:'Para trás',left:'Para a esquerda',right:'Para a direita'}
const vectors={forward:[0,1],back:[0,-1],left:[1,0],right:[-1,0]}

// Fit this example from its own weighted bind geometry. The generic
// controller only sees segment endpoints and sole dimensions in metres.
export function fitNpcProfile(profile,rig,source){
  const inverse=name=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(rig.bones[name])]
  const head=profile.segments.find(s=>s.from==='neck_01')
  function bounds(names){
    const indices=new Set(names.map(n=>rig.skeleton.bones.indexOf(rig.bones[n])))
    const lo=new Vector3(Infinity,Infinity,Infinity),hi=lo.clone().negate(),v=new Vector3()
    for(let i=0;i<source.weights.length;i++){
      if(source.weights[i]<.6||!indices.has(source.joints[i]))continue
      v.fromArray(source.points,Math.floor(i/4)*3)
      lo.min(v)
      hi.max(v)
    }
    return {lo,hi}
  }
  const {lo,hi}=bounds(['Head'])
  head.end=lo.clone().lerp(hi,.5).applyMatrix4(inverse(head.from)).multiplyScalar(2).toArray()
  head.radius=Math.max(hi.y-lo.y,hi.z-lo.z)*.54
  head.joint.swing=[[-.45,.45],[-.4,.4]]
  for(const pad of profile.supports){
    const foot=pad.bones[2]
    const {lo,hi}=bounds([foot,foot.replace('foot','ball')])
    const origin=new Vector3().setFromMatrixPosition(inverse(foot).clone().invert())
    pad.point=origin.setY(lo.y).setZ((hi.z+lo.z)/2).applyMatrix4(inverse(foot)).toArray()
    pad.halfLength=(hi.z-lo.z)*.52
  }
  for(const s of profile.segments){
    if(s.from.startsWith('thigh_'))s.joint.gather=-.75
    if(s.from.startsWith('calf_'))s.joint.gather=1.25
    if(s.from.startsWith('foot_'))s.joint.gather=-.44
  }
  profile.recovery={strength:1,seconds:8,slope:.8,ramp:.75}
  return profile
}

// The actor document owns its trial inputs. The native timeline continues
// to own timing, priorities, transitions, masks and authored gestures.
export function npcDocument(articulation,options={}){
  const npc={version:1,model:'man',action:'route',terrain:'flat',strength:100,direction:'forward',recover:true,...options}
  const route=npc.action==='route'
  const steps=[{action:'rest',duration:route?13:npc.action==='push'?15:5,priority:0}]
  if(route||npc.action==='wave'||npc.action==='point'){
    steps.push({action:route?'wave':npc.action,at:route?2.55:.65,duration:1.65,transition:.3,priority:1})
  }
  return {version:'1.0.0',npc,steps,articulation}
}

export function compileNpc(doc){
  const {npc,version,steps,articulation}=doc
  if(Object.keys(doc).some(k=>!['npc','version','steps','articulation'].includes(k))||
    !npc||npc.version!==1||Object.keys(npc).length!==7||!['man','woman'].includes(npc.model)||
    !Object.hasOwn(actions,npc.action)||!Object.hasOwn(terrains,npc.terrain)||!Object.hasOwn(directions,npc.direction)||
    ![npc.action,npc.terrain,npc.direction].every(k=>typeof k==='string')||
    !Number.isFinite(npc.strength)||npc.strength<0||npc.strength>180||typeof npc.recover!=='boolean')
    throw Error('Configuração do NPC inválida')
  // The generated full-length idle is a timeline spacer. If it claimed
  // the legs, the compositor would correctly veto the observed gesture.
  const hasGesture=steps?.some?.(s=>s?.action!=='rest')
  const recipe=compileBodyRecipe({version,style:'observed',steps:hasGesture?steps.map(s=>
    s?.action==='rest'&&s.priority===0&&(s.at??0)===0?{...s,intensity:0}:s):steps})
  if(recipe.steps.some(s=>s.target||!['rest','wave','beckon','point','greet'].includes(s.action)))
    throw Error('Use um gesto social sem alvo externo neste NPC.')
  const route=npc.action==='route'
  const walk=route||npc.action==='walk'?[[.55,2.18,1.12]]:[]
  const at=route?4.85:npc.action==='push'?.6:undefined
  if((at??walk[0]?.[1]??0)>=recipe.duration)throw Error('Amplie a duração para completar a ação.')
  validateBodyDefinition(articulation)
  if(articulation.supports.length!==2||!articulation.recovery)throw Error('Perfil bípede incompleto')
  const [x,z]=vectors[npc.direction]
  const event=at!=null&&npc.strength>0?{serial:1,segment:articulation.segments[0].id,
    impulse:{x:x*npc.strength,y:0,z:z*npc.strength}}:undefined
  return {recipe,walk,npc,articulation,event,at,duration:recipe.duration}
}

// All three consumers (renderer, character probes, rigid host) share this
// geometry. The last tread is wide enough for a normal stopping stride.
export function npcGround(terrain){
  const grade=terrain==='slope'?Math.tan(Math.PI/18):0
  const field={step:1,resolution:16,height:x=>x*grade}
  const solids=terrain==='steps'?
    [[.56,1.16,.1],[1.16,4.8,.2]].map(([a,b,top],i)=>({
      id:i+1,x:0,z:(a+b)/2,halfX:2.2,halfZ:(b-a)/2,top,bottom:0,
    })):[]
  return {grade,field,solids}
}

export function driveNpc({rig,mesh,sim,person,spec,sample,resetMotion,referenceOnly=false}){
  const {npc,articulation,walk,event,at}=spec
  const place=b=>person.position.set(b.x,sim.field.height(b.x,b.z)+b.y+b.support,b.z)
  const contacts=createArticulatedContacts({rig,mesh})
  const profile=protectiveBody(articulation)
  profile.recovery.contactTransfer=true
  // The attachment pivot stays at the neck. The sphere follows the skull,
  // including its orientation at the instant of transfer.
  const head=profile.segments.find(s=>s.from==='neck_01')
  const inverse=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(rig.bones[b])]
  const point=new Vector3().fromArray(head.end).multiplyScalar(.5)
    .applyMatrix4(inverse(head.from).clone().invert()).applyMatrix4(inverse('Head'))
  head.ballCenter={bone:'Head',point:point.toArray()}
  for(const id of profile.protection.contact){
    const segment=profile.segments.find(s=>s.id===id)
    if(!profile.protection.contact.includes(segment.parent)){
      // The authored lower arm flexes about local -X. The seated arm
      // opens towards the front of the rig as the elbow absorbs load.
      const joint=segment.joint
      const authored=articulation.segments.find(s=>s.id===id).joint
      joint.min=Math.max(authored.min,-.18)
      joint.max=Math.min(authored.max,2.40)
      const within=angle=>Math.max(joint.min,Math.min(joint.max,angle))
      joint.response.start=within(.18)
      joint.response.yieldTo=within(1.34)
    }
  }
  const model=createIntentBody({id:1,rig,recipe:profile,planSteps:true,character:sim.character,physics:sim.physics,
    body:sim.body,place,contacts})
  const toes=articulation.supports.map(({bones})=>{
    const foot=rig.bones[bones[2]],toe=rig.bones[foot.name.replace('foot','ball')]
    const bind=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(b)]
    const local=bind(foot).clone().multiply(bind(toe).clone().invert())
    return {toe,q:new Quaternion().setFromRotationMatrix(local.extractRotation(local))}
  })
  const loads={}
  let stance=0,returned=0
  function apply(body,t,resolve,dt){
    const z=walk.find(([a,b])=>t>=a&&t<b)?.[2]??0
    const impact=t>=at?event:undefined
    model.step({z,impact,action:impact?'react':z?'walk':npc.action,recover:npc.recover,
      distance:referenceOnly?articulation.lod.far:0},()=>{
      if(returned!==model.state.returns){
        returned=model.state.returns
        resetMotion?.(t)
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
  return {model,apply}
}
