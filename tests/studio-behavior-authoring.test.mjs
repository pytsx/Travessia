import test from 'node:test'
import assert from 'node:assert/strict'
import {history} from '../studio/history.js'
import {actorSpec,blank,makeWorld,simulate,validate} from '../studio/world.js'
import {saveRecipe,bindRecipe,compileLibrary} from '../studio/authoring/library.js'
import {compilePosture,observers} from '../studio/authoring/behavior.js'
import {behaviorDocumentCodec,initialBehavior,addBehaviorState,renameBehaviorState,removeBehaviorState,addBehaviorEdge,initialBehaviorCondition,behaviorComparisonOps} from '../studio/authoring/behavior-document.js'
const capabilities=actorSpec.actions
function graph(){
  const d=initialBehavior();d.senses.range=6;d.senses.memory=.2
  const id=addBehaviorState(d,'alert','dance');renameBehaviorState(d,id,'vigia');d.states.at(-1).hold=8
  const enter=d.transitions.at(-1);enter.after=30;enter.priority=8
  const exit=addBehaviorEdge(d,'vigia','rest');d.transitions.find(e=>e.id===exit).cooldown=2
  return d
}
function world(blocked=false){
  const doc=blank(),actor={id:1,kind:'actor',solid:true,x:0,y:0,z:3,yaw:180,scale:1}
  doc.entities.push(actor,{...actor,id:2,x:18,model:'woman'})
  if(blocked)doc.entities.push({id:3,kind:'block',solid:true,x:0,y:0,z:5,yaw:0,scale:2})
  saveRecipe(doc,'behavior','vigia',graph());for(const id of [1,2])bindRecipe(doc,'vigia',id)
  return validate(doc)
}
test('arbitrary native graph edits are atomic; rename preserves refs, invalid edges cannot enter history',()=>{
  const codec=behaviorDocumentCodec(capabilities),edits=history(initialBehavior(),codec),initial=edits.document
  let added
  edits.edit(d=>{added=addBehaviorState(d,'alert','dance')});assert.equal(edits.document.states.length,3)
  edits.edit(d=>renameBehaviorState(d,added,'vigia'))
  edits.edit(d=>addBehaviorEdge(d,'vigia','rest'))
  const next=edits.document;assert.ok(next.transitions.some(e=>e.to==='vigia'));assert.ok(next.transitions.some(e=>e.from==='vigia'))
  for(const change of [d=>{d.transitions[0].to='absent'},d=>{d.states[0].action.kind='chase'},d=>{d.states[0].action.capabilities=['unknown']},d=>{d.inputs=['unsupported']},d=>removeBehaviorState(d,d.initial),d=>{d.transitions=[]},d=>{d.transitions[0].when=[{fact:'distance',op:'eq',value:'far'}]},d=>{d.transitions[0].when=[{fact:'status',op:'eq',value:'completed'}]},d=>{d.transitions[0].when=[{fact:'kind',op:'eq',value:'sound'}]}]){
    assert.throws(()=>edits.edit(change));assert.deepEqual(edits.document,next)
  }
  edits.undo();edits.redo();assert.deepEqual(edits.document,next)
  assert.deepEqual(codec.load(JSON.parse(JSON.stringify(next))),next)
  assert.equal(initialBehaviorCondition('grounded').value,true);assert.deepEqual(behaviorComparisonOps('mode'),['eq','ne']);assert.ok(behaviorComparisonOps('elapsed').includes('gte'))
  assert.deepEqual(compilePosture(initial,capabilities).recipe.states,initial.states)
})
test('real native Studio LOS, fixed-tick graph, independent actors, memory expiry, no authored mutation',()=>{
  const d=world(),before=JSON.stringify(d),terrain=makeWorld(d),sim=simulate(d,terrain),agents=observers(compileLibrary(d,capabilities),d,sim,terrain.field,capabilities)
  try{
    const states=new Set();for(let i=0;i<150;i++){agents.step({x:0,y:0,z:7});states.add(agents.intents.get(1).state)}
    assert.ok(states.has('alert'));assert.ok(states.has('vigia'));assert.equal(agents.intents.get(1).capability,'dance')
    assert.equal(agents.intents.get(2).state,'rest');assert.match(agents.describe(),/#1 · vigia \/ track → dance · transicao-1 @\d+/)
    for(let i=0;i<150;i++)agents.step({x:0,y:0,z:20})
    assert.equal(agents.intents.get(1).state,'rest');assert.equal(agents.intents.get(2).state,'rest')
    assert.equal(JSON.stringify(d),before);assert.deepEqual(validate(JSON.parse(before)),d)
  }finally{agents.dispose();sim.dispose()}
  const blocked=world(true),bt=makeWorld(blocked),bs=simulate(blocked,bt),ba=observers(compileLibrary(blocked,capabilities),blocked,bs,bt.field,capabilities)
  try{for(let i=0;i<150;i++)ba.step({x:0,y:0,z:7});assert.equal(ba.intents.get(1).state,'rest')}finally{ba.dispose();bs.dispose()}
})
