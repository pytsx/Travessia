import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
import {gameSpec} from '../game.js'

const windowMs=250
// The physical input producer is this test process. Timestamp each native
// CDP key at the measured monotonic instant of issuance, never at the planned
// deadline or the later renderer handler. This is CDP's documented epoch
// time of event occurrence, so a stalled browser does not invent a different
// physical gesture. Host and DOM clocks are both verified below; a missed
// delivery or host deadline remains a failing test, not a retry/pass.
async function nativePair(client,letter,{late=false,heldRepeat=false}={}){
  const base={code:'Key'+letter,key:letter.toLowerCase(),windowsVirtualKeyCode:letter.charCodeAt(0)}
  const second=late?350:110
  const sequence=[{type:'rawKeyDown',at:0},...(heldRepeat?[{type:'rawKeyDown',autoRepeat:true,at:15}]:[]),
    {type:'keyUp',at:30},{type:'rawKeyDown',at:second},{type:'keyUp',at:second+30}]
  const start=performance.now(),sent=[],pending=[]
  for(const {at,...event} of sequence){
    const remaining=start+at-performance.now()
    if(remaining>0)await sleep(remaining)
    // Measure AFTER the scheduler wakes; do not backdate a late host event.
    const issued=performance.now()
    const timestamp=(performance.timeOrigin+issued)/1000
    const row={type:event.type,repeat:!!event.autoRepeat,issued:issued-start,timestamp}
    sent.push(row)
    pending.push(client.send('Input.dispatchKeyEvent',{...base,...event,timestamp}).then(()=>{
      row.ack=performance.now()-start
    }))
  }
  await Promise.all(pending)
  return sent
}

function assertNativeTiming(letter,events,sent,late){
  const downs=events.filter(e=>e.type==='keydown'&&!e.repeat)
  const issued=sent.filter(e=>e.type==='rawKeyDown'&&!e.repeat)
  const hostElapsed=issued[1].issued-issued[0].issued,domElapsed=downs[1].time-downs[0].time
  const handlerElapsed=downs[1].handler-downs[0].handler
  const receipt={letter,late,hostElapsed,domElapsed,handlerElapsed,sent,events}
  const matches=ms=>Number.isFinite(ms)&&ms>=0&&(late?ms>windowMs:ms<=windowMs)
  assert.ok(matches(hostElapsed),'INFRA_INPUT_TIMING_HOST '+JSON.stringify(receipt))
  assert.ok(matches(domElapsed),'INFRA_INPUT_TIMING_DOM '+JSON.stringify(receipt))
  // Precision allowance for cross-clock sampling only, NOT for the exact
  // gameplay window above. Each actual native key must retain issuance order.
  assert.ok(events.every((e,i)=>i===0||e.time>=events[i-1].time),'INFRA_INPUT_TIMING_ORDER '+JSON.stringify(receipt))
  const maxClockError=Math.max(...events.map((e,i)=>Math.abs((e.time-events[0].time)-(sent[i].issued-sent[0].issued))))
  assert.ok(maxClockError<=20,'INFRA_INPUT_TIMING_CLOCK '+JSON.stringify({...receipt,maxClockError}))
  return {hostElapsed,domElapsed,handlerElapsed,maxClockError}
}

// Native CDP events stay trusted and exercise the real game listener. The
// deliberately late physical pair proves the production rejection boundary;
// the four accepted pairs keep the original direction, repeat and cost gates.
export async function checkDoubleTapDash(page) {
  assert.equal(gameSpec.input.doubleTap.windowMs,windowMs)
  await page.waitForFunction(()=>lab.game.data.free&&lab.game.mode==='play'&&lab.game.entered>.45&&!lab.film)
  const initial=await page.evaluate(()=>{
    const p=lab.game.p
    const fields=['x','z','y','vx','vz','vy','yaw','pitch','support','grounded','energy','dash','dashCD','dx','dz']
    return Object.fromEntries(fields.map(k=>[k,p[k]]))
  })
  const client=await page.context().newCDPSession(page)
  try{
    const reserved=await page.evaluate(()=>{
      const p=lab.game.p,before=[p.energy,p.dashCD]
      // Never send real Ctrl+W: Chrome owns the shortcut and closes the tab.
      // Test the real app listener with a cancelable synthetic event instead.
      const combinations=[
        {code:'ControlLeft',key:'Control',ctrlKey:true},
        {code:'ControlRight',key:'Control',ctrlKey:true},
        {code:'KeyW',key:'w',ctrlKey:true},
        {code:'KeyC',key:'c',ctrlKey:true},
        {code:'KeyW',key:'w',metaKey:true},
        {code:'ArrowLeft',key:'ArrowLeft',altKey:true},
        {code:'KeyC',key:'c'},
      ]
      const prevented=[]
      for(const detail of combinations){
        const e=new KeyboardEvent('keydown',{...detail,bubbles:true,cancelable:true})
        window.dispatchEvent(e);prevented.push(e.defaultPrevented)
        window.dispatchEvent(new KeyboardEvent('keyup',{...detail,bubbles:true,cancelable:true}))
      }
      return {before,after:[p.energy,p.dashCD],prevented}
    })
    assert.deepEqual(reserved.after,reserved.before)
    assert.ok(reserved.prevented.every(v=>!v),'browser-owned chords and old C must not be intercepted')
    // Late A first; subsequent W replaces the late pending direction. All
    // accepted pairs consume their pending gesture before returning to play.
    const cases=[['A',[-1,0],true],['W',[0,-1]],['A',[-1,0]],['S',[0,1]],['D',[1,0]]]
    for(const [letter,direction,late=false] of cases){
      await page.evaluate(({initial,letter})=>{
        const p=lab.game.p
        Object.assign(p,initial,{yaw:0,vx:0,vz:0,energy:100,dash:0,dashCD:0,dx:0,dz:0})
        const probe={events:[]}
        const capture=e=>{
          if(e.code!=='Key'+letter)return
          probe.events.push({type:e.type,repeat:e.repeat,trusted:e.isTrusted,time:e.timeStamp,
            handler:performance.now(),energy:p.energy,cd:p.dashCD,dash:p.dash,dx:p.dx,dz:p.dz})
        }
        window.addEventListener('keydown',capture)
        window.addEventListener('keyup',capture)
        probe.cleanup=()=>{
          window.removeEventListener('keydown',capture)
          window.removeEventListener('keyup',capture)
        }
        window.__doubleTapProbe=probe
      },{initial,letter})
      let events,sent
      try{
        sent=await nativePair(client,letter,{late,heldRepeat:letter==='W'})
        events=await page.evaluate(()=>window.__doubleTapProbe.events)
      }finally{
        await page.evaluate(()=>{window.__doubleTapProbe?.cleanup();delete window.__doubleTapProbe})
      }
      const downs=events.filter(e=>e.type==='keydown'&&!e.repeat)
      const repeats=events.filter(e=>e.repeat)
      assert.equal(downs.length,2,JSON.stringify({letter,events}))
      const ups=events.filter(e=>e.type==='keyup')
      assert.equal(ups.length,2)
      assert.ok(events.indexOf(downs[0])<events.indexOf(ups[0])&&events.indexOf(ups[0])<events.indexOf(downs[1])&&events.indexOf(downs[1])<events.indexOf(ups[1]))
      assert.ok(events.every(e=>e.trusted))
      assert.deepEqual(events.map(e=>[e.type,e.repeat]),sent.map(e=>[e.type==='keyUp'?'keyup':'keydown',e.repeat]))
      const timing=assertNativeTiming(letter,events,sent,late)
      assert.equal(downs[0].energy,100,'first press must not dash')
      assert.ok(repeats.every(e=>e.energy===100),'held repeat must not dash')
      if(letter==='W')assert.equal(repeats.length,1)
      const hit=downs[1]
      if(late){
        assert.equal(hit.energy,100,JSON.stringify({letter,events}))
        assert.ok(hit.cd<=0&&hit.dash<=0&&hit.dx===0&&hit.dz===0,'Late physical pair must not dash '+JSON.stringify({letter,events}))
        console.log('Native late pair denied:',{letter,...timing,energy:hit.energy})
      }else{
        assert.equal(hit.energy,78,JSON.stringify({letter,events}))
        assert.ok(hit.cd>0)
        assert.ok(Math.abs(hit.dx-direction[0])<1e-9&&Math.abs(hit.dz-direction[1])<1e-9)
        console.log('Native double-tap dash:',{letter,...timing,direction,energy:hit.energy})
      }
    }
  }finally{
    await client.detach()
    await page.evaluate(initial=>Object.assign(lab.game.p,initial),initial)
  }
}
