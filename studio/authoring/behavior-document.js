import {compilePosture,postureRecipe,studioBehaviorKinds,studioBehaviorFacts,studioBehaviorValues} from './behavior.js'
export {studioBehaviorKinds,studioBehaviorFacts,studioBehaviorValues}
export function behaviorDocumentCodec(capabilities){
  return {load(doc){compilePosture(doc,capabilities);return structuredClone(doc)},validate(doc){compilePosture(doc,capabilities)}}
}
export const initialBehavior=()=>postureRecipe({range:9,halfAngle:3.14,memory:2,hold:30,priority:5,rest:'idle',alert:'interact'})
export function nextBehaviorId(prefix,items){let i=1;while(items.some(x=>x.id===prefix+'-'+i))i++;return prefix+'-'+i}
export function addBehaviorState(doc,from,capability='idle'){
  const id=nextBehaviorId('estado',doc.states),edge=nextBehaviorId('transicao',doc.transitions)
  doc.states.push({id,hold:0,action:{kind:'observe',capabilities:[capability]}})
  doc.transitions.push({id:edge,from,to:id,priority:1,after:1,cooldown:0,when:[{fact:'mode',op:'eq',value:'track'}]})
  return id
}
export function renameBehaviorState(doc,id,next){
  if(doc.states.some(x=>x.id===next&&x.id!==id))throw Error('Já existe um estado com esse ID.')
  const state=doc.states.find(s=>s.id===id)
  if(!state)throw Error('Estado ausente.')
  state.id=next
  if(doc.initial===id)doc.initial=next
  for(const edge of doc.transitions){if(edge.from===id)edge.from=next;if(edge.to===id)edge.to=next}
}
export function removeBehaviorState(doc,id){
  if(doc.initial===id)throw Error('Escolha outro estado inicial antes de remover.')
  doc.states=doc.states.filter(s=>s.id!==id)
  doc.transitions=doc.transitions.filter(e=>e.from!==id&&e.to!==id)
}
export function addBehaviorEdge(doc,from,to){
  const id=nextBehaviorId('transicao',doc.transitions)
  doc.transitions.push({id,from,to,priority:1,after:1,cooldown:0,when:[{fact:'mode',op:'eq',value:'idle'}]})
  return id
}
export const behaviorComparisonOps=fact=>studioBehaviorFacts[fact]==='number'?['eq','ne','gt','lt','gte','lte']:['eq','ne']
export function initialBehaviorCondition(fact='mode'){
  if(!Object.hasOwn(studioBehaviorFacts,fact))throw Error('Fato indisponível neste host.')
  return {fact,op:'eq',value:studioBehaviorFacts[fact]==='number'?0:studioBehaviorFacts[fact]==='boolean'?true:({mode:'track',kind:'sight',status:'running',reason:'initial'})[fact]??''}
}
