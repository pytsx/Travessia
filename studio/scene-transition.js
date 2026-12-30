import {coursePlan} from './bridge-course.js'
import { sceneTransitionSession,sceneTransitionProgress } from '@travessia/engine/scene-transition'

// Opt-in resident corridor, not a second world or renderer. Legacy preview
// keeps precisely the two original Z halves; a future author document may
// supply a bounded axis/partition profile. No collider is unloaded here.
const legacySegments=Object.freeze({version:1,axis:'z',cuts:Object.freeze([0]),ahead:6,behind:6})
export function studioSegmentPlan(value){
  const authored=value!==undefined,raw=value===undefined?legacySegments:value
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['version','axis','cuts','ahead','behind'].includes(k))||
     raw.version!==1||!['x','z'].includes(raw.axis)||!Array.isArray(raw.cuts)||raw.cuts.length<1||raw.cuts.length>7||
     !Number.isFinite(raw.ahead)||raw.ahead<1||raw.ahead>32||!Number.isFinite(raw.behind)||raw.behind<0||raw.behind>32)
    throw Error('Plano de segmentos inválido.')
  const limits=[-32,...raw.cuts,32]
  if(limits.some((x,i)=>!Number.isFinite(x)||(i>0&&x-limits[i-1]<4)))throw Error('Segmentos residentes precisam de pelo menos 4 m, em ordem.')
  const zones=limits.slice(0,-1).map((start,i)=>({id:authored?'segment-'+i:(i?'positive':'negative'),start,end:limits[i+1]}))
  return {axis:raw.axis,profile:{version:1,zones,ahead:raw.ahead,behind:raw.behind,retention:0}}
}
export function validateStudioSegments(doc){
  if(doc?.sceneSegments===undefined)return undefined
  if(doc.worldSize===256||doc.terrainProfile!==undefined)throw Error('Segmentos autorados requerem o mundo residente de 64 m.')
  studioSegmentPlan(doc.sceneSegments)
  return doc.sceneSegments
}
export function studioTransition(doc,view,sandbox=null,definition=undefined){
  const course=doc.bridgeCourse
  const {axis,profile}=course?coursePlan(doc):studioSegmentPlan(definition),progress=sceneTransitionProgress(profile),zones=progress.plan.zones
  let checkpoint=null,disposed=false,failure=null
  const membership=new Map(zones.map(z=>[z.id,[]])),shared=[]
  const station=value=>course?(value-course.center)*course.sign:value
  for(const e of doc.entities){
    const common=e.kind==='ball'||e.dynamic===true||(course?
      course.pinned.includes(e.id)||e.kind==='actor'||e.solid: ['glb','vegetation'].includes(e.kind))
    const location=station(e[axis]),radius=3*e.scale
    const member=common?zones:progress.regionsFor(location-radius,location+radius)
    if(member.length>1)shared.push(e.id)
    for(const zone of member)membership.get(zone.id).push(e.id)
  }
  const restore=()=>{for(const e of doc.entities)view.segmentVisibility(e.id,true)}
  const session=sceneTransitionSession({id:'studio-authored-z-segments',
    readCheckpoint:()=>checkpoint,writeCheckpoint:next=>{checkpoint=next},rollback:restore,
    acquire:id=>view.segmentVisibility(id,true),release:id=>view.segmentVisibility(id,false),
    ownerCapacity:zones.length,resourceCapacity:120})
  let stream
  const coordinate=(z,body)=>station(axis==='z'?z:body?.x)
  const update=(z,body)=>{
    if(disposed||failure)return
    const accepted=coordinate(z,body)
    if(!Number.isFinite(accepted))throw Error('Posição autoritativa do segmento indisponível.')
    const visit=progress.advance(stream,accepted)
    if(visit){
      session.writeCheckpoint({zone:visit.zone,z})
      if(body)sandbox?.write(visit.zone,body)
    }
  }
  return Object.freeze({
    async start(z,body){
      try{
        session.prepare(()=>{for(const e of doc.entities)if(!view.segmentObject(e.id))throw Error("Objeto autorado ausente.")})
        session.activate(()=>{
          for(const e of doc.entities)view.segmentVisibility(e.id,false)
          stream=session.stream(zones,{ahead:progress.plan.ahead,behind:progress.plan.behind,prepare:zone=>membership.get(zone.id),
            activate:(zone,ids)=>session.retain(zone.id,ids),
            release:zone=>session.release(zone.id),onError:(_,error)=>{failure=error;session.abort(error)}})
          update(z,body)
        })
        await stream.settle()
        if(disposed)return false
        if(failure||!stream.ready(coordinate(z,body)))throw Error('Segmento inicial indisponível.')
        update(z,body);return true
      }catch(error){session.abort(error);restore();throw error}
    },
    update,
    get region(){return progress.current},
    state(diagnostics=false){
      return Object.freeze({current:progress.current,active:stream?.active??[],visited:progress.visited,axis,failed:!!failure,
        shared:shared.length,resources:session.resources,checkpointStatus:sandbox?.status,
        ...(diagnostics?{checkpoint:failure?checkpoint:session.readCheckpoint(),
          objects:doc.entities.map(e=>({id:e.id,references:session.references(e.id),...view.segmentObject(e.id)})),
          sharedIds:[...shared]}:{})})
    },
    dispose(){
      if(disposed)return
      disposed=true;try{session.dispose()}finally{restore()}
    }
  })
}

// Streaming membership and view-dependent LOD are independent restrictions.
// Neither a camera update nor a segment lease may reveal an object hidden by
// the other. New visuals begin visible until either owner provides its state.
export function setStudioVisibility(visual,{segment,lod}){
  if(segment!==undefined)visual.segmentVisible=segment
  if(lod!==undefined)visual.lodVisible=lod
  visual.root.visible=visual.segmentVisible!==false&&visual.lodVisible!==false
}
