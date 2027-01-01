import {shape} from './anatomy.js'
import {featureMean} from '@travessia/engine/motor-learning'
import {Group,Color,Vector3} from '@travessia/engine/three'
import {actors,humanRig,fittedOutfit,groundActionMotion} from '@travessia/engine/humans'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {bindProfile} from '../body-stage.js'
import {previewHost} from '../body-preview.js'
import {driveNpc,npcDocument,compileNpc} from '../body-npc.js'

let ready
export const prepare=()=>ready??=Promise.all([actors(),prepareCharacters()]).then(([lib])=>lib)
const clamp=n=>Math.max(-1,Math.min(1,n))
export function scenario(lib,c){
  if(c.document){
    if(c.split!=='train')throw Error('Casos autorais só entram no treino')
    const doc=structuredClone(c.document)
    delete doc.npc.motorPolicy
    compileNpc(doc)
    return doc
  }
  const {model,terrain,slope,stepHeight,obstacle,scale,force,site,repeat,walk,turn=0}=c
  const articulation=bindProfile(lib,model,undefined,true)
  for(const s of articulation.segments){
    s.mass*=c.mass
    if(s.inertia)s.inertia=s.inertia.map(v=>v*c.mass)
    s.friction=c.friction
  }
  const doc=npcDocument(articulation,{model,action:'free',terrain,slope,stepHeight,obstacle,scale,
    recover:true,bilateralReplant:true,adaptiveReach:true,internalOnly:!!c.internalOnly})
  const commands=doc.commands=[],tick=terrain==='steps'?96:c.speed>1.55&&walk?72:40
  if(walk)commands.push({tick:1,move:1,turn,speed:c.speed})
  if(terrain==='steps'||c.kind==='brake')commands.push({tick:tick-(terrain==='steps'?44:12),move:0,turn:0})
  if(force>0)commands.push({tick,move:1,turn:0,force,angle:((c.angle+540)%360)-180,site})
  if(repeat)commands.push({tick:tick+32,move:1,turn:0,force:force*.65,angle:-70,site:'chest'})
  if(!force)commands.push({tick:160,move:0,turn:0})
  return doc
}
const palette={coat:new Color(0x277989),trousers:new Color(0x233046),skin:new Color(0xc08763),shoes:new Color(0x201e25)}
export function actorFor(lib,npc){
  const person=new Group(),source=lib[npc.model],rig=humanRig(person,source)
  const mesh=fittedOutfit(rig,source,palette)
  person.scale.setScalar(npc.scale??1)
  return {person,rig,mesh}
}
export const poseNodes=(person,rig)=>[person,rig.root,...rig.skeleton.bones]
function capture(nodes,buffer,offset){
  for(const obj of nodes){
    obj.position.toArray(buffer,offset)
    obj.quaternion.toArray(buffer,offset+3)
    offset+=7
  }
}
// Identical NPC path and fixed-step world as the authored Studio take.
// Only the optional review records matrices. No replay transforms enter physics.
export function episode(lib,c,policy,{record=false,trace=false,diagnose=false,limit=900}={}){
  const doc=scenario(lib,c)
  if(policy)doc.npc.motorPolicy=policy
  const spec=compileNpc(doc),sim=previewHost(spec)
  const {person,rig,mesh}=actorFor(lib,doc.npc)
  const motion=groundActionMotion(rig,lib.clips,{contextual:bodyClips,floor:sim.floor,scale:doc.npc.scale??1})
  const pose=createBodyActions(rig,lib.clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve})}})
  const requested=doc.commands?.filter(x=>x.force).length??Number(!!spec.event)
  const nodes=poseNodes(person,rig),stride=nodes.length*7
  const ticks=Math.min(limit,Math.round(spec.recipe.duration*60))
  const poses=record?new Float32Array(ticks*stride):null,rows=[]
  const head=doc.articulation.segments.find(s=>s.from==='neck_01')?.id
  let mm=0,fullMm=0,fall=null,back=null,post=0,streak=0,headNs=0,slip=0,impulse=0,spin=0,peak=0,peakTick=null
  let assistance=0,effort=0,active=0,dynamic=0,margin=0,finite=true,fallback=false,prevSpin=0,previousReturn=0
  let airborne=0,strideTicks=0,maxTempo=0
  const samples=[],stats={},anatomy=[]
  let peakFrame
  const start=performance.now()
  try{
    for(let t=0;t<ticks;t++){
      sim.advance(1/60,apply)
      const f=model.frame,state=f?.state??f?.mode,owner=model.state.owner
      const depth=(f?.penetration??0)*1000,rate=f?.spin??0
      if(state==='falling')fall??=t
      if(state==='rising'&&depth>mm){mm=depth;peakTick=t}
      if(diagnose&&model.dynamic){
        const stage=f.control?.stage??state
        const v=stats[stage]??={start:t,n:0,max:0}
        v.n++
        v.max=Math.max(v.max,depth)
        if(depth>fullMm)peakFrame={t,state,stage,pair:f.deepest,mm:depth}
      }
      // Read-only FK at the descriptor sampling rate. Never fed into Rapier.
      if((record||diagnose)&&state==='rising'&&t%4===0){
        const at=k=>rig.bones[k].getWorldPosition(new Vector3())
        anatomy.push({t,stage:f.control?.stage,angles:shape((a,b)=>at(b).sub(at(a)))})
      }
      fullMm=Math.max(fullMm,depth)
      if(model.cadence&&!model.dynamic){
        strideTicks++
        maxTempo=Math.max(maxTempo,Math.abs(model.cadence.delta))
        if(trace&&strideTicks%4===1&&samples.length<160)samples.push({t,...model.cadence})
      }
      if(f?.motor?.active){
        const axes=f.motor.axes
        // Cover impact densely, then rotate through axes over the longer rise.
        if(trace&&axes.length&&(active<36||active%5===0)&&samples.length<224){
          const axis=axes[(active*7+Math.floor(active/5))%axes.length]
          if(axis.x)samples.push({t,...axis})
        }
        active++
      }
      if(f?.motor?.fallback)fallback=true
      if(model.state.returns!==previousReturn){
        previousReturn=model.state.returns
        back=t
        post=streak=0
      }
      if(model.dynamic){dynamic++;spin+=rate;peak=Math.max(peak,rate)}
      const walking=!!doc.commands?.some(k=>k.force&&k.move)
      const okay=owner==='kcc'&&!model.dynamic&&sim.body.grounded&&(!walking||sim.body.moving>.1)
      if(okay&&(!requested||back!=null&&t>back))post=Math.max(post,++streak)
      else streak=0
      let shear=0,load=0,hand=0,skull=0
      for(const r of f?.reactions??[]){
        if(r.id===head)skull+=r.ns
        if(r.patch?.pad){shear+=r.ns*r.patch.tangent;load+=r.ns}
        if(r.patch&&!r.patch.pad)hand+=r.ns
      }
      const demand=(f?.joints??[]).reduce((s,j)=>s+(j.effort??0),0)
      effort+=demand
      assistance+=f?.auxiliaryAngularNs??0
      headNs+=skull;slip+=shear;impulse+=load
      if(model.dynamic)margin=f.margin??-.3
      const features=[-Math.min(1,rate/14),-Math.min(1,Math.abs(prevSpin-rate)/4),-Math.min(1,load?shear/load:0),
        -Math.min(1,depth/4),clamp((f?.margin??0)/.12),-Math.min(1,demand/600)]
      prevSpin=rate
      // The support solver deliberately has no frame while a KCC is
      // airborne over a descending tread. It must not earn a support tick.
      const flying=!f&&!model.dynamic&&owner==='kcc'&&!sim.body.grounded
      if(flying)airborne++
      if(!features.every(Number.isFinite)||!(flying?[sim.body.x,sim.body.y,sim.body.z].every(Number.isFinite):
        [f?.center?.x,f?.center?.y,f?.center?.z].every(Number.isFinite)))finite=false
      const row={features}
      if(record){
        capture(nodes,poses,stride*t)
        const jointAxis=f?.motor?.axes?.reduce((a,b)=>Math.abs(b.delta)>Math.abs(a?.delta??0)?b:a,null)
        // Preserve historical R1–R3 replay identities: absent joint telemetry
        // was omitted, while an empty active row was null. Cadence is R4 only.
        const axis=policy?.contract?.schema==='travessia.motor/4'?jointAxis??(!model.dynamic?model.cadence:null):jointAxis
        Object.assign(row,{t,state,stage:f?.control?.stage,owner,depth,load,hand,skull,rate,demand,axis,
          center:f?.center?.toArray()??null,velocity:f?.velocity?.toArray?.(),margin:f?.margin,contacts:(f?.contacts??[]).map(p=>[p.point.toArray(),p.normal.toArray(),p.signed]),
          patches:(f?.reactions??[]).filter(r=>r.patch).map(r=>[r.patch.point.toArray(),r.patch.normal.toArray(),r.patch.normalNs]),
          pair:f?.deepest,root:[sim.body.x,sim.body.z],assistance:f?.auxiliaryAngularNs??0})
      }
      rows.push(row)
    }
    const impacts=model.state.impacts
    const returned=!requested||back!=null&&ownerKcc(model)&&dynamic>0
    const pass=finite&&!fallback&&returned&&requested===impacts&&post>=120&&mm<=4
    const summary={seed:c.seed,kind:c.kind,split:c.split,requested,impacts,dynamic,fall,returnTick:back,post,
      mm,peakTick,fullMm,peak,head:headNs,slip:impulse?slip/impulse:0,spin:spin/Math.max(1,dynamic),
      effort:effort/Math.max(1,dynamic),margin,assistance,active,airborne,strideTicks,maxTempo,finite,fallback,pass,strict:pass&&fullMm<=4,
      features:featureMean(rows),ms:performance.now()-start,ticks}
    if(diagnose)Object.assign(summary,{stats,peakFrame,anatomy})
    if(trace)summary.samples=samples
    return record?{summary,poses,stride,rows,doc,anatomy}:summary
  }finally{
    model.dispose();sim.dispose()
    mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}
function ownerKcc(model){return !model.dynamic&&model.state.owner==='kcc'}
