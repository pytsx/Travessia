import assert from 'node:assert/strict'

// The fixture uses real canvas input and the production frame loop. It is
// invoked only in the disposable, already-open free-mode browser test, after
// all prior campaign/story/renderer proofs. Synthetic arena setup does not
// invoke attacks, damage, tick, or manipulate the strike clock.
// Free mode reserves the exact roster before rendering. Reuse an existing
// actor (and keep the friend slots) rather than inject an arbitrary kind:
// chapter 6 has Eco + arautos, no reserved guarda.
export function prepareContactArena({walled,lowCover=false}) {
  const g=globalThis.lab.game
  if(!g.data.free||g.mode!=='play')throw Error('Sword proof requires disposable free mode')
  const target=g.mobs.find(m=>m.kind==='arauto'&&!m.boss)
  if(!target)throw Error('Sword proof requires a reserved arauto')
  if(globalThis.__rankResidentFixture?.game!==g){
    const neighbor=g.mobs.find(m=>m!==target&&!m.boss&&m.kind==='arauto')
    globalThis.__rankResidentFixture={game:g,neighbor}
  }
  g.cancelStrike()
  const p=g.p
  Object.assign(p,{x:0,z:43,y:0,vy:0,vx:0,vz:0,support:0,yaw:0,pitch:0,
    swing:0,wait:0,cast:0,charge:0,shield:false,guard:0,hurt:0,hp:p.max,combo:0})
  g.shots=[];g.warnings=[]
  for(const friend of g.friends)friend.stun=20
  g.obstacles=walled?[{x:0,z:42,r:.35,h:2,kind:'rock'}]:lowCover?[{x:0,z:41.5,r:.25,h:.2,kind:'rock'}]:[]
  Object.assign(target,{x:0,z:41,y:0,vx:0,vz:0,vy:0,support:0,hp:500,max:500,
    stun:10,wait:10,wind:0,swing:0,hurt:0,fall:0,special:false,firing:false,
    leap:0,pulling:0,push:null})
  g.mobs=[target]
  return target.id
}
export async function checkSwordContact(page) {
  const canvas=page.locator('#world')
  const box=await canvas.boundingBox()
  assert.ok(box&&box.width>0&&box.height>0)
  const x=box.x+box.width/2,y=box.y+box.height/2
  await page.mouse.move(x,y)
  await page.keyboard.press('1')
  await page.waitForFunction(()=>lab.game.p.equipped==='sword'&&!lab.film)
  const traces={diagonal:[],low:[]},coverTraces={diagonal:[],low:[]}
  for(const [serial,third,walled,lowCover=false] of [[0,false,false],[1,false,false],[2,true,false],[3,true,false],[4,true,true],[5,true,true],[6,false,false,true],[7,false,false,true],[8,true,false,true],[9,true,false,true]]){
    if(await page.evaluate(()=>lab.settings.third)!==third)await page.keyboard.press('v')
    await page.waitForFunction(wanted=>lab.view.outside===wanted&&!lab.film,third)
    const targetId=await page.evaluate(prepareContactArena,{walled,lowCover})
    const errors=[]
    const recordError=error=>errors.push(error.message)
    page.on('pageerror',recordError)
    const before=await page.evaluate(({targetId})=>{
      const g=lab.game,target=g.mobs.find(m=>m.id===targetId)
      if(!target||target.kind!=='arauto')throw Error('Sword proof lost reserved target')
      const prior=g.onCombatEffect
      const probe={target,prior,start:null,immediate:null,events:[],rendered:[],blades:g.data.blades,clicks:0}
      // Observe the actual particle adapter, never substitute it. The
      // semantic envelope must be the same instance supplied by authority.
      const magic=lab.view.magic,originalSparks=magic.sparks
      magic.sparks=function(field,data){
        if(data.contact?.target===target&&data.contact?.action==='sword')
          probe.rendered.push({contact:data.contact,at:data.at,n:data.n})
        return originalSparks.call(this,field,data)
      }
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
        probe.variant=g.p.swordAction?.variant
      }
      el.addEventListener('mousedown',record,true)
      el.addEventListener('mousedown',immediate)
      probe.cleanup=()=>{
        el.removeEventListener('mousedown',record,true)
        el.removeEventListener('mousedown',immediate)
        g.onCombatEffect=prior
        magic.sparks=originalSparks
      }
      g.onCombatEffect=e=>{
        prior?.(e)
        if(e.type==='effect'&&e.action==='sword'&&e.command==='damage'&&e.target===target){
          const presented=probe.rendered.filter(r=>r.contact===e.contact&&r.at===target&&r.n===10)
          probe.events.push({elapsed:e.time-probe.start,actionId:e.actionId,hp:target.hp,
            shared:presented.length===1&&Object.isFrozen(e.contact)&&e.contact.source===g.p})
        }
      }
      window.__swordContactProof=probe
      return probe.blades
    },{targetId})
    let result
    try{
      await page.mouse.click(x,y)
      const input=await page.evaluate(()=>{
        const p=window.__swordContactProof
        return {clicks:p.clicks,before:p.before,immediate:p.immediate,started:p.actionStarted,
          time:lab.game.time,blades:lab.game.data.blades}
      })
      console.log('Native sword input:',{serial,third,walled,...input})
      assert.equal(input.clicks,1,'trusted canvas click')
      assert.equal(input.before,500)
      assert.equal(input.immediate,500,'input begins windup, no immediate damage')
      assert.equal(input.started,true)
      assert.deepEqual(errors,[],'render loop must be alive before contact')
      await page.waitForFunction(b=>{
        const g=lab.game
        return g.data.blades===b+1&&!g.pendingStrike&&g.p.swing<=0
      },before)
      result=await page.evaluate(()=>{
        const probe=window.__swordContactProof
        return {clicks:probe.clicks,before:probe.before,immediate:probe.immediate,
          started:probe.actionStarted,variant:probe.variant,hp:probe.target.hp,events:probe.events,rendered:probe.rendered.length}
      })
      assert.deepEqual(errors,[],'render loop must remain alive through contact')
    }catch(error){
      const state=await page.evaluate(()=>{
        const g=lab.game,p=window.__swordContactProof
        return {mode:g.mode,time:g.time,start:p?.start,blades:g.data.blades,expected:p?.blades+1,
          pending:!!g.pendingStrike,wait:g.p.wait,swing:g.p.swing,weapon:g.p.equipped,
          clicks:p?.clicks,immediate:p?.immediate,hp:p?.target?.hp,events:p?.events,
          roster:g.mobs.map(m=>m.kind)}
      }).catch(()=>({unavailable:true}))
      console.error('Diagnóstico contato espada:',{serial,third,walled,state,errors:errors.slice(0,5)})
      throw error
    }finally{
      page.off('pageerror',recordError)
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
    assert.equal(result.rendered,walled?0:1,'one native rendered contact per accepted hit')
    if(!walled){
      const [{elapsed,hp,shared}]=result.events
      assert.equal(shared,true,'native particle adapter consumes the authority contact envelope')
      assert.equal(hp,466)
      assert.ok(elapsed>=.39*9/24-1e-8&&elapsed<=.39*15/24+1e-8,'damage inside measured cutting window')
      assert(['diagonal','low'].includes(result.variant));(lowCover?coverTraces:traces)[result.variant].push(elapsed)
    }
    console.log('Native sword contact:',{third,walled,lowCover,variant:result.variant,damage:500-result.hp,events:result.events.length,
      impactMs:result.events.map(e=>Math.round(e.elapsed*1000))})
  }
  // Different displayed cameras must not change the contact result. Allow one
  // fixed tick for discrete sampling, not a wall-clock/render FPS comparison.
  for(const variant of ['diagonal','low']){
    assert.equal(traces[variant].length,2);assert.equal(coverTraces[variant].length,2)
    assert.ok(Math.abs(traces[variant][0]-traces[variant][1])<=1/60+1e-8)
    assert.ok(Math.abs(coverTraces[variant][0]-coverTraces[variant][1])<=1/60+1e-8)
    for(const elapsed of coverTraces[variant])assert.ok(Math.abs(elapsed-traces[variant][0])<=1/60+1e-8)
  }
}
