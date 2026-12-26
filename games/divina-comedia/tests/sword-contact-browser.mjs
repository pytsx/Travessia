import assert from 'node:assert/strict'

// The fixture uses real canvas input and the production frame loop. It is
// invoked only in the disposable, already-open free-mode browser test, after
// all prior campaign/story/renderer proofs. Synthetic arena setup does not
// invoke attacks, damage, tick, or manipulate the strike clock.
export async function checkSwordContact(page) {
  const canvas=page.locator('#world')
  const box=await canvas.boundingBox()
  assert.ok(box&&box.width>0&&box.height>0)
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.keyboard.press('1')
  await page.waitForFunction(()=>lab.game.p.equipped==='sword'&&!lab.film)
  const traces=[]
  for(const [serial,third,walled] of [[0,false,false],[1,true,false],[2,true,true]]){
    if(await page.evaluate(()=>lab.settings.third)!==third)await page.keyboard.press('v')
    await page.waitForFunction(wanted=>lab.view.outside===wanted&&!lab.film,third)
    const before=await page.evaluate(({serial,walled})=>{
      const g=lab.game
      if(!g.data.free||g.mode!=='play')throw Error('Sword proof requires disposable free mode')
      const p=g.p
      g.cancelStrike()
      Object.assign(p,{x:0,z:43,y:0,vy:0,vx:0,vz:0,support:0,yaw:0,pitch:0,
        swing:0,wait:0,cast:0,charge:0,shield:false,guard:0,hurt:0,hp:p.max,combo:0})
      g.shots=[];g.warnings=[];g.friends=[]
      g.obstacles=walled?[{x:0,z:42,r:.35,h:2,kind:'rock'}]:[]
      const target=g.enemy('guarda',0,41,9000+serial)
      target.hp=target.max=500;target.stun=10
      g.mobs=[target]
      const prior=g.onCombatEffect
      const probe={target,prior,start:null,immediate:null,events:[],blades:g.data.blades,clicks:0}
      const el=document.querySelector('#world')
      const record=e=>{
        if(e.button!==0||!e.isTrusted)return
        probe.clicks++
        probe.start=g.time
        probe.before=target.hp
      }
      const immediate=e=>{
        if(e.button!==0||!e.isTrusted)return
        probe.immediate=target.hp
        probe.actionStarted=!!g.pendingStrike
      }
      el.addEventListener('mousedown',record,true)
      el.addEventListener('mousedown',immediate)
      probe.cleanup=()=>{
        el.removeEventListener('mousedown',record,true)
        el.removeEventListener('mousedown',immediate)
        g.onCombatEffect=prior
      }
      g.onCombatEffect=e=>{
        prior?.(e)
        if(e.type==='effect'&&e.action==='sword'&&e.command==='damage'&&e.target===target){
          probe.events.push({elapsed:e.time-probe.start,actionId:e.actionId,hp:target.hp})
        }
      }
      window.__swordContactProof=probe
      return probe.blades
    },{serial,walled})
    let result
    try{
      await page.mouse.click(x,y)
      await page.waitForFunction(b=>{
        const g=lab.game
        return g.data.blades===b+1&&!g.pendingStrike&&g.p.swing<=0
      },before)
      result=await page.evaluate(()=>{
        const probe=window.__swordContactProof
        return {clicks:probe.clicks,before:probe.before,immediate:probe.immediate,
          started:probe.actionStarted,hp:probe.target.hp,events:probe.events}
      })
    }finally{
      await page.evaluate(()=>{
        window.__swordContactProof?.cleanup()
        delete window.__swordContactProof
      })
    }
    assert.equal(result.clicks,1,'trusted canvas click')
    assert.equal(result.before,500)
    assert.equal(result.immediate,500,'input begins windup, no immediate damage')
    assert.equal(result.started,true)
    assert.equal(result.hp,walled?500:466)
    assert.equal(result.events.length,walled?0:1)
    if(!walled){
      const [{elapsed,hp}]=result.events
      assert.equal(hp,466)
      assert.ok(elapsed>=.39*9/24-1e-8&&elapsed<=.39*15/24+1e-8,'damage inside measured cutting window')
      traces.push(elapsed)
    }
    console.log('Native sword contact:',{third,walled,damage:500-result.hp,events:result.events.length,
      impactMs:result.events.map(e=>Math.round(e.elapsed*1000))})
  }
  // Different displayed cameras must not change the contact result. Allow one
  // fixed tick for discrete sampling, not a wall-clock/render FPS comparison.
  assert.ok(Math.abs(traces[0]-traces[1])<=1/60+1e-8)
}
