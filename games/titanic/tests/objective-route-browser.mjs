import assert from 'node:assert/strict'

// Same route and controller inputs as voyage.test, executed by the actual
// bundled browser Voyage. No teleport, injection of completed objectives,
// or fake game state; the existing test entry exposes the live runtime.
export async function checkObjectiveRoute(page) {
  await page.keyboard.press('p')
  assert.equal(await page.evaluate(()=>lab.status),'pause')
  await page.locator('#secondary').evaluate(button=>button.click())
  assert.equal(await page.evaluate(()=>lab.status),'menu')
  const proof = await page.evaluate(()=>{
    // Fresh normal voyage; run the exact deterministic fixed-step inputs
    // before the next presentation frame. Native game ticks own all physics.
    document.querySelector('#primary').click()
    const g=lab.game,dt=1/60,milestones=[]
    if(g.training||g.time!==0||g.quest!=='rescue')throw Error('Fresh normal voyage required')
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
    const angle=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
    const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
    let ticks=0
    function pilot(goal,assist=false){
      for(let i=0;i<60*45;i++){
        const b=g.boat,error=turn(b.yaw,angle(b,goal)),stop=dist(b,goal)<4.6
        g.tick(dt,{helm:stop?0:Math.max(-1,Math.min(1,error*2)),
          power:Math.abs(error)<.27&&!stop?1:0,brake:stop||Math.abs(error)>.44,assist})
        ticks++
        if(assist?g.target!==goal||g.state==='won':stop){
          milestones.push({ticks,people:g.people,quest:g.quest,objectives:g.objectiveState,state:g.state})
          return
        }
      }
      throw Error('Native voyage route did not complete')
    }
    for(let n=0;n<3;n++)pilot(g.target,true)
    pilot({x:-59,z:15})
    for(let n=0;n<4;n++)pilot(g.target,true)
    pilot({x:-24,z:-8});pilot({x:18,z:-9})
    for(let n=0;n<2;n++)pilot(g.target,true)
    pilot({x:35,z:65});pilot({x:-40,z:73});pilot(g.target,true)
    return {ticks,time:g.time,people:g.people,state:g.state,quest:g.quest,
      integrity:g.integrity,seats:g.survivors.map(p=>p.seat).sort((a,b)=>a-b),
      objectives:g.objectiveState,milestones}
  })
  const eight=proof.milestones.find(p=>p.people===8)
  const nine=proof.milestones.find(p=>p.people===9)
  assert.deepEqual([eight.quest,eight.objectives.current,eight.objectives.completed],['rescue','rescue',[]])
  assert.deepEqual([nine.quest,nine.objectives.current,nine.objectives.completed],['dock','dock',['rescue']])
  assert.deepEqual([proof.people,proof.state,proof.quest,proof.integrity],[9,'won','dock',100])
  assert.deepEqual(proof.seats,[0,1,2,3,4,5,6,7,8])
  assert.equal(proof.objectives.current,null)
  assert.deepEqual(proof.objectives.completed,['rescue','dock'])
  await page.waitForFunction(()=>lab.status==='won'&&document.querySelector('#title').textContent==='Porto seguro')
  console.log('Titanic native compiled route objectives',{ticks:proof.ticks,time:proof.time,
    people:proof.people,integrity:proof.integrity,completed:proof.objectives.completed})
  return proof
}
