import assert from 'node:assert/strict'

// Called inside the existing rendered campaign, immediately after its real
// first collected landmark and reinforcement. No change to the played visit.
export async function checkEncounterOrchestration(page) {
  const proof=await page.evaluate(()=>{
    const live=lab.game,m=live.mission,w=live.waves
    const liveProof={
      chapter:live.i,completed:m.completed,stage:m.stage,run:m.objectiveState,
      cap:m.pressure.cap,actors:live.mobs.length,serial:w.serial,delay:w.delay,
      ids:live.mobs.map(a=>a.id),
    }
    const Game=live.constructor
    const g=new Game({...structuredClone(live.data),free:false,chapter:2,levels:{},seeds:{2:803196}})
    try{
      const before={delay:g.waves.delay,serial:g.waves.serial,actors:g.mobs.length}
      // A disposable actual bundled Game consumes the existing terrain
      // predicate, not a fake replacement scheduler. Restore it synchronously.
      const depth=g.field.depth
      try{g.field.depth=()=>1;g.waves.tick(g,3)}finally{g.field.depth=depth}
      const denied={delay:g.waves.delay,serial:g.waves.serial,actors:g.mobs.length}
      g.waves.tick(g,1)
      const accepted={delay:g.waves.delay,serial:g.waves.serial,actors:g.mobs.length,id:g.mobs[0]?.id}
      return {live:liveProof,before,denied,accepted}
    }finally{g.disposeMotion()}
  })
  assert.equal(proof.live.chapter,0)
  assert.equal(proof.live.completed,1)
  assert.equal(proof.live.stage,'collect')
  assert.equal(proof.live.run.current,'collect')
  assert.deepEqual(proof.live.run.completed,[])
  assert.ok(proof.live.serial>=1&&proof.live.actors>0&&proof.live.actors<=proof.live.cap)
  assert.ok(proof.live.ids.every(id=>id>=100))
  assert.deepEqual(proof.before,{delay:3,serial:0,actors:0})
  assert.deepEqual(proof.denied,{delay:1,serial:0,actors:0})
  assert.equal(proof.accepted.serial,1)
  assert.equal(proof.accepted.actors,1)
  assert.equal(proof.accepted.id,100)
  assert.ok(proof.accepted.delay>1)
  console.log('Divina campaign objective/encounter runtime:',JSON.stringify(proof))
}
