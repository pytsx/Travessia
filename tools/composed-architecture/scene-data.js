// Scene authoring only: measured public recipes, deterministic terrain profile,
// material-role bindings. No changes to construction modules or game defaults.
import casa from '../architecture/recipes/casa.json' with {type:'json'}
import pavilhao from '../architecture/recipes/pavilhao.json' with {type:'json'}
import {planArchitecture} from '@travessia/engine/architecture'
const recipe=(preset,color,accent,extra={})=>({version:1,preset,color,accent,seed:183,...extra})
const role=Object.freeze({
  wall:recipe('concrete','#b5ab92','#e1d6bd',{scale:1.7,roughness:.85,normal:.65,relief:.35,dirt:.10}),
  stone:recipe('stone','#6c6658','#c5bda7',{scale:.9,roughness:.82,normal:.75,relief:.42,dirt:.13}),
  frame:recipe('wood','#283530','#62705b',{scale:1.6,roughness:.59,relief:.23,normal:.45}),
  metal:recipe('metal','#424c47','#81867b',{scale:1.5,roughness:.46,metalness:.77,wear:.14,normal:.35}),
  wood:recipe('wood','#64482f','#c29a63',{scale:1.2,roughness:.62,normal:.73,relief:.43}),
  tile:recipe('ceramic','#775343','#a87856',{scale:1.1,roughness:.59,relief:.25,normal:.45,dirt:.1}),
  glass:recipe('glass','#8bc4bc','#bddbd7',{opacity:.45,roughness:.10,scale:.5,relief:.02,normal:.15})
})
const pavilionRole=Object.freeze({...role,wall:recipe('stone','#7a725e','#bdb297',{scale:1.25,normal:.55,relief:.3,roughness:.76}),tile:recipe('metal','#42534c','#758473',{scale:.6,roughness:.48,metalness:.61,relief:.1,normal:.35})})
export function placeRecipe(original,offset){
  const doc=structuredClone(original);for(const e of doc.elements)if(e.at)e.at=e.at.map((v,i)=>v+offset[i])
  return doc
}
const pathRecipe={version:1,seed:44,palette:{stone:'#aaa58e'},elements:[
  {id:'entrada',kind:'floor',size:[6.94,.12,1.7],at:[-3.59,0,.83],count:8,jitter:.12,turn:1},
]}
// Four real construction strips outside the native basin footprint.
// Geometry and collision come from the existing floor module, not water.
const coping={version:1,seed:18,palette:{stone:'#9e9887'},elements:[
 {id:'norte',kind:'floor',size:[8.68,.14,.34],at:[5.5,0,-.17],count:1},
 {id:'sul',kind:'floor',size:[8.68,.14,.34],at:[5.5,0,7.17],count:1},
 {id:'oeste',kind:'floor',size:[7,.14,.34],at:[1.33,0,3.5],turn:1,count:1},
 {id:'leste',kind:'floor',size:[7,.14,.34],at:[9.67,0,3.5],turn:1,count:1}
]}
const bindingFor=(doc,roles)=>{
  const plan=planArchitecture(doc),used=new Set(plan.parts.flatMap(p=>p.cap?[p.slot,p.cap.slot]:[p.slot]))
  return {version:1,slots:Object.fromEntries([...used].filter(s=>roles[s]).map(s=>[s,roles[s]]))}
}
export function sceneArchitecture(){
  const entries=[
    {name:'casa',doc:placeRecipe(casa,[-5,0,-6]),roles:role,firstId:1000},
    {name:'pavilhao',doc:placeRecipe(pavilhao,[6,0,-6]),roles:pavilionRole,firstId:1200},
    {name:'caminho',doc:pathRecipe,roles:role,firstId:1400},
  ]
  return entries.map(({roles,...entry})=>({...entry,binding:bindingFor(entry.doc,roles)}))
}

// Shared scene allowance: architecture limits are not one independent budget
// per object. Preflight every exact recipe before any mesh/lease/body.
export function planComposition(entries,{total=120,reserved=0}={}){
  if(!Number.isInteger(total)||total<1||total>120||!Number.isInteger(reserved)||reserved<0||reserved>=total)throw RangeError('Invalid scene collider budget')
  const ids=new Set(),plans=[];let remaining=total-reserved
  for(const entry of entries){
    if(remaining<=0)throw RangeError('No collider capacity remains')
    const plan=planArchitecture(entry.doc,{firstId:entry.firstId,limits:{colliders:remaining}})
    for(const c of plan.colliders){if(ids.has(c.id))throw RangeError('Repeated scene collider id');ids.add(c.id)}
    plans.push({...entry,plan,limit:remaining});remaining-=plan.colliders.length
  }
  return {plans,used:total-reserved-remaining,remaining,reserved,total}
}
export function cottageScene(){
 const cottage=sceneArchitecture().filter(entry=>entry.name!=='pavilhao').map(entry=>{
  if(entry.name!=='casa')return entry
  // Authored visual variation; no collision approximations changed. Fewer
  // floor seams and façade/porch subdivisions use 84 real solids, keeping
  // the same footprint, exact door, roof profile and original ports.
  const doc=structuredClone(entry.doc)
  for(const [id,count] of Object.entries({base:1,frente:1,varanda:3,guarda:1}))doc.elements.find(e=>e.id===id).count=count
  return {...entry,doc}
 })
 return [...cottage,{name:'borda',doc:coping,binding:bindingFor(coping,role),firstId:1600}]
}
