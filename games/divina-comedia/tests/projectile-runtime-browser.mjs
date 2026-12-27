import assert from 'node:assert/strict'
import {prepareContactArena} from './sword-contact-browser.mjs'

// Reuse the existing actual chapter-6 free mode session. Geometry setup is
// disposable; canvas input, game clock, projectile path and renderer stay real.
export async function checkProjectileRuntime(p,{baseline=false}={}){
  const report={}
    const box=await p.locator('#world').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2
    // Place the actual mouse before setting world aim; the input handler
    // must not interpret the initial cursor relocation as a look gesture.
    await p.mouse.move(x,y)
    for(const mode of ['actor','wall','expired','reflection']){
      const targetId=await p.evaluate(prepareContactArena,{walled:mode==='wall'})
      await p.evaluate(({mode,targetId})=>{
        const g=lab.game,target=g.mobs.find(m=>m.id===targetId),p=g.p
        g.book.cooldowns.clear();p.mana=100;p.energy=100;p.wait=0;p.hurt=0;p.cast=0;p.pitch=-.10
        p.wardUntil=0;p.mirror=false;g.hitFocus.reset();g.playerImpacts.length=0
        if(mode!=='reflection'){target.z=41;g.equip('fire')}
        else {target.z=41.5;g.equip('sword')}
        const events=[],native=[]
        const old=g.onProjectileEvent,magic=lab.view.magic,oldSparks=magic.sparks
        const probe={target,events,native,shot:null,old,oldSparks,magic,parries:g.data.parries,spells:g.data.spells}
        g.onProjectileEvent=e=>{old?.(e);events.push(e)}
        magic.sparks=function(field,data){
          if(data.at===probe.shot)native.push({kind:data.kind,world:!!data.at.from,finite:Number.isFinite(data.at.y)})
          return oldSparks.call(this,field,data)
        }
        probe.cleanup=()=>{g.onProjectileEvent=old;magic.sparks=oldSparks}
        window.__projectileProof=probe
      },{mode,targetId})
      if(mode==='reflection'){
        // The pre-existing fixture injects one actual enemy shot. Tie it
        // to the FIRST fixed tick of a trusted right-button guard instead
        // of a second Playwright round trip after a generic shield wait:
        // a slow renderer may already be beyond the .33s parry window.
        // Neither guard state nor simulation clock is set by the fixture.
        await p.evaluate(()=>{
          const g=lab.game,q=window.__projectileProof,canvas=document.querySelector('#world')
          const tick=g.tick,hurt=g.hurt,cleanup=q.cleanup
          const pressed=e=>{if(e.isTrusted&&e.button===2)q.trustedGuard=true}
          canvas.addEventListener('mousedown',pressed,true)
          g.tick=function(dt,input={}){
            const wasGuarding=this.p.shield
            const result=tick.call(this,dt,input)
            if(!q.shot&&q.trustedGuard&&!wasGuarding&&input.secondary&&this.p.shield){
              q.guardLaunch={dt,guard:this.p.guard,time:this.time}
              this.shoot(q.target,this.p,'enemy',10)
              q.shot=this.shots.at(-1)
              q.launch={x:q.shot.x,y:q.shot.y,z:q.shot.z,vx:q.shot.vx,vy:q.shot.vy,vz:q.shot.vz}
            }
            return result
          }
          g.hurt=function(source,amount,area,...rest){
            if(q.shot&&source===q.target&&amount===10&&!area&&!q.guardContact)
              q.guardContact={guard:this.p.guard,shield:this.p.shield,time:this.time}
            return hurt.call(this,source,amount,area,...rest)
          }
          q.cleanup=()=>{g.tick=tick;g.hurt=hurt;canvas.removeEventListener('mousedown',pressed,true);cleanup()}
        })
        await p.mouse.move(x,y);await p.mouse.down({button:'right'})
        await p.waitForFunction(()=>!!window.__projectileProof.shot)
      }else{
        // Genuine canvas mouse action; capture the actual emitted object before
        // the next simulation step can consume it (even behind a wall).
        await p.evaluate(mode=>{
          const g=lab.game,q=window.__projectileProof,old=g.shoot
          g.shoot=function(...args){const result=old.apply(this,args);if(args[0]===g.p&&!q.shot){q.shot=g.shots.at(-1);q.launch={x:q.shot.x,y:q.shot.y,z:q.shot.z,vx:q.shot.vx,vy:q.shot.vy,vz:q.shot.vz,target:[q.target.x,g.eye(q.target),q.target.z],player:[g.p.x,g.eye(g.p),g.p.z],aimed:args[1]===q.target};if(mode==='expired')q.shot.life=1/120}return result}
          const original=q.cleanup;q.cleanup=()=>{g.shoot=old;original()}
        },mode)
        await p.mouse.click(x,y)
      }
      try{
        await p.waitForFunction(()=>{const g=lab.game,q=window.__projectileProof;return q.shot&&!g.shots.includes(q.shot)})
        const result=await p.evaluate(()=>{
          const g=lab.game,q=window.__projectileProof
          return {damage:500-q.target.hp,hp:g.p.hp,maxHp:g.p.max,spells:g.data.spells-q.spells,parries:g.data.parries-q.parries,
            launch:q.launch,guardLaunch:q.guardLaunch,guardContact:q.guardContact,trustedGuard:q.trustedGuard,shotEnd:[q.shot.x,q.shot.y,q.shot.z],events:q.events.map(e=>({type:e.type,reason:e.reason,contactId:e.contactId,projectileId:e.projectileId,
              same:e.projectile===q.shot,point:!!e.point&&Object.isFrozen(e.point)})),native:q.native}
        })
        console.log('native projectile observation',mode,result)
        if(mode==='reflection'){
          assert.equal(result.hp,result.maxHp);assert.equal(result.parries,1);assert.equal(result.damage,10)
          assert(result.trustedGuard&&result.guardLaunch.guard>0&&result.guardLaunch.guard<=result.guardLaunch.dt+1e-8,'launch on first actual guard tick')
          assert(result.guardContact?.shield&&result.guardContact.guard<.33&&result.guardContact.guard>=result.guardLaunch.guard,'contact inside actual parry window')
          if(!baseline){assert.equal(result.events.length,2);assert.equal(result.events[0].type,'reflected');assert.equal(result.events[1].reason,'actor');assert.equal(result.events[0].projectileId,result.events[1].projectileId)}
        }else{
          assert.equal(result.spells,1);assert.equal(result.damage>0,mode==='actor')
          if(!baseline){assert.equal(result.events.length,1);assert.equal(result.events[0].reason,mode)}
        }
        if(!baseline)assert(result.events.every(e=>e.same&&e.point))
        assert(result.native.some(r=>r.world&&r.finite),'actual particle adapter received projectile object')
        report[mode]=result;console.log(mode,result)
      }finally{
        if(mode==='reflection')await p.mouse.up({button:'right'})
        await p.evaluate(()=>{window.__projectileProof?.cleanup();delete window.__projectileProof})
      }
    }
  return report
}
