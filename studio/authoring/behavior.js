import {behaviorBatch,compileBehavior,createBehavior} from '@travessia/engine/behavior'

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
export function compilePosture(doc,capabilities){
  const plan=compileBehavior(doc)
  const {states,senses,transitions}=plan.recipe
  const [rest,alert]=states.map(s=>s.action.capabilities?.[0])
  const expected=postureRecipe({...senses,rest,alert,hold:states[1]?.hold,priority:transitions[0]?.priority})
  const same=(a,b)=>a===b||!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&
    Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
  if(!same(doc,expected)||![rest,alert].every(k=>capabilities.includes(k)))throw Error('Perfil incompatível com as posturas disponíveis.')
  return plan
}
export function observers(library,doc,sim,field,capabilities){
  const rows=[],batch=behaviorBatch({budget:8}),intents=new Map()
  const point={id:'player',x:0,y:0,z:0}
  for(const link of library?.bindings??[]){
    if(link.kind!=='behavior')continue
    const e=doc.entities.find(entity=>entity.id===link.target)
    const self={x:e.x,z:e.z,y:field.height(e.x,e.z)+e.y+1.5*e.scale,yaw:e.yaw*Math.PI/180,grounded:true}
    const behavior=createBehavior(link.plan,{actor:'actor-'+e.id,visit:'studio',seed:doc.seed,home:self})
    rows.push({id:e.id,behavior,frame:{self,target:point,capabilities,clear:()=>sim.clearSegment(self,point,e.id)}})
  }
  if(!rows.length)return
  return {
    step(body){
      point.x=body.x;point.z=body.z;point.y=field.height(body.x,body.z)+body.y+1.5
      batch.step(rows).forEach((intent,i)=>intents.set(rows[i].id,intent))
    },
    intents,
    describe(){
      return [...intents].slice(0,3).map(([id,i])=>'#'+id+' · '+i.state+' / '+i.mode+' → '+(i.capability??'—')).join(' · ')
    },
    dispose(){for(const row of rows)row.behavior.dispose();intents.clear()},
  }
}
