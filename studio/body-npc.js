import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { Vector3, Quaternion } from '@travessia/engine/three'
import { protectiveBody, validateBodyDefinition, createIntentBody, createArticulatedContacts } from '@travessia/engine/articulated-body'

export const actions={route:'Andar, acenar e reagir',stand:'Permanecer de pé',walk:'Andar e parar',
  wave:'Acenar',point:'Apontar',push:'Receber impulso',free:'Controle livre · WASD'}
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
  if(Object.keys(doc).some(k=>!['npc','version','steps','articulation','commands','preventive'].includes(k))||
    (Object.hasOwn(doc,'preventive')&&typeof doc.preventive!=='boolean')||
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
  return {recipe,walk,npc,articulation,event,at,...(doc.preventive?{preventive:true}:{}),commands:commandsFor(doc,recipe.duration),duration:recipe.duration}
}

// All three consumers (renderer, character probes, rigid host) share this
// geometry. The last tread is wide enough for a normal stopping stride.
export function npcGround(terrain,slopeDegrees=10){
  if(!Number.isFinite(slopeDegrees)||Math.abs(slopeDegrees)>=90)throw RangeError('Inclinação inválida')
  const grade=terrain==='slope'?Math.tan(slopeDegrees*Math.PI/180):0
  const field={step:1,resolution:16,height:x=>x*grade}
  const solids=terrain==='steps'?
    [[.56,1.16,.1],[1.16,4.8,.2]].map(([a,b,top],i)=>({
      id:i+1,x:0,z:(a+b)/2,halfX:2.2,halfZ:(b-a)/2,top,bottom:0,
    })):[]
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
    // The catching surface slides under shear. A palm or sleeve
    // should not have the default rubber sole's grip.
    segment.friction=Math.min(segment.friction,.5)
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
  // Lateral centre of the weighted shoe, in the sole's own frame.
  // Existing documents measured only the sagittal centre.
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const v=new Vector3(),rims=new Map()
  for(const pad of profile.supports){
    const foot=pad.bones[2],tip=foot.replace('foot','ball')
    const lateral=new Vector3().fromArray(pad.normal).cross(new Vector3()
      .setFromMatrixPosition(inverse(foot).clone().multiply(inverse(tip).clone().invert()))).normalize()
    const pivot=new Vector3().fromArray(pad.point)
    const normal=new Vector3().fromArray(pad.normal)
    const along=lateral.clone().cross(normal)
    const rim=[]
    const arc=Array(13).fill(0),heel=Array(5).fill(0)
    let lo=Infinity,hi=-Infinity
    for(let i=0;i<skinWeight.array.length;i++){
      if(skinWeight.array[i]<.6)continue
      const bone=rig.skeleton.bones[skinIndex.array[i]].name
      if(bone!==foot&&bone!==tip)continue
      const x=v.fromBufferAttribute(position,Math.floor(i/4)).applyMatrix4(inverse(foot)).sub(pivot).dot(lateral)
      // Support function of the weighted toe profile. Precompute the
      // lowest point for 0..0.6 rad in 0.05 rad increments once per rig.
      if(commands){
        const h=v.dot(normal),z=v.dot(along)
        if(h<=pad.radius)rim.push(Math.floor(i/4))
        for(let k=1;k<arc.length;k++)arc[k]=Math.max(arc[k],z-h/Math.tan(.05*k))
        for(let k=1;k<heel.length;k++)heel[k]=Math.max(heel[k],-z-h/Math.tan(.05*k))
      }
      lo=Math.min(lo,x)
      hi=Math.max(hi,x)
    }
    if(commands){
      pad.rocker=arc
      pad.heel=heel
      rims.set(foot,rim)
    }
    if(lo<hi)pad.point=pivot.addScaledVector(lateral,(hi+lo)/2).toArray()
  }
  // The posterior rim contains mixed shank/foot weights. The lowest
  // material vertex can move even with an exactly stationary ankle.
  if(commands)contacts.soleVertex=(id,normal,out,index)=>{
    // Refresh the skinned mesh's bind inverse in the same host frame.
    // Updating bones alone leaves the previous KCC displacement in it.
    mesh.updateMatrixWorld(true)
    const read=i=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
    if(index!=null){out.copy(read(index));return index}
    let low=Infinity
    for(const i of rims.get(id)){
      const y=read(i).dot(normal)
      if(y<low){low=y;index=i;out.copy(v)}
    }
    return index
  }
  // Conservative dry grip for the reduced planner. Native contacts
  // read the actual combined coefficient from Rapier.
  const model=createIntentBody({id:1,rig,recipe:profile,planSteps:true,preventive:spec.preventive,grip:sim.grip,
    walkingResponse:!!commands,loadGait:!!commands,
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
