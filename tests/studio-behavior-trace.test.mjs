import test from 'node:test'
import assert from 'node:assert/strict'
import {actorSpec,blank,makeWorld,simulate,validate} from '../studio/world.js'
import {saveRecipe,bindRecipe,compileLibrary} from '../studio/authoring/library.js'
import {observers,postureRecipe} from '../studio/authoring/behavior.js'
import {behaviorTraceRows} from '../studio/authoring/behavior-trace.js'

function fixture(blocked=false){
  const doc=blank()
  const actor={id:1,kind:'actor',solid:true,x:0,y:0,z:3,yaw:180,scale:1}
  doc.entities.push(actor,{...actor,id:2,x:18})
  if(blocked)doc.entities.push({id:3,kind:'block',solid:true,x:0,y:0,z:5,yaw:0,scale:2})
  saveRecipe(doc,'behavior','vigia',postureRecipe({range:6,halfAngle:1.35,memory:.7,hold:0,priority:1,rest:'idle',alert:'talk'}))
  for(const id of [1,2])bindRecipe(doc,'vigia',id)
  validate(doc)
  const terrain=makeWorld(doc),sim=simulate(doc,terrain)
  let los=0
  const port={clearSegment(...args){los++;return sim.clearSegment(...args)}}
  const agents=observers(compileLibrary(doc,actorSpec.actions),doc,port,terrain.field,actorSpec.actions)
  return {doc,agents,los:()=>los,dispose(){agents.dispose();sim.dispose()}}
}

test('actual selected NPC trace is detached, contains native evidence and history, never resamples LOS or advances tick',()=>{
  const a=fixture(),b=fixture(),before=JSON.stringify(a.doc)
  const near={x:0,y:0,z:7},far={x:1,y:0,z:20}
  try{
    assert.deepEqual(a.agents.actorIds(),[1,2])
    assert.equal(a.agents.inspect(3),null)
    assert.equal(a.agents.inspect(1).intent,null)
    let remembered
    for(let tick=1;tick<=180;tick++){
      const body=tick<=60?near:far
      a.agents.step(body);b.agents.step(body)
      const rays=a.los()
      const trace=a.agents.inspect(1),other=a.agents.inspect(2)
      assert.equal(trace.tick,tick);assert.equal(other.tick,tick)
      assert.equal(a.los(),rays);assert.equal(a.los(),b.los())
      assert.deepEqual([...a.agents.intents],[...b.agents.intents])
      assert.equal(other.intent.mode,'idle')
      if(tick===60){
        assert.equal(trace.state,'alert');assert.equal(trace.intent.mode,'track')
        assert.equal(trace.memory.length,1)
        assert.deepEqual(trace.memory[0].position,{x:0,z:7})
        assert.ok(trace.history.some(h=>h.from==='rest'&&h.to==='alert'))
        const rows=behaviorTraceRows(trace)
        assert.match(rows.find(([k])=>k==='Percepção')[1],/visão atual/)
        assert.match(rows.find(([k])=>k.startsWith('Memória'))[1],/X 0.00 \/ Z 7.00/)
        trace.memory[0].position.z=999;trace.intent.mode='fake';trace.history.length=0
        assert.equal(a.agents.inspect(1).memory[0].position.z,7)
        assert.equal(a.agents.intents.get(1).mode,'track')
      }
      if(trace.intent.mode==='investigate'&&!remembered){
        remembered=trace
        assert.deepEqual(trace.memory[0].position,{x:0,z:7},'must not show current hidden target')
        assert.ok(trace.time>trace.memory[0].observedAt)
      }
    }
    assert.ok(remembered)
    const final=a.agents.inspect(1)
    assert.equal(final.intent.mode,'idle');assert.equal(final.state,'rest');assert.deepEqual(final.memory,[])
    assert.ok(final.history.some(h=>h.from==='alert'&&h.to==='rest'))
    assert.deepEqual(final,b.agents.inspect(1))
    assert.equal(JSON.stringify(a.doc),before)
    a.agents.dispose();assert.deepEqual(a.agents.actorIds(),[]);assert.equal(a.agents.inspect(1),null)
  }finally{a.dispose();b.dispose()}
})

test('real solid wall blocks perception; trace never manufactures hidden position or decision',()=>{
  const a=fixture(true)
  try{
    for(let i=0;i<60;i++)a.agents.step({x:0,y:0,z:7})
    assert.ok(a.los()>0)
    const trace=a.agents.inspect(1)
    assert.equal(trace.state,'rest');assert.equal(trace.intent.mode,'idle');assert.equal(trace.intent.source,null)
    assert.deepEqual(trace.memory,[]);assert.equal(trace.intent.goal,null)
    assert.ok(!behaviorTraceRows(trace).some(([k])=>k.startsWith('Memória')))
  }finally{a.dispose()}
})

test('temporary paused Console visibility never changes author drawer, maximized state or saved preferences',async()=>{
  const {layout}=await import('../studio/workspace/layout.js')
  const nodes=new Map(),style=new Map(),saved=[]
  const node=id=>{
    if(!nodes.has(id))nodes.set(id,{id,hidden:false,attributes:new Map(),
      setAttribute(k,v){this.attributes.set(k,v)},querySelectorAll(){return []},
      style:{setProperty(k,v){style.set(k,v)}}})
    return nodes.get(id)
  }
  // The pure layout adapter uses DOM IDs and browser preferences only.
  const prior={document:globalThis.document,localStorage:globalThis.localStorage,matchMedia:globalThis.matchMedia}
  globalThis.document={getElementById:node}
  globalThis.localStorage={getItem:()=>null,setItem:(...v)=>saved.push(v)}
  globalThis.matchMedia=()=>({matches:false,addEventListener(){}})
  try{
    const ui=layout(node('ws'))
    ui.open('timeline');assert.equal(node('ws-timeline-page').hidden,false)
    ui.play(true);assert.equal(node('ws-drawer').hidden,true)
    ui.inspect(true);assert.equal(node('ws-drawer').hidden,false);assert.equal(node('ws-console-page').hidden,false)
    assert.equal(node('ws-content-page').hidden,true);assert.equal(node('ws-timeline-page').hidden,true)
    ui.inspect(false);assert.equal(node('ws-drawer').hidden,true)
    ui.play(false);assert.equal(node('ws-timeline-page').hidden,false)
    assert.deepEqual(saved,[])
    ui.toggle();assert.equal(node('ws-drawer').hidden,true)
    ui.play(true);ui.inspect(true);assert.equal(node('ws-console-page').hidden,false)
    ui.play(false);assert.equal(node('ws-drawer').hidden,true,'prior maximized editor stays maximized')
    assert.deepEqual(saved,[])
  }finally{for(const [key,value] of Object.entries(prior))if(value===undefined)delete globalThis[key];else globalThis[key]=value}
})
