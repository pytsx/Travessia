import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'

// A waypoint is accepted only after a trusted press has ended and the
// capsule is grounded and stationary. On slow renderers a continuous
// key held until a host poll can overshoot the cliff by several frames.
// A single frame advances at most 9 ticks × 3.3/60 m = .495 m.
export async function walkObserved(page,key,axis,n,sign){
 const wallEnd=performance.now()+120000, maxTicks=390,maxPulses=40
 // The entry door is centred at x=-.75: its 1.50m gap less .105m
 // jambs, .27m capsule radius and .015m skin gives a safe left edge
 // around -1.11m. Other waypoints keep the original target and one
 // capped-frame overshoot allowance (+.055m for ordinary step drift).
 const band=axis==='x'&&n===-.63?.46:.55
 const reverse={w:'s',s:'w',a:'d',d:'a'}
 const read=()=>page.evaluate(()=>{const {tick,player}=veredas.state();return {tick,player}})
 const deadline=()=>{const ms=Math.ceil(wallEnd-performance.now());assert.ok(ms>0,'Interior waypoint wall budget');return ms}
 async function afterTick(tick){
  const handle=await page.waitForFunction(t=>veredas.state().tick>=t,tick,{timeout:deadline()})
  await handle.dispose()
  return read()
 }
 async function settle(){
  let a=await read()
  const started=a.tick
  for(let i=0;i<5;i++){
   const b=await afterTick(a.tick+18)
   if(a.player.grounded&&b.player.grounded&&Math.abs(b.player.vy)<.05&&
      Math.hypot(b.player.x-a.player.x,b.player.z-a.player.z)<.02&&
      Math.abs(b.player.y-a.player.y)<.03)return b
   a=b
   if(a.tick-started>=90)break
  }
  throw Error('Interior waypoint not stably grounded '+JSON.stringify({key,axis,n,sign,startTick:started,last:a}))
 }
 let at=await settle(),initial=at,steps=0,walkTicks=0,still=0,delay=80,lastDirection=0
 const pulses=[]
 const signed=q=>(q.player[axis]-n)*sign
 while(!(signed(at)>=0&&signed(at)<=band)){
  deadline()
  assert.ok(steps<maxPulses&&walkTicks<maxTicks,'Interior waypoint locomotion budget '+JSON.stringify({key,n,initial,at,pulses}))
  const direction=signed(at)<0?1:-1
  if(direction!==lastDirection){delay=80;still=0}
  lastDirection=direction
  const move=direction===1?key:reverse[key]
  const before=at
  // press() serializes trusted down/up; even on rejection explicitly
  // release the key. Never send a second pulse while a prior one runs.
  try{await page.keyboard.press(move,{delay})}
  catch(error){await page.keyboard.up(move);throw error}
  const release=await read()
  walkTicks+=Math.max(0,release.tick-before.tick)
  at=await settle()
  steps++
  const moved=(at.player[axis]-before.player[axis])*sign*direction
  pulses.push({move,delay,before:before.tick,release:release.tick,settled:at.tick,
    player:at.player,moved})
  if(moved<.01){still++;delay=Math.min(320,delay+80)}
  else{still=0;delay=80}
  assert.ok(still<4,'Interior waypoint no progress '+JSON.stringify({key,n,initial,at,pulses}))
 }
 assert.ok(walkTicks<=maxTicks,'Interior waypoint active simulation budget exceeded')
 assert.ok(at.player.grounded&&signed(at)>=0&&signed(at)<=band)
 console.log('Interior waypoint receipt',JSON.stringify({key,axis,target:n,sign,band,initial,at,walkTicks,pulses}))
}

// Continue the offline journey with the stock camera and movement inputs.
export async function interior(page,out){
 const shots=[]
 const walk=(key,axis,n,sign)=>walkObserved(page,key,axis,n,sign)
 async function shot(name){
  await page.waitForTimeout(330)
  const r=await page.evaluate(()=>({player:veredas.state().player,...veredas.visibility()}))
  const [x,y,z]=r.position,p=r.player
  const distance=Math.hypot(x-p.x,y-p.y-1.56,z-p.z)
  const masked=r.parts.filter(t=>!t.visible)
  console.log(name,p.x,p.y,p.z,distance,masked.length)
  if(out)await page.screenshot({path:out+'/'+name+'.jpg',quality:91})
  shots.push({name,...r,distance})
  assert.ok(r.trees && y>=p.y+1.56-.001 && distance>=1.649)
  assert.equal(r.parts.length,16)
  assert.equal(r.parts.filter(t=>t.kind==='floor'&&t.visible).length,4,'ground footprint stays visible')
  return masked
 }
 await walk('s','z',4.02,1)
 await walk('a','x',-.63,-1)
 assert.equal((await shot('fachada')).length,0)
 await walk('w','z',1.92,-1)
 const hidden=await shot('dentro')
 assert.equal(hidden.filter(q=>q.kind==='roof').length,4)
 assert.equal(hidden.filter(q=>q.kind!=='roof'&&q.z===3).length,2)
 assert.equal(hidden.length,6)
 await page.keyboard.press('b')
 await page.waitForFunction(()=>document.body.classList.contains('design'))
 await page.waitForTimeout(200)
 assert.ok((await page.evaluate(()=>veredas.visibility().parts)).every(p=>p.visible))
 await page.keyboard.press('b')
 assert.equal((await shot('retomar')).length,6)
 await walk('s','z',4.05,1)
 await walk('d','x',2.19,1)
 await walk('w','z',-.9,-1)
 assert.equal((await shot('lado')).length,0)
 await walk('a','x',-.58,-1)
 const behind=await shot('atras')
 assert.equal(behind.length,12)
 assert.ok(behind.every(p=>p.kind!=='floor'),'only the floor footprint remains outside')
 await walk('d','x',2.13,1)
 assert.equal((await shot('desobstruida')).length,0)
 if(out)writeFileSync(out+'/interior.json',JSON.stringify(shots,null,2)+'\n')
}
