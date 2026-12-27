import assert from 'node:assert/strict'
export async function checkSurvivorMemory(page){
 const result=await page.evaluate(()=>{
  const Voyage=lab.game.constructor
  const g=new Voyage(true),p=g.target
  Object.assign(g.boat,{x:p.x,z:p.z+30,speed:8})
  g.tick(1/60)
  const heard=p.brain.read(g.time)
  const remembered=heard.point
  Object.assign(g.boat,{x:p.x+50,z:p.z+50,speed:0})
  for(let i=0;i<30;i++)g.tick(1/60)
  const memory=p.brain.read(g.time)
  const copied=JSON.stringify(remembered)===JSON.stringify(memory.point)
  for(let i=0;i<100;i++)g.tick(1/60)
  const expired=p.brain.read(g.time)
  Object.assign(g.boat,{x:p.x,z:p.z+8,speed:0})
  for(let i=0;i<25;i++)g.tick(1/60)
  return {heard:heard.mode,kind:heard.stimulus?.kind,copied,expired:expired.mode,reacquired:p.brain.read(g.time).mode,people:g.people,grants:g.sensoryScheduler.stats().granted}
 })
 assert.deepEqual([result.heard,result.kind,result.copied,result.expired,result.reacquired,result.people],['investigate','sound',true,'idle','track',0])
 assert.ok(result.grants>0)
 console.log('Titanic browser: boat noise, memory expiration and reacquisition',JSON.stringify(result))
}
