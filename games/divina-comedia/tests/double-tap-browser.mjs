import assert from 'node:assert/strict'

// Native CDP key events are trusted browser input. Queue the entire pair in
// order before awaiting responses so a slow SwiftShader frame does not turn
// a human-speed gesture into unrelated round-trip latency. Verify actual
// browser timestamps and all individual down/up events, not fabricated times.
export async function checkDoubleTapDash(page) {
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
    const cases=[['W',[0,-1]],['A',[-1,0]],['S',[0,1]],['D',[1,0]]]
    for(const [letter,direction] of cases){
      await page.evaluate(({initial,letter})=>{
        const p=lab.game.p
        Object.assign(p,initial,{yaw:0,vx:0,vz:0,energy:100,dash:0,dashCD:0,dx:0,dz:0})
        const probe={events:[]}
        const capture=e=>{
          if(e.code!=='Key'+letter)return
          probe.events.push({type:e.type,repeat:e.repeat,trusted:e.isTrusted,time:e.timeStamp,
            energy:p.energy,cd:p.dashCD,dx:p.dx,dz:p.dz})
        }
        window.addEventListener('keydown',capture)
        window.addEventListener('keyup',capture)
        probe.cleanup=()=>{
          window.removeEventListener('keydown',capture)
          window.removeEventListener('keyup',capture)
        }
        window.__doubleTapProbe=probe
      },{initial,letter})
      let events
      try{
        const base={code:'Key'+letter,key:letter.toLowerCase(),windowsVirtualKeyCode:letter.charCodeAt(0)}
        const sequence=[{type:'rawKeyDown'},...(letter==='W'?[{type:'rawKeyDown',autoRepeat:true}]:[]),
          {type:'keyUp'},{type:'rawKeyDown'},{type:'keyUp'}]
        await Promise.all(sequence.map(s=>client.send('Input.dispatchKeyEvent',{...base,...s})))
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
      assert.ok(downs[1].time>=downs[0].time&&downs[1].time-downs[0].time<=250,JSON.stringify({letter,elapsedMs:downs[1].time-downs[0].time,events}))
      assert.equal(downs[0].energy,100,'first press must not dash')
      assert.ok(repeats.every(e=>e.energy===100),'held repeat must not dash')
      if(letter==='W')assert.equal(repeats.length,1)
      const hit=downs[1]
      assert.equal(hit.energy,78,JSON.stringify({letter,events}))
      assert.ok(hit.cd>0)
      assert.ok(Math.abs(hit.dx-direction[0])<1e-9&&Math.abs(hit.dz-direction[1])<1e-9)
      console.log('Native double-tap dash:',{letter,elapsedMs:Math.round(hit.time-downs[0].time),direction,energy:hit.energy})
    }
  }finally{
    await client.detach()
    await page.evaluate(initial=>Object.assign(lab.game.p,initial),initial)
  }
}
