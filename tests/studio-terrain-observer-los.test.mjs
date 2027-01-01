import test from 'node:test'
import assert from 'node:assert/strict'
import {actorSpec,blank,makeWorld,simulate,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '../engine/src/living-environment.js'
import {saveRecipe,bindRecipe,compileLibrary} from '../studio/authoring/library.js'
import {observers,postureRecipe} from '../studio/authoring/behavior.js'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {defaultRiverCrossing} from '../engine/src/river-crossing.js'

await prepareCharacters()
const native={terrain:'native-heightfield'}
function document({ridge=false,block=false,bridge=false}={}){
  const d={...blank(),relief:'flat',environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
    ...(!bridge?{ecology:{...territory(42),strokes:ridge?[{kind:'raise',points:[[-5,0],[5,0]],radius:3,softness:.3,strength:1,erase:false}]:[]}}:
      {terrainProfile:{version:1,size:[32,32],margin:0,resolution:64,seed:42,biome:'river',weather:'clear',hour:12,
        valley:{radius:8,amplitude:4,crossingOffset:0,pathEnd:15,start:15,end:-15},
        water:{components:[],sharpness:0,current:[.52,0]}},riverCrossing:{...defaultRiverCrossing}}),
    entities:[{id:1,kind:'actor',solid:true,x:0,y:0,z:-5,yaw:180,scale:1},
      ...(!bridge?[{id:2,kind:'ball',solid:true,x:10,y:2,z:10,yaw:0,scale:1}]:[])]}
  if(block)d.entities.push({id:3,kind:'block',solid:true,x:0,y:0,z:0,yaw:0,scale:2})
  saveRecipe(d,'behavior','hill-watcher',postureRecipe({range:16,halfAngle:1.35,memory:.7,hold:0,priority:1,rest:'idle',alert:'talk'}))
  bindRecipe(d,'hill-watcher',1)
  return validate(d)
}
function fixture(options,legacy=false){
  const doc=document(options),terrain=makeWorld(doc),sim=simulate(doc,terrain),field=terrain.field,calls=[]
  const agents=observers(compileLibrary(doc,actorSpec.actions),doc,{clearSegment(a,b,id,policy){
    calls.push(policy);return legacy?sim.clearSegment(a,b,id):sim.clearSegment(a,b,id,policy)
  }},field,actorSpec.actions)
  const eye=z=>({x:0,z,y:field.height(0,z)+1.5})
  return {doc,field,sim,agents,calls,eye,dispose(){agents.dispose();sim.dispose()}}
}
const far={x:0,y:0,z:5},near={x:0,y:0,z:-3.8}
test('actual native ridge occludes a stationary observer without altering object-only rays or native integration',()=>{
  const a=fixture({ridge:true},true),b=fixture({ridge:true}),flat=fixture({}),wall=fixture({block:true})
  try{
    assert.ok(b.field.height(0,0)>3)
    assert.deepEqual(a.field.heights,b.field.heights)
    const from=b.eye(-5),to=b.eye(5)
    assert.equal(b.sim.clearSegment(from,to,1),true,'legacy narrow object query')
    assert.equal(b.sim.clearSegment(from,to,1,native),false)
    assert.equal(flat.sim.clearSegment(flat.eye(-5),flat.eye(5),1,native),true)
    assert.equal(flat.sim.clearSegment(flat.eye(-5),{x:33,y:2,z:0},1,native),false)
    assert.equal(flat.sim.clearSegment(flat.eye(-5),flat.eye(5),1,{terrain:'unknown'}),false)
    assert.equal(wall.sim.clearSegment(wall.eye(-5),wall.eye(5),1),false)
    assert.equal(wall.sim.clearSegment(wall.eye(-5),wall.eye(5),1,native),false)
    for(let i=0;i<60;i++){
      for(const f of [a,b,flat,wall]){f.sim.step(1/60);f.agents.step(far)}
      assert.deepEqual(a.sim.colliders(),b.sim.colliders())
      assert.deepEqual(a.sim.stats,b.sim.stats)
    }
    assert.equal(a.agents.inspect(1).intent.mode,'track')
    assert.equal(flat.agents.inspect(1).intent.mode,'track')
    for(const f of [b,wall]){
      const trace=f.agents.inspect(1)
      assert.equal(trace.tick,60);assert.equal(trace.intent.mode,'idle');assert.deepEqual(trace.memory,[])
      assert.equal(trace.intent.goal,null);assert.ok(f.calls.length>0)
    }
    assert.ok(b.calls.every(c=>c?.terrain==='native-heightfield'))
  }finally{for(const f of [a,b,flat,wall])f.dispose()}
})
test('real ridge hides a previously visible target; old observation is not refreshed and expires normally',()=>{
  const b=fixture({ridge:true})
  try{
    assert.equal(b.sim.clearSegment(b.eye(-5),b.eye(-3.8),1,native),true)
    for(let i=0;i<15;i++)b.agents.step(near)
    const seen=b.agents.inspect(1)
    assert.equal(seen.intent.mode,'track');assert.equal(seen.memory.length,1)
    assert.deepEqual(seen.memory[0].position,{x:0,z:-3.8})
    let investigated=false,trace
    for(let i=0;i<61;i++){
      b.agents.step(far);trace=b.agents.inspect(1)
      if(trace.intent.mode==='investigate')investigated=true
      if(trace.memory.length){
        const [{strength,...remembered}]=trace.memory,[{strength:initialStrength,...original}]=seen.memory
        assert.deepEqual(remembered,original,'hidden target never refreshes old observation');assert.ok(strength<=initialStrength)
      }
    }
    assert.ok(investigated);assert.equal(trace.intent.mode,'idle');assert.deepEqual(trace.memory,[])
    assert.equal(trace.tick,76)
  }finally{b.dispose()}
})
test('explicit missing authority fails closed; valley/bridge observer retains its object-only port',()=>{
  const f=fixture({bridge:true})
  const plain=makeWorld(document()).field
  const staticWorld=rigidWorld(plain,{staticOnly:true}),streamed=rigidWorld(plain,{streamedTerrain:true})
  const from={x:0,y:2,z:0},to={x:0,y:2,z:5}
  try{
    for(const world of [staticWorld,streamed]){
      assert.equal(world.clearSegment(from,to),true)
      assert.equal(world.clearSegment(from,to,null,native),false)
      assert.equal(world.clearSegment(from,from,null,native),false)
    }
    assert.equal(f.sim.clearSegment(from,to,null,native),false)
    assert.equal(f.sim.clearSegment(from,to),true)
    f.agents.step(far)
    assert.ok(f.calls.length>0)
    assert.ok(f.calls.every(c=>c===undefined),'do not treat bridge walk-support cap as opaque terrain')
    staticWorld.dispose()
    assert.equal(staticWorld.clearSegment(from,to,null,native),false)
  }finally{staticWorld.dispose();streamed.dispose();f.dispose()}
})
