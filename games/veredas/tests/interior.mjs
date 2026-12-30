import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'

// The game advances at 60 Hz but caps each rendered frame to 150 ms of
// simulation. Bound the walk by the original 6.5 simulation seconds, not
// wall time on a slow software renderer. A stalled renderer has a separate
// wall safety deadline; neither deadline permits a second key press.
export async function walkObserved(page,key,axis,n,sign){
 const start=await page.evaluate(()=>{const {tick,player}=veredas.state();return {tick,player}})
 const maxTicks=390,wallTimeout=60000
 let receipt,handle
 await page.keyboard.down(key)
 try {
  handle=await page.waitForFunction(({axis,n,sign,start,maxTicks})=>{
   const {tick,player}=veredas.state(),ticks=tick-start.tick
   const progress=(player[axis]-start.player[axis])*sign
   const reached=(player[axis]-n)*sign>=0
   if(ticks>maxTicks)return {status:'tick-budget',tick,player,ticks,progress}
   if(reached)return {status:'reached',tick,player,ticks,progress}
   if(ticks===maxTicks)return {status:'tick-budget',tick,player,ticks,progress}
   // No net movement after two seconds of actual simulation is a blocked
   // route/input, not an excuse to wait longer on a real collision.
   if(ticks>=120&&progress<.01)return {status:'no-progress',tick,player,ticks,progress}
   return false
  },{axis,n,sign,start,maxTicks},{timeout:wallTimeout})
  receipt=await handle.jsonValue()
 }catch(error){
  const finish=await page.evaluate(()=>{const {tick,player}=veredas.state();return {tick,player}}).catch(()=>null)
  console.error('Interior walk failed without receipt',{key,axis,target:n,sign,start,finish,error:error.message})
  throw error
 }finally{
  try{await page.keyboard.up(key)}finally{if(handle)await handle.dispose()}
 }
 console.log('Interior walk receipt',JSON.stringify({key,axis,target:n,sign,start,...receipt}))
 assert.equal(receipt.status,'reached','Interior walk did not reach target within simulation budget')
 assert.ok((receipt.player[axis]-n)*sign>=0)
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
