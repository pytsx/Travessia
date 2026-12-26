import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

/** Invoke from the existing real free-mode browser journey, after the
 * current chapter is ready and before other duel/view tests. The only
 * fixture setup sets practice one short and positions a real resident enemy.
 * A public mouse action must actually hit it and earn the next rank. */
export async function checkRankVignette(page,out='dist/rank-vignette'){
  mkdirSync(out,{recursive:true})
  const setup=await page.evaluate(()=>{
    const g=lab.game,p=g.p
    if(!g.data.free||g.mode!=='play'||!g.book.profile.practice)throw Error('rank fixture requires progressed free-mode game')
    const target=g.alive.find(x=>!x.boss)||g.alive[0]
    if(!target)throw Error('rank fixture requires a real resident enemy')
    const old={x:target.x,z:target.z,hp:target.hp}
    let clear=false
    for(let i=0;i<12;i++){
      const a=p.yaw+i*Math.PI/6;target.x=p.x+Math.sin(a)*4;target.z=p.z-Math.cos(a)*4
      if(g.canSee(p,target)){clear=true;break}
    }
    if(!clear){Object.assign(target,old);throw Error('no real clear ice target')}
    target.hp=Math.max(target.hp,1000)
    g.book.profile.ranks.ice=1;g.book.profile.practice.ice=7;g.book.cooldowns.delete('ice')
    p.mana=100;p.wait=0
    if(!g.equip('ice'))throw Error('cannot equip real ice gift')
    g.loadout.reset();p.charge=0
    const view=lab.view,send=g.send,draw=view.draw,drawRank=view.drawRankVignette,events=[],captures=[];let saves=0,finished=false,clicks=0
    const canvas=document.querySelector('#world'), spells=g.data.spells
    const trusted=e=>{if(e.button===0&&e.isTrusted)clicks++};canvas.addEventListener('mousedown',trusted,true)
    g.send=(type,data)=>{if(type==='abilityRankChanged')events.push({...data});if(type==='save')saves++;return send.call(g,type,data)}
    const snapshot=()=>{
      const r=lab.rankVignette
      return {time:g.time,visualAge:view.age,hp:p.hp,mana:p.mana,x:p.x,y:p.y,z:p.z,shots:g.shots.length,warnings:g.warnings.length,
        targetHp:target.hp,targetState:[target.x,target.z,target.y,target.vx,target.vz,target.stun,target.wait,target.wind],
        shotState:g.shots.map(b=>[b.x,b.y,b.z,b.life,b.vx,b.vy,b.vz]),cooldown:g.book.remaining('ice',g.time),
        castRank:p.castRank,previewRank:view.cast.hero.pose.castRank,spells:g.data.spells,clicks,rank:g.book.rank('ice'),events:events.slice(),saves,
        camera:[...view.cam.position.toArray(),...view.cam.quaternion.toArray(),view.cam.fov],third:lab.settings.third,
        frame:r&&{elapsed:r.elapsed,lift:r.lift,gesture:r.gesture,active:r.gesturing},rankCamera:!!view.rankView,accentVisible:view.rankView?.accent.visible??false,accentOpacity:view.rankView?.material.opacity??0,accentCount:view.rankView?.crystals.filter(m=>m.visible).length??0,previewY:view.cast.hero.pose.y}
    }
    function palms(){
      const hero=view.cast.hero,vm=hero.run.viewmodel,outside=!vm?.active
      const camera=outside?view.rankView.camera:vm.camera
      return ['l','r'].map(side=>{
        const hand=outside?hero.group.getObjectByName('hand_'+side):vm.bones['hand_'+side]
        if(!hand)throw Error('missing rendered wrist '+side)
        const q=hand.getWorldPosition(hand.position.clone()).project(camera)
        return [q.x,q.y,q.z]
      })
    }
    function capture(name){
      // Capture the *actual* WebGL framebuffer synchronously immediately
      // after the real renderer presents. No clock stepping, pausing, pose
      // injection or screenshot race: the render wrapper merely observes.
      const canvas=document.querySelector('#world')
      const ui=document.querySelector('#rankup')
      captures.push({name,state:snapshot(),palms:name==='02-gesture'?palms():null,ui:{shown:!ui.hidden,dim:Number(getComputedStyle(ui.querySelector('.rank-dim')).opacity),title:Number(getComputedStyle(ui.querySelector('.rank-title')).opacity),name:document.querySelector('#rankName').textContent,levels:document.querySelector('#rankLevels').textContent},png:canvas.toDataURL('image/png')})
    }
    const stages=[['01-lift',.48],['02-gesture',.96],['03-land',2.12]]
    view.drawRankVignette=function(frame){
      const result=drawRank.call(this,frame)
      const stage=stages[captures.length]
      if(stage&&frame.elapsed>=stage[1])capture(stage[0])
      if(frame.done)finished=true
      return result
    }
    view.draw=function(...args){
      const result=draw.apply(this,args)
      // A prepared visual frame may arrive before the fixed-step accumulator
      // contains one tick after pause; capture the actual resumed tick only.
      if(finished&&captures.length===3&&!lab.rankQueued&&g.time>captures[0].state.time)capture('04-resumed')
      if(finished&&captures.length===4&&!lab.rankQueued&&g.data.spells===spells+2&&view.cast.hero.pose.castRank===2&&view.cast.hero.pose.cast>0)capture('05-rank2-gameplay')
      return result
    }
    window.__rankProof={captures,restore(){canvas.removeEventListener('mousedown',trusted,true);g.send=send;view.draw=draw;view.drawRankVignette=drawRank;delete window.__rankProof}}
    return {rank:g.book.rank('ice'),practice:g.book.profile.practice.ice,targetId:target.id,targetHp:target.hp,third:lab.settings.third,spells}
  })
  assert.equal(setup.rank,1);assert.equal(setup.practice,7)
  const frozenKeys=['time','visualAge','hp','mana','x','y','z','shots','warnings','targetHp','targetState','shotState','cooldown','castRank','spells','clicks','rank','events','saves','camera','third']
  try{
    await page.mouse.click(430,260)
    // A separate composited browser screenshot is best-effort, since the
    // software GPU can delay capture past the gesture. The four mandatory
    // raw render frames and actual DOM opacity assertions never depend on it.
    const composited=(async()=>{
      try{
        await page.waitForFunction(()=>{const t=lab.rankVignette?.elapsed;return t>=.8&&t<1.4},null,{polling:'raf',timeout:10000})
        const png=await page.screenshot()
        if(await page.evaluate(()=>{const t=lab.rankVignette?.elapsed;return t>=.8&&t<1.88&&!document.querySelector('#rankup').hidden})){
          writeFileSync(join(out,'02-composited.png'),png);return true
        }
      }catch{}
      return false
    })()
    await page.waitForFunction(()=>window.__rankProof?.captures.length===4,null,{polling:'raf',timeout:30000})
    const captured=await page.evaluate(()=>__rankProof.captures)
    console.log('Composição de navegador capturada durante gesto:',await composited)
    assert.deepEqual(captured.map(c=>c.name),['01-lift','02-gesture','03-land','04-resumed'])
    // Keep raw proof images even if a subsequent visual assertion fails.
    for(const c of captured){
      assert.match(c.png,/^data:image\/png;base64,/);assert.ok(c.png.length>8000,'nonempty rendered scene capture')
      writeFileSync(join(out,c.name+'.png'),Buffer.from(c.png.split(',')[1],'base64'))
    }
    const [lift,hands,land,resumed]=captured.map(c=>c.state)
    assert.equal(lift.rank,2);assert.equal(lift.castRank,1);assert.equal(lift.previewRank,2);assert.equal(lift.clicks,1);assert.equal(lift.spells,setup.spells+1);assert.ok(lift.targetHp<setup.targetHp,'real cast actually damaged its resident target')
    assert.equal(lift.events.length,1);assert.equal(lift.events[0].id,'ice');assert.equal(lift.events[0].from,1);assert.equal(lift.events[0].to,2);assert.ok(lift.saves>=1)
    assert.ok(lift.frame.lift>.2);assert.ok(lift.previewY>lift.y+.15);assert.equal(lift.third,setup.third)
    for(const state of [hands,land])for(const key of frozenKeys)assert.deepEqual(state[key],lift[key],key+' changed during frozen sequence')
    assert.ok(hands.frame.active&&hands.frame.gesture>0&&hands.frame.lift>.6)
    assert.ok(hands.accentVisible&&hands.accentOpacity>.4&&hands.accentCount===6,'six actual presentation-only Geada accents are visible near native palms')
    assert.ok(land.frame.lift<hands.frame.lift)
    const ui=captured[1].ui
    assert.ok(ui.shown&&ui.dim>.9&&ui.title>.9,'actual cinematic dark surround and title are visible')
    assert.equal(ui.name,'Geada');assert.match(ui.levels,/Nível 1.*Nível 2/)
    assert.equal(captured[3].ui.shown,false)
    const wrists=captured[1].palms
    console.log('Punhos Geada, coordenadas projetadas NDC:',wrists)
    assert.ok(wrists.every(([x,y,z])=>[x,y,z].every(Number.isFinite)&&Math.abs(x)<1.03&&Math.abs(y)<1.03&&z>-1&&z<1),'both actual Geada wrists inside cinematic projection')
    assert.ok(Math.hypot(wrists[0][0]-wrists[1][0],wrists[0][1]-wrists[1][1])>.08,'both actual wrists visibly separated')
    assert.equal(resumed.frame,null);assert.equal(resumed.rankCamera,false);assert.equal(resumed.accentVisible,false);assert.ok(resumed.time>lift.time);assert.equal(resumed.third,setup.third)
    // Wait for the actual game cooldown with no extra frame stepping, then
    // use a second trusted cast. Its real rig must select the learned rank.
    await page.waitForFunction(()=>!lab.rankQueued&&lab.game.book.remaining('ice',lab.game.time)===0&&lab.game.p.mana>=26,null,{polling:100,timeout:90000})
    await page.mouse.click(430,260)
    await page.waitForFunction(()=>window.__rankProof?.captures.length===5,null,{polling:'raf',timeout:30000})
    const gameplay=await page.evaluate(()=>__rankProof.captures[4])
    assert.equal(gameplay.state.clicks,2);assert.equal(gameplay.state.castRank,2);assert.equal(gameplay.state.previewRank,2)
    assert.equal(gameplay.state.events.length,1);assert.equal(gameplay.state.spells,setup.spells+2);assert.equal(gameplay.state.rankCamera,false)
    assert.match(gameplay.png,/^data:image\/png;base64,/);writeFileSync(join(out,gameplay.name+'.png'),Buffer.from(gameplay.png.split(',')[1],'base64'))
    console.log('Evolução real Geada: efeito válido, rank 2, um evento/save, mundo congelado; gesto adquirido no próximo cast real após recarga, cinco quadros WebGL reais OK')
  }finally{await page.evaluate(()=>window.__rankProof?.restore())}
}
