import {behaviorBatch,compileBehavior,createBehavior,observationFields} from '@travessia/engine/behavior'

// The stationary host can present a pose, but has no authority to move a collider.
export function postureRecipe({range,halfAngle,memory,hold,priority,rest,alert}){
  return {version:1,id:'proximity',initial:'rest',senses:{range,halfAngle,memory,capacity:4},inputs:[],
    states:[
      {id:'rest',action:{kind:'rest',capabilities:[rest]}},
      {id:'alert',hold,action:{kind:'alert',capabilities:[alert]}},
    ],transitions:[
      {id:'near',from:'rest',to:'alert',priority,when:[{fact:'mode',op:'eq',value:'track'}]},
      {id:'lost',from:'alert',to:'rest',priority:1,when:[{fact:'mode',op:'eq',value:'idle'}]},
    ]}
}
// The engine validates graph semantics; the Studio host validates only its actual ports.
// No movement/request is accepted until this host has native locomotion/authority wiring.
export const studioBehaviorKinds=Object.freeze(['rest','wait','observe','alert','abandon'])
export const studioBehaviorFacts=Object.freeze(Object.fromEntries(Object.entries(observationFields).filter(([key])=>key!=='status')))
export const studioBehaviorValues=Object.freeze({mode:Object.freeze(['idle','track','investigate']),kind:Object.freeze(['none','sight'])})
export function compilePosture(doc,capabilities){
  const plan=compileBehavior(doc)
  if(plan.recipe.inputs.length)throw Error('Entradas externas ainda não disponíveis neste host.')
  for(const e of plan.recipe.transitions)for(const condition of e.when){
    if(!Object.hasOwn(studioBehaviorFacts,condition.fact)||studioBehaviorValues[condition.fact]&&!studioBehaviorValues[condition.fact].includes(condition.value))
      throw Error('Fato ou valor não disponível neste host: '+condition.fact+'.')
  }
  for(const {action} of plan.recipe.states){
    if(!studioBehaviorKinds.includes(action.kind))throw Error('Ação de comportamento não disponível no Studio: '+action.kind+'. Use posturas estacionárias.')
    if(action.capabilities?.some(k=>!capabilities.includes(k)))throw Error('Perfil incompatível com as posturas disponíveis.')
  }
  return plan
}
export function observers(library,doc,sim,field,capabilities,saved){
  const rows=[],batch=behaviorBatch({budget:8}),intents=new Map(),transitions=new Map()
  const point={id:'player',x:0,y:0,z:0}
  // Only the ordinary monolithic terrain is certified here. A valley can
  // expose a walk-support cap instead of physical bed; streamed/voxel and
  // aquatic surfaces retain their previous object-only port until certified.
  const terrainSight=doc.voxelTerrain===undefined&&
    !(doc.terrainProfile===undefined&&doc.worldSize===256)&&!doc.terrainProfile?.valley&&
    doc.riverCrossing===undefined&&doc.water===undefined&&!field.riverWater&&!field.shallowWater&&
    !doc.ecology?.strokes?.some(s=>s.kind==='river')
  for(const link of library?.bindings??[]){
    if(link.kind!=='behavior')continue
    const e=doc.entities.find(entity=>entity.id===link.target)
    const self={x:e.x,z:e.z,y:field.height(e.x,e.z)+e.y+1.5*e.scale,yaw:e.yaw*Math.PI/180,grounded:true}
    const behavior=createBehavior(link.plan,{actor:'actor-'+e.id,visit:'studio',seed:doc.seed,home:self,checkpoint:saved?.[e.id]})
    rows.push({id:e.id,behavior,frame:{self,target:point,capabilities,clear:()=>terrainSight?sim.clearSegment(self,point,e.id,{terrain:'native-heightfield'}):sim.clearSegment(self,point,e.id)}})
  }
  if(!rows.length)return
  let disposed=false
  return {
    checkpoint:()=>Object.fromEntries(rows.map(row=>[row.id,row.behavior.checkpoint()])),
    actorIds(){return disposed?[]:rows.map(row=>row.id)},
    inspect(id){
      if(disposed)return null
      const row=rows.find(row=>row.id===id)
      if(!row)return null
      // Native inspection at the current accepted fixed tick. No extra sample,
      // raycast, input, feedback or advance. Detach all values from the runtime.
      const snapshot=row.behavior.inspect()
      return structuredClone({...snapshot,time:row.behavior.now})
    },
    step(body){
      point.x=body.x;point.z=body.z;point.y=field.height(body.x,body.z)+body.y+1.5
      batch.step(rows).forEach((intent,i)=>{
        const id=rows[i].id
        if(!intent)return
        intents.set(id,intent)
        if(intent.transition)transitions.set(id,{edge:intent.transition,tick:intent.tick})
      })
    },
    intents,
    describe(){
      return [...intents].slice(0,3).map(([id,i])=>{const t=transitions.get(id);return '#'+id+' · '+i.state+' / '+i.mode+' → '+(i.capability??'—')+(t?' · '+t.edge+' @'+t.tick:'')}).join(' · ')
    },
    dispose(){if(disposed)return;disposed=true;for(const row of rows)row.behavior.dispose();intents.clear();transitions.clear()},
  }
}
