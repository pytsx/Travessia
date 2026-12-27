import { sceneTransitionSession } from '@travessia/engine/scene-transition'

// Opt-in scene lab, not a second world or renderer. The authored positions
// define two Z regions; crossing/dynamic/imported or catalogue vegetation entities are shared conservatively.
// The single existing Rapier world retains every collider for safe traversal;
// only render membership is activated/released by the streaming lease.
const zones=Object.freeze([{id:'negative',start:-32,end:0},{id:'positive',start:0,end:32}])
export function studioTransition(doc,view,sandbox=null){
  let checkpoint=null,lastZone=null,visited=0,disposed=false,failure=null
  const membership=new Map(zones.map(z=>[z.id,[]]))
  const shared=[]
  for(const e of doc.entities){
    const common=e.kind==='ball'||e.dynamic===true||['glb','vegetation'].includes(e.kind)||Math.abs(e.z)<=3*e.scale
    if(common){shared.push(e.id);for(const ids of membership.values())ids.push(e.id)}
    else membership.get(e.z<0?'negative':'positive').push(e.id)
  }
  const restore=()=>{for(const e of doc.entities)view.segmentVisibility(e.id,true)}
  const session=sceneTransitionSession({id:'studio-authored-z-segments',
    readCheckpoint:()=>checkpoint,writeCheckpoint:next=>{checkpoint=next},rollback:restore,
    acquire:id=>view.segmentVisibility(id,true),release:id=>view.segmentVisibility(id,false),
    ownerCapacity:2,resourceCapacity:120})
  let stream
  const update=(z,body)=>{
    if(disposed||failure)return
    stream.update(z)
    const current=stream.current
    if(stream.ready(z)&&current!==lastZone){
      lastZone=current;visited++
      session.writeCheckpoint({zone:current,z})
      if(body)sandbox?.write(current,body)
    }
  }
  return Object.freeze({
    async start(z,body){
      try{
        session.prepare(()=>{for(const e of doc.entities)if(!view.segmentObject(e.id))throw Error("Objeto autorado ausente.")})
        session.activate(()=>{
          for(const e of doc.entities)view.segmentVisibility(e.id,false)
          stream=session.stream(zones,{ahead:6,behind:6,prepare:zone=>membership.get(zone.id),
            activate:(zone,ids)=>session.retain(zone.id,ids),
            release:zone=>session.release(zone.id),onError:(_,error)=>{failure=error;session.abort(error)}})
          update(z,body)
        })
        await stream.settle()
        if(disposed)return false
        if(failure||!stream.ready(z))throw Error('Segmento inicial indisponível.')
        update(z,body);return true
      }catch(error){session.abort(error);restore();throw error}
    },
    update,
    state(diagnostics=false){
      return Object.freeze({current:lastZone,active:stream?.active??[],visited,failed:!!failure,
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
