import assert from 'node:assert/strict'
import {createNativeInputWorker} from './native-input-worker.mjs'
import {gameSpec} from '../game.js'

import {runNativeDashCase,nativeDashWindowMs as windowMs} from './double-tap-oracle.mjs'
import {setTimeout as sleep} from 'node:timers/promises'

// Native CDP events stay trusted and exercise the real game listener. The
// deliberately late physical pair proves the production rejection boundary;
// the four accepted pairs keep the original direction, repeat and cost gates.
export async function checkDoubleTapDash(page,inputOptions) {
  assert.equal(gameSpec.input.doubleTap.windowMs,windowMs)
  await page.waitForFunction(()=>lab.game.data.free&&lab.game.mode==='play'&&lab.game.entered>.45&&!lab.film)
  const initial=await page.evaluate(()=>{
    const p=lab.game.p
    const fields=['x','z','y','vx','vz','vy','yaw','pitch','support','grounded','energy','dash','dashCD','dx','dz']
    return Object.fromEntries(fields.map(k=>[k,p[k]]))
  })
  const input=await createNativeInputWorker(page,inputOptions)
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
    const reports=[]
    const cases=[['A',[-1,0],true],['W',[0,-1]],['A',[-1,0]],['S',[0,1]],['D',[1,0]]]
    for(const [letter,direction,late=false] of cases){
      reports.push(await runNativeDashCase({letter,direction,late,rearm:()=>sleep(300),report:r=>console.log(r.outcome==='accepted'?'Native double-tap dash:':r.outcome==='late-denied'?'Native late pair denied:':'Native late positive denied, reacquiring:',JSON.stringify(r)),pair:async()=>{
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
        sent=await input.pair(letter,{late,heldRepeat:letter==='W'})
        events=await page.evaluate(()=>window.__doubleTapProbe.events)
      }finally{
        await page.evaluate(()=>{window.__doubleTapProbe?.cleanup();delete window.__doubleTapProbe})
      }
        return {events,sent}
      }}))
    }
    return reports
  }finally{
    try{await input.close()}finally{await page.evaluate(initial=>Object.assign(lab.game.p,initial),initial)}
  }
}
