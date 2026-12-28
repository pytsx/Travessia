// Read-only observation of the actual DOM projected after each native render
// batch. Never drives the physics clock, input state, or objective runtime.
import assert from 'node:assert/strict'

export function assertJumpReceipt(receipt,{x,z,radius,max}){
  const {trusted,before,frames,overflow}=receipt
  const inside=p=>Math.hypot(p.x-x,p.z-z)<=radius
  assert.equal(trusted,true,'Space must be a real browser input')
  assert.equal(overflow,false,'bounded trace captured the full jump')
  assert.ok(before&&!before.hidden&&before.grounded&&before.mode!=='air'&&before.value>0&&before.value<max&&before.max===max&&inside(before),
    'actual positive hold on grounded marker before trusted jump')
  const air=frames.filter(f=>f.tick>before.tick&&(f.mode==='air'||!f.grounded))
  assert.ok(air.length,'real airborne frame after trusted jump')
  assert.ok(air.every(f=>f.mode==='air'&&!f.grounded&&!f.hidden&&f.max===max&&inside(f)&&f.value===0),
    'every observed airborne frame inside the marker must project zero')
  const resumed=frames.find(f=>f.tick>air.at(-1).tick&&f.grounded&&f.mode!=='air'&&!f.hidden&&inside(f)&&f.max===max&&f.value>=8)
  assert.ok(resumed,'grounded hold must actually begin accumulating again after reset')
  return {before,air:air[0],resumed,airFrames:air.length}
}

export async function armTrustedJumpReset(page,marker){
  const key='travessia:objective-jump-proof'
  await page.evaluate(key=>{
    const symbol=Symbol.for(key)
    if(window[symbol])throw Error('Jump observation already active')
    const motion=document.querySelector('#lab-player-motion'),bar=document.querySelector('#ops-hold-progress')
    if(!motion||!bar)throw Error('Native HUD unavailable')
    const sample=()=>({tick:Number(motion.dataset.tick),mode:motion.dataset.mode,
      grounded:motion.dataset.grounded==='true',x:Number(motion.dataset.x),z:Number(motion.dataset.z),
      value:bar.value,max:bar.max,hidden:bar.hidden})
    const receipt={trusted:false,before:null,frames:[],overflow:false,terminalBeforeInput:null}
    const keydown=e=>{
      if(e.code==='Space'&&e.isTrusted&&!e.repeat&&!receipt.trusted){
        receipt.trusted=true;receipt.before=sample()
      }
    }
    document.addEventListener('keydown',keydown,true)
    const observer=new MutationObserver(()=>{
      if(!receipt.trusted){
        const f=sample()
        if(f.hidden&&!receipt.terminalBeforeInput)receipt.terminalBeforeInput=f
        return
      }
      // Called after the synchronous render callback has updated both motion
      // diagnostics and hold HUD; no cross-RPC race between two readbacks.
      const f=sample(),last=receipt.frames.at(-1)
      if(last&&last.tick===f.tick&&last.mode===f.mode&&last.value===f.value&&last.grounded===f.grounded&&last.hidden===f.hidden)return
      if(receipt.frames.length>=512){receipt.overflow=true;return}
      receipt.frames.push(f)
    })
    observer.observe(motion,{attributes:true,attributeFilter:['data-tick','data-mode','data-grounded','data-x','data-z']})
    observer.observe(bar,{attributes:true,attributeFilter:['value','max','hidden']})
    window[symbol]={receipt,sample,dispose(){observer.disconnect();document.removeEventListener('keydown',keydown,true);delete window[symbol]}}
  },key)
  const read=()=>page.evaluate(key=>window[Symbol.for(key)]?.receipt,key)
  const dispose=()=>page.evaluate(key=>window[Symbol.for(key)]?.dispose(),key).catch(()=>{})
  let started=false
  return {dispose,async observe(){
    if(started)throw Error('Jump observation already consumed')
    started=true
    try{
      // Arm before the return route; preserve its original visibly-positive
      // >=8 hold gate. If native completion wins the scheduling race, fail
      // explicitly rather than waiting for an impossible second accumulation.
      await page.waitForFunction(key=>{
        const o=window[Symbol.for(key)],f=o?.sample()
        return !!o&&(!!o.receipt.terminalBeforeInput||f.hidden||f.value>=8)
      },key,{polling:25})
      const ready=await page.evaluate(key=>{const o=window[Symbol.for(key)];return {sample:o.sample(),terminal:o.receipt.terminalBeforeInput}},key)
      if(ready.terminal||ready.sample.hidden||ready.sample.value>=ready.sample.max)
        throw Error('Late native jump input: objective already terminal before Space: '+JSON.stringify(ready))
      await page.keyboard.press('Space')
      // The actual trusted keydown receipt, not the earlier host readiness
      // read, is authoritative; a late key fails even if readiness was valid.
      await page.waitForFunction(key=>{
        const r=window[Symbol.for(key)]?.receipt
        if(!r?.trusted||!r.before)return false
        if(r.terminalBeforeInput||r.before.hidden||r.before.value>=r.before.max)return true
        const airborne=r.frames.find(f=>f.tick>r.before.tick&&f.mode==='air'&&!f.grounded)
        return !!airborne&&r.frames.some(f=>f.tick>airborne.tick&&f.grounded&&f.mode!=='air'&&f.value>=8&&!f.hidden)
      },key,{polling:25})
      const receipt=await read()
      if(receipt.terminalBeforeInput||receipt.before.hidden||receipt.before.value>=receipt.before.max)
        throw Error('Late native jump input: objective already terminal at trusted Space: '+JSON.stringify({before:receipt.before,terminalBeforeInput:receipt.terminalBeforeInput}))
      const result=assertJumpReceipt(receipt,marker)
      console.log('Native jump reset',JSON.stringify(result))
      return result
    }catch(error){
      console.error('Native jump trace',await read().catch(()=>null))
      throw error
    }finally{await dispose()}
  }}
}
