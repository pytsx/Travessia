import {defineEnvironmentalHazard,environmentalHazards} from '@travessia/engine/environmental-hazards'
import {check,fields,socketsOf} from './library.js'

export function compileStorm(doc,library,extent){
  if(doc.stormEvent===undefined)return
  const event=doc.stormEvent
  check(fields(event,['recipe','cost','warning','impact']),'Campos inválidos no evento ambiental.')
  const plan=defineEnvironmentalHazard(event.recipe)
  check(plan.threshold>0&&plan.maxTargets===1&&plan.effect==='exposure'&&Object.values(plan.bounds).every(n=>Math.abs(n)<=extent),
    'O evento precisa ficar dentro do mundo.')
  check(Number.isFinite(event.cost)&&event.cost>=0&&event.cost<=1000000&&
    (!event.cost||library?.performance),'Para consumir um recurso, configure os atributos da ação.')
  for(const key of [event.warning,event.impact]){
    const r=library?.byKey.get(key)
    check(r?.kind==='vfx'&&!socketsOf(r.plan).length,'Aviso e impacto exigem efeitos sem sockets.')
  }
  return plan
}

export function stormSession(doc,{field,sim,signal,actions}){
  if(!doc.stormEvent)return
  const event=doc.stormEvent
  let player,report=''
  const scheduler=environmentalHazards(event.recipe,{
    session:'studio',seed:doc.terrainProfile?.seed??doc.seed,
    impactAt:({x,z})=>({x,z,y:field.height(x,z)}),
    contacts({point}){
      const {x,z,y}=player,feet=field.height(x,z)+y
      const exposed=sim.clearSegment({x,z,y:feet+96},{x,z,y:feet+1.5})
      return [{id:'player',distance:Math.hypot(point.x-x,point.z-z,point.y-feet),exposed}]
    },
    apply:request=>!!event.cost&&actions.expose(request,event.cost),
  })
  return {
    step(body,intensity){
      player=body
      for(const fact of scheduler.advance(scheduler.tick+1,intensity)){
        if(fact.phase!=='cancelled')signal(event[fact.phase],fact.point)
        report=fact.phase==='warning'?'Aviso de descarga':fact.phase==='impact'?
          (fact.targets.some(t=>t.accepted)?'Impacto · recurso consumido':'Impacto'):'Descarga cancelada'
      }
    },
    get status(){return report},
    dispose(){scheduler.dispose()},
  }
}
