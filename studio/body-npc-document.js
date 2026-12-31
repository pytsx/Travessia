import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import {validateBodyDefinition} from '@travessia/engine/articulated-body'
import {readMotorPolicy} from '@travessia/engine/motor-policy-format'
export const researchNpc = npc => npc?.bilateralReplant===true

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
      (Object.hasOwn(c,'speed')&&(!Number.isFinite(c.speed)||c.speed<.55||c.speed>(researchNpc(doc.npc)?3.6:1.55)))||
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
  if(!researchNpc(npc)&&Object.keys(npc).some(k=>!['version','model','action','terrain','strength','direction','recover'].includes(k)))throw Error('Recursos experimentais exigem recuperação por carga das solas')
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
  if(researchNpc(npc)){
    const c=articulation.recovery
    if(c?.bilateralReplant!==undefined&&(typeof c.bilateralReplant!=='boolean'||c.bilateralReplant&&c.contactTransfer!==true)||
      c?.loadFeedback!==undefined&&(typeof c.loadFeedback!=='boolean'||c.loadFeedback&&c.bilateralReplant!==true)||
      c?.balanceSteps!==undefined&&c.balanceSteps!==false)throw Error('Perfil experimental incompatível')
  }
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

