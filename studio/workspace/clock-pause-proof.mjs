import assert from 'node:assert/strict'

const requiredPose=['x','z','feetHeight']
function validMotion(row,label){
  assert.ok(row&&Number.isSafeInteger(row.tick)&&row.tick>=0&&requiredPose.every(key=>Number.isFinite(row[key])))
  assert.equal(typeof row.grounded,'boolean')
  assert.equal(row.label,label)
}
export function assertStudioPauseSamples(samples){
  assert.equal(samples.length,3)
  for(const row of samples){validMotion(row,'Executar');assert.deepEqual(row,samples[0],'clock or native pose advanced during pause')}
  return samples[0]
}
export function assertStudioResumeSample(paused,first,later){
  validMotion(paused,'Executar');validMotion(first,'Pausar');validMotion(later,'Pausar')
  const delta=first.tick-paused.tick
  assert.ok(delta>=1&&delta<=6,'first resumed render must consume 1..6 ticks, not paused wall time')
  assert.ok(later.tick>first.tick,'native simulation must continue after resume')
  return delta
}

// Read only existing production HUD diagnostics; no clock, pose, input,
// renderer or session replacement. The observation is installed before
// resume so a slow runner cannot hide the first changed tick.
export async function observeStudioPauseClock(page){
  const timeout=15000
  await page.evaluate(()=>{
    if(window.__studioPauseClockProof)throw Error('Pause clock observer already installed')
    const motion=()=>document.querySelector('#lab-player-motion')
    const read=()=>{
      const e=motion(),label=document.querySelector('#lab-run')?.textContent.trim()
      if(!e||e.hidden||!e.dataset.tick)return null
      return {tick:Number(e.dataset.tick),x:Number(e.dataset.x),z:Number(e.dataset.z),
        feetHeight:Number(e.dataset.feetHeight),grounded:e.dataset.grounded==='true',label}
    }
    const nextFrame=()=>new Promise((resolve,reject)=>{
      const watchdog=setTimeout(()=>{cancelAnimationFrame(id);reject(Error('No actual Studio render during pause'))},12000)
      const id=requestAnimationFrame(()=>{clearTimeout(watchdog);resolve()})
    })
    let observer
    const probe={read,first:null,async samplePaused(){
      const samples=[]
      for(let n=0;n<3;n++){await nextFrame();samples.push(read())}
      observer=new MutationObserver(()=>{
        const row=read()
        if(row&&row.tick!==samples[0]?.tick){probe.first=row;observer.disconnect()}
      })
      observer.observe(motion(),{attributes:true,attributeFilter:['data-tick']})
      return samples
    },dispose(){observer?.disconnect();delete window.__studioPauseClockProof}}
    window.__studioPauseClockProof=probe
  })
  const dispose=async()=>page.evaluate(()=>window.__studioPauseClockProof?.dispose())
  try{
    await page.waitForFunction(()=>window.__studioPauseClockProof.read()?.label==='Pausar',null,{timeout})
    const initial=await page.evaluate(()=>window.__studioPauseClockProof.read())
    validMotion(initial,'Pausar')
    await page.waitForFunction(tick=>window.__studioPauseClockProof.read()?.tick>tick,initial.tick,{timeout})
  }catch(error){await dispose().catch(()=>{});throw error}
  let paused
  return {
    async paused(){
      paused=assertStudioPauseSamples(await page.evaluate(()=>window.__studioPauseClockProof.samplePaused()))
      return paused
    },
    async resumed(){
      assert.ok(paused,'pause must be measured before resume')
      await page.waitForFunction(()=>window.__studioPauseClockProof.first!==null,null,{timeout})
      const first=await page.evaluate(()=>window.__studioPauseClockProof.first)
      // Fail immediately on excessive catch-up, before waiting for another tick.
      validMotion(first,'Pausar')
      assert.ok(first.tick>paused.tick&&first.tick-paused.tick<=6,'first resumed render must consume 1..6 ticks, not paused wall time')
      await page.waitForFunction(tick=>window.__studioPauseClockProof.read()?.tick>tick,first.tick,{timeout})
      const later=await page.evaluate(()=>window.__studioPauseClockProof.read())
      const delta=assertStudioResumeSample(paused,first,later)
      return {paused,first,later,delta,pausedRenders:3}
    },dispose
  }
}

// Install before the trusted replay click. The host reveals the diagnostic
// element before the next native frame; its old death pose remains in DOM
// attributes until that frame. Visibility/health alone is not a frame receipt.
export function installStudioReplayClock(priorTick){
  if(window.__studioReplayClockProof)throw Error('Replay clock observer already installed')
  const e=document.querySelector('#lab-player-motion')
  if(!e||!Number.isSafeInteger(priorTick)||priorTick<0)throw Error('Invalid replay clock observation')
  const read=()=>{
    const h=document.querySelector('#journey-hud')
    return {tick:Number(e.dataset.tick),x:Number(e.dataset.x),z:Number(e.dataset.z),
      grounded:e.dataset.grounded==='true',visible:!e.hidden&&!!h&&!h.hidden,hud:h?.textContent??'',
      phase:document.querySelector('#lab-panel')?.dataset.session}
  }
  const probe={stale:read(),first:null,later:null,dispose(){observer.disconnect();delete window.__studioReplayClockProof}}
  const observer=new MutationObserver(records=>{
    if(!records.some(record=>record.target===e&&record.attributeName==='data-tick'))return
    const row=read()
    if(!row.visible||row.phase!=='playing')return
    if(probe.first===null){probe.first=row;return}
    if(row.tick>priorTick&&row.tick>probe.first.tick){probe.later=row;observer.disconnect()}
  })
  observer.observe(e,{attributes:true,attributeFilter:['data-tick']})
  window.__studioReplayClockProof=probe
}
export async function observeStudioReplayClock(page,priorTick){
  await page.evaluate(installStudioReplayClock,priorTick)
  return {
    async resumed(){
      await page.waitForFunction(()=>window.__studioReplayClockProof.later!==null)
      return page.evaluate(()=>{const {stale,first,later}=window.__studioReplayClockProof;return {stale,first,later}})
    },
    async dispose(){await page.evaluate(()=>window.__studioReplayClockProof?.dispose())}
  }
}
