// Bounded native navigation for a test fixture, not a movement controller.
// CDP sends normal trusted keyboard input; browser observation is read-only.
// Every correction uses the actual settled capsule coordinates, so a delayed
// poll or key release cannot turn an overshoot into a false arrival.
import assert from 'node:assert/strict'
const id='travessia:objective-position-proof'
const pulseMin=45,pulseMax=180,walkSpeed=4.75,settleTolerance=.25
export const pulseDurationMs=distance=>{
  if(!Number.isFinite(distance)||distance<0)throw TypeError('Invalid distance')
  return Math.max(pulseMin,Math.min(pulseMax,Math.ceil(distance/walkSpeed*1000)))
}
export function assertPulseReceipt(receipt,{key,dashCount}){
  const {down,up,settled}=receipt
  assert.ok(down&&up&&settled,'actual native key and settled body receipts')
  for(const event of [down,up]){
    assert.equal(event.trusted,true,'movement must use trusted native browser input')
    assert.equal(event.code,key)
    assert.equal(event.repeat,false)
    for(const name of ['at','eventTime','tick','x','z'])assert.ok(Number.isFinite(event[name]),'finite actual '+name)
  }
  assert.ok(up.at>=down.at&&up.eventTime>=down.eventTime&&up.tick>=down.tick,'ordered native key timestamps/ticks')
  assert.ok(Number.isFinite(settled.x)&&Number.isFinite(settled.z)&&Number.isFinite(settled.speed))
  assert.ok(settled.tick>up.tick,'settled observation must be after actual release tick')
  assert.equal(settled.mode,'idle')
  assert.equal(settled.grounded,true)
  assert.ok(settled.speed<=.05,'actual native speed must be idle')
  assert.equal(down.dashCount,dashCount,'no dash before pulse')
  assert.equal(up.dashCount,dashCount,'no dash during pulse')
  assert.equal(settled.dashCount,dashCount,'no dash after pulse')
  return settled
}
const motion=p=>p.locator('#lab-player-motion').evaluate(n=>({x:Number(n.dataset.x),z:Number(n.dataset.z),
  speed:Number(n.dataset.speed),tick:Number(n.dataset.tick),mode:n.dataset.mode,
  grounded:n.dataset.grounded==='true',dashCount:Number(n.dataset.dashCount)}))
export async function walkActualX(page,target,{tolerance=settleTolerance,maxAttempts=12,maxWallMs=12000}={}){
  if(!Number.isFinite(target)||!Number.isFinite(tolerance)||tolerance<=0||tolerance>settleTolerance||
    !Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>12||!Number.isFinite(maxWallMs)||maxWallMs<=0||maxWallMs>12000)
    throw TypeError('Invalid bounded native positioning request')
  const began=Date.now(),remaining=()=>Math.max(1,maxWallMs-(Date.now()-began))
  const expired=()=>Date.now()-began>=maxWallMs
  await page.bringToFront();await page.focus('#lab-canvas')
  await page.waitForFunction(()=>document.hasFocus()&&document.activeElement===document.querySelector('#lab-canvas'),null,{timeout:remaining()})
  await page.waitForFunction(()=>{const n=document.querySelector('#lab-player-motion');return n.dataset.mode==='idle'&&n.dataset.grounded==='true'},null,{timeout:remaining(),polling:25})
  const initial=await motion(page),dashCount=initial.dashCount,pulses=[]
  assert.ok(initial.grounded&&initial.mode==='idle'&&Number.isSafeInteger(dashCount))
  await page.evaluate(key=>{
    const symbol=Symbol.for(key);if(window[symbol])throw Error('Movement observation already active')
    const n=document.querySelector('#lab-player-motion'),events=[]
    const capture=e=>{
      if(!['KeyA','KeyD'].includes(e.code))return
      events.push({type:e.type,code:e.code,trusted:e.isTrusted,repeat:e.repeat,at:performance.now(),eventTime:e.timeStamp,
        tick:Number(n.dataset.tick),x:Number(n.dataset.x),z:Number(n.dataset.z),dashCount:Number(n.dataset.dashCount)})
    }
    document.addEventListener('keydown',capture,true);document.addEventListener('keyup',capture,true)
    window[symbol]={events,dispose(){document.removeEventListener('keydown',capture,true);document.removeEventListener('keyup',capture,true);delete window[symbol]}}
  },id)
  let settled=initial
  try{
    for(let attempt=0;attempt<maxAttempts&&!expired();attempt++){
      if(Math.abs(settled.x-target)<=tolerance)return {initial,settled,pulses,target,tolerance}
      const key=settled.x>target?'KeyA':'KeyD',delay=pulseDurationMs(Math.abs(settled.x-target))
      const previous=pulses.at(-1)?.down.at
      // Existing double-tap dash uses 250 ms. Space actual native presses
      // by >=300 ms without changing any input clock or control state.
      if(previous!==undefined)await page.waitForFunction(at=>performance.now()-at>=300,previous,{timeout:remaining(),polling:25})
      if(expired())break
      const before=await motion(page)
      await page.keyboard.press(key,{delay})
      const events=await page.evaluate(key=>window[Symbol.for(key)].events.splice(0),id)
      assert.equal(events.length,2,'exactly one real down/up edge per pulse')
      const [down,up]=events
      assert.equal(down.type,'keydown');assert.equal(up.type,'keyup')
      if(previous!==undefined)assert.ok(down.at-previous>=300,'no double-tap pulse')
      await page.waitForFunction(tick=>{
        const n=document.querySelector('#lab-player-motion')
        return Number(n.dataset.tick)>tick&&n.dataset.mode==='idle'&&n.dataset.grounded==='true'
      },up.tick,{timeout:remaining(),polling:25})
      const receipt={before,down,up,settled:await motion(page),requestedDelay:delay}
      settled=assertPulseReceipt(receipt,{key,dashCount})
      pulses.push(receipt)
      console.log('Native positioning pulse',JSON.stringify({target,attempt:attempt+1,...receipt}))
    }
    if(Math.abs(settled.x-target)<=tolerance&&!expired())return {initial,settled,pulses,target,tolerance}
    throw Error('Native positioning did not settle inside the bounded target: '+JSON.stringify({target,tolerance,initial,settled,attempts:pulses.length,elapsedMs:Date.now()-began}))
  }catch(error){
    console.error('Native positioning receipts',JSON.stringify({target,initial,settled,pulses}))
    throw error
  }finally{
    await page.evaluate(key=>window[Symbol.for(key)]?.dispose(),id).catch(()=>{})
  }
}
