import assert from 'node:assert/strict'
// Runs the bundled native runtime in Chrome, on a synthetic disposable
// Game instance cloned from the existing browser's own test profile.
export async function checkNpcMemory(page){
  const result=await page.evaluate(async()=>{
    const saved=lab.settings.vol,Game=lab.game.constructor
    async function run(volume){
      lab.settings.vol=volume
      const g=new Game({...structuredClone(lab.game.data),free:true,chapter:0,levels:{},seeds:{0:234890}})
      try{
        g.mode='play';g.friends=[];g.mobs=[];g.obstacles=[{x:0,z:-3,r:1}]
        const a=g.enemy('guarda',0,0,990);a.yaw=0;g.mobs=[a]
        await g.prepareMotion()
        Object.assign(g.p,{x:0,z:-6,cast:.2,swing:0,moving:0})
        g.ai(1/60)
        const heard=a.brain.read(g.time)
        Object.assign(g.p,{x:15,z:-20,cast:0,swing:0,moving:0})
        g.time+=.4;g.ai(1/60)
        const remembered=a.brain.read(g.time)
        g.effects.apply('damage',a,g.time,{amount:1},g.p)
        const impact=a.brain.snapshot(g.time).find(s=>s.kind==='damage')
        return {heard,remembered,impact:impact.position,hidden:{x:g.p.x,z:g.p.z},hp:a.hp,grants:g.npcScheduler.stats().granted}
      }finally{g.disposeMotion()}
    }
    try{return [await run(0),await run(1)]}finally{lab.settings.vol=saved}
  })
  assert.deepEqual(result[0],result[1],'sensory facts do not depend on audio volume')
  const r=result[0]
  assert.equal(r.heard.mode,'investigate')
  assert.equal(r.heard.stimulus.kind,'sound')
  assert.deepEqual(r.heard.point,{x:0,z:-6})
  assert.deepEqual(r.remembered.point,r.heard.point)
  assert.notDeepEqual(r.impact,r.hidden)
  assert.ok(r.hp<90&&r.grants>0)
  console.log('NPC browser: occluded sound, copied memory, hidden impact, mute parity',JSON.stringify(r))
}
