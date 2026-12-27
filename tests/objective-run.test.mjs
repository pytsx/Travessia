import test from 'node:test'
import assert from 'node:assert/strict'
import { createObjectiveRun, objectives } from '@travessia/engine'

const makeSpec = () => ({ id: 'journey', quests: [
  { id: 'collect', next: 'shelter', radius: 3 }, { id: 'shelter', next: 'depart' }, { id: 'depart' },
  { id: 'alternative', next: 'shelter' }
] })
const rules = () => ({
  collect: (facts, quest) => facts.collected >= quest.radius,
  shelter: facts => facts.safe, depart: facts => facts.departed, alternative: facts => facts.alternate
})
const ready = { collected: 3, safe: true, departed: true, alternate: true }

test('existing objective conditions unchanged; visit run emits a single monotonic transition per step', () => {
  const spec = makeSpec(), handlers = rules()
  const legacy = objectives(spec, handlers)
  assert.equal(legacy('collect', ready), 'shelter')
  const run = createObjectiveRun(spec, handlers, { visit:'visit-1' })
  const progress = { collected: 2, safe: false, departed: false }
  for(let i=0;i<100;i++) assert.equal(run.step(progress), null)
  assert.equal(run.current,'collect')
  assert.deepEqual(run.snapshot().completed,[])
  progress.collected=3
  assert.deepEqual(run.step(progress), {game:'journey',visit:'visit-1',sequence:1,from:'collect',to:'shelter'})
  progress.collected=0
  assert.equal(run.step(progress),null,'prior accepted stage never regresses')
  progress.safe=true
  assert.deepEqual(run.step(progress),{game:'journey',visit:'visit-1',sequence:2,from:'shelter',to:'depart'})
  assert.equal(run.finished,false)
  progress.departed=true
  const terminal=run.step(progress)
  assert.deepEqual(terminal,{game:'journey',visit:'visit-1',sequence:3,from:'depart',to:null})
  assert.ok(Object.isFrozen(terminal))
  assert.equal(run.current,null);assert.equal(run.lastCompleted,'depart');assert.equal(run.finished,true)
  for(let i=0;i<100;i++)assert.equal(run.step(progress),null)
})

test('immutable validated snapshot resumes at exactly accepted prefix; no handler invoked by reconstruction',()=>{
  const spec=makeSpec(),handlers=rules(),first=createObjectiveRun(spec,handlers,{visit:'checkpoint'})
  first.step(ready)
  const persisted=JSON.parse(JSON.stringify(first.snapshot()))
  let queries=0
  const restored=createObjectiveRun(spec,{...handlers,shelter:ctx=>{queries++;return ctx.safe}},
    {visit:'checkpoint', saved:persisted})
  assert.equal(queries,0)
  assert.equal(restored.current,'shelter')
  assert.deepEqual(restored.snapshot(),first.snapshot())
  persisted.completed[0]='corrupted'
  const snap=restored.snapshot()
  assert.deepEqual(snap.completed,['collect'])
  assert.ok(Object.isFrozen(snap)&&Object.isFrozen(snap.completed))
  assert.equal(restored.step(ready).sequence,2)
  assert.equal(queries,1)
  assert.equal(first.current,'shelter','two runtimes never share progress')
  restored.step(ready)
  const complete=createObjectiveRun(spec,handlers,{visit:'checkpoint',saved:restored.snapshot()})
  assert.ok(complete.finished)
  assert.equal(complete.step(ready),null)
  const newVisit=createObjectiveRun(spec,handlers,{visit:'second'})
  assert.equal(newVisit.current,'collect')
})

test('alternate authored start follows the same successor graph and rejects foreign/invalid snapshots',()=>{
  const spec=makeSpec(),handlers=rules(),run=createObjectiveRun(spec,handlers,{visit:'v',initial:'alternative'})
  assert.equal(run.step(ready).to,'shelter')
  const snap=run.snapshot()
  for(const saved of [
    {...snap,version:2},{...snap,game:'foreign'},{...snap,visit:'other'},{...snap,initial:'collect'},
    {...snap,completed:['collect']},{...snap,current:'depart'},{...snap,completed:['alternative','depart']},
    {...snap,completed:Array(4).fill('alternative')},{...snap,completed:new Array(1)}
  ])assert.throws(()=>createObjectiveRun(spec,handlers,{visit:'v',initial:'alternative',saved}),/snapshot/)
  const valid=createObjectiveRun(spec,handlers,{visit:'v',initial:'alternative',saved:snap})
  assert.equal(valid.current,'shelter')
})

test('cyclic or unknown graph, missing handlers and invalid visit/start are rejected before evaluation',()=>{
  const spec=makeSpec(),handlers=rules()
  for(const graph of [
    {id:spec.id,quests:[]},
    {id:spec.id,quests:[{id:'collect'},{id:'collect'}]},
    {id:spec.id,quests:[{id:'collect',next:'missing'}]},
    {id:spec.id,quests:[{id:'collect',next:'collect'}]},
    {id:spec.id,quests:[{id:'collect'},{id:'shelter',next:'depart'},{id:'depart',next:'shelter'}]}
  ])assert.throws(()=>createObjectiveRun(graph,handlers,{visit:'v'}),/objective/)
  assert.throws(()=>createObjectiveRun(spec,{collect:handlers.collect},{visit:'v'}),/shelter/)
  assert.throws(()=>createObjectiveRun(spec,handlers,{visit:'v',initial:'missing'}),/initial/)
  assert.throws(()=>createObjectiveRun(spec,handlers,{visit:''}),/visit/)
})

test('objective graph/handler registration cannot be mutated later; thrown/reentrant evaluation never advances',()=>{
  const spec=makeSpec(),handlers=rules()
  const run=createObjectiveRun(spec,handlers,{visit:'v'})
  spec.quests[0].next='depart'
  handlers.collect=()=>false
  assert.equal(run.step(ready).to,'shelter')
  assert.equal(run.step(ready).to,'depart')
  let attempts=0
  const failed=createObjectiveRun(makeSpec(),{...rules(),collect:()=>{
    attempts++;if(attempts===1)throw Error('host failed');return true
  }},{visit:'fail'})
  assert.throws(()=>failed.step(ready),/host failed/)
  assert.equal(failed.current,'collect')
  assert.equal(failed.step(ready).sequence,1)
  let nested
  nested=createObjectiveRun(makeSpec(),{...rules(),collect:()=>nested.step(ready)},{visit:'nested'})
  assert.throws(()=>nested.step(ready),/Recursive/)
  assert.deepEqual(nested.snapshot().completed,[])
})
