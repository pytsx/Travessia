import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { Vector3, Quaternion } from '@travessia/engine/three'
import { readMotorPolicy, prepareHumanoidIntentProfile, validateBodyDefinition, createIntentBody, createArticulatedContacts } from '@travessia/engine/articulated-body'

export const actions={route:'Andar, acenar e reagir',stand:'Permanecer de pé',walk:'Andar e parar',
  wave:'Acenar',point:'Apontar',push:'Receber impulso',free:'Controle livre · WASD'}
export const terrains={flat:'Plano',slope:'Inclinação lateral · 10°',steps:'Degraus · 10 cm'}
export const directions={forward:'Para a frente',back:'Para trás',left:'Para a esquerda',right:'Para a direita'}
const vectors={forward:[0,1],back:[0,-1],left:[1,0],right:[-1,0]}

// Fit this example from its own weighted bind geometry. The generic
// controller only sees segment endpoints and sole dimensions in metres.
export { fitHumanoidIntentProfile as fitNpcProfile } from '@travessia/engine/articulated-body'

// The actor document owns its trial inputs. The native timeline continues
// to own timing, priorities, transitions, masks and authored gestures.
export function npcDocument(articulation,options={}){
  const npc={version:1,model:'man',action:'route',terrain:'flat',strength:100,direction:'forward',recover:true,...options}
  const route=npc.action==='route'
  const steps=[{action:'rest',duration:npc.action==='free'?30:route?13:npc.action==='push'?15:5,priority:0}]
  if(route||npc.action==='wave'||npc.action==='point'){
    steps.push({action:route?'wave':npc.action,at:route?2.55:.65,duration:1.65,transition:.3,priority:1})
  }
  return {version:'1.0.0',npc,steps,articulation}
}

export const commandLimit=192
export const impactSites={pelvis:'Pelve',chest:'Tórax',shoulder_r:'Ombro direito',shoulder_l:'Ombro esquerdo'}
export const walkSpeed=1.12

// Only changes in held intent and discrete impulse edges are portable.
// Timeline gestures keep their existing composition and priority rules.
function commandsFor(doc,duration){
  if(doc.npc.action!=='free'){
    if(Object.hasOwn(doc,'commands'))throw Error('Comandos exigem o controle livre')
    return
  }
  const commands=doc.commands===undefined?[]:doc.commands
  if(!Array.isArray(commands)||commands.length>commandLimit)throw Error('Limite de comandos do NPC')
  let previous=0
  for(const c of commands){
    const push=c&&Object.hasOwn(c,'force')
    if(!c||Array.isArray(c)||Object.keys(c).some(k=>!['tick','move','turn','force','angle','speed','site'].includes(k))||
      Object.hasOwn(c,'angle')!==push||
      (Object.hasOwn(c,'speed')&&(!Number.isFinite(c.speed)||c.speed<.55||c.speed>1.55))||
      (Object.hasOwn(c,'site')&&(!push||typeof c.site!=='string'||!Object.hasOwn(impactSites,c.site)))||
      !Number.isInteger(c.tick)||c.tick<=previous||c.tick>=Math.round(duration*60)||
      ![c.move,c.turn].every(n=>Number.isInteger(n)&&Math.abs(n)<=1)||
      (push&&(!Number.isFinite(c.force)||c.force<=0||c.force>180||!Number.isFinite(c.angle)||Math.abs(c.angle)>180)))
      throw Error('Comando do NPC inválido')
    previous=c.tick
  }
  return structuredClone(commands)
}

export function compileNpc(doc){
  const {npc,version,steps,articulation}=doc
  if(Object.keys(doc).some(k=>!['npc','version','steps','articulation','commands'].includes(k))||
    !npc||npc.version!==1||Object.keys(npc).some(k=>!['version','model','action','terrain','strength','direction','recover','adaptiveReach','bilateralReplant','motorPolicy','slope','stepHeight','obstacle','scale','internalOnly'].includes(k))||
    (Object.hasOwn(npc,'bilateralReplant')&&typeof npc.bilateralReplant!=='boolean')||
    (Object.hasOwn(npc,'adaptiveReach')&&typeof npc.adaptiveReach!=='boolean')||!['man','woman'].includes(npc.model)||
    !Object.hasOwn(actions,npc.action)||!Object.hasOwn(terrains,npc.terrain)||!Object.hasOwn(directions,npc.direction)||
    ![npc.action,npc.terrain,npc.direction].every(k=>typeof k==='string')||
    !Number.isFinite(npc.strength)||npc.strength<0||npc.strength>180||typeof npc.recover!=='boolean')
    throw Error('Configuração do NPC inválida')
  if(npc.motorPolicy!==undefined){
    readMotorPolicy(npc.motorPolicy)
    if(!npc.bilateralReplant)throw Error('A política exige recuperação por carga das solas')
  }
  for(const [key,min,max] of [['slope',-25,25],['stepHeight',.03,.25],['obstacle',0,1.2],['scale',.85,1.15]]){
    if(Object.hasOwn(npc,key)&&(!Number.isFinite(npc[key])||npc[key]<min||npc[key]>max))throw Error('Cenário inválido')
  }
  if(Object.hasOwn(npc,'internalOnly')&&typeof npc.internalOnly!=='boolean')throw Error('Assistência inválida')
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
  return {recipe,walk,npc,articulation,event,at,commands:commandsFor(doc,recipe.duration),duration:recipe.duration}
}

// All three consumers (renderer, character probes, rigid host) share this
// geometry. The last tread is wide enough for a normal stopping stride.
export function npcGround(terrain,slopeDegrees=10,{stepHeight=.1,obstacle=0}={}){
  if(!Number.isFinite(slopeDegrees)||Math.abs(slopeDegrees)>=90)throw RangeError('Inclinação inválida')
  const grade=terrain==='slope'?Math.tan(slopeDegrees*Math.PI/180):0
  const field={step:1,resolution:16,height:x=>x*grade}
  const solids=terrain==='steps'?
    [[.56,1.16,stepHeight],[1.16,4.8,2*stepHeight]].map(([a,b,top],i)=>({
      id:i+1,x:0,z:(a+b)/2,halfX:2.2,halfZ:(b-a)/2,top,bottom:0,
    })):[]
  if(obstacle&&terrain==='flat')solids.push({id:3,x:0,z:1.3,halfX:.75,halfZ:.16,top:obstacle,bottom:0})
  return {grade,field,solids}
}

export function driveNpc({rig,mesh,sim,person,spec,sample,resetMotion,referenceOnly=false}){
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
  const contacts=createArticulatedContacts({rig,mesh})
  const profile=prepareHumanoidIntentProfile(articulation,rig,mesh,{rocker:!!commands,contacts})
  if(npc.bilateralReplant===true)Object.assign(profile.recovery,{bilateralReplant:true,loadFeedback:true})
  const model=createIntentBody({id:1,rig,recipe:profile,motorPolicy:referenceOnly?undefined:npc.motorPolicy,internalOnly:npc.internalOnly,adaptiveReach:npc.adaptiveReach===true,planSteps:true,walkingResponse:!!commands,loadGait:!!commands,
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
