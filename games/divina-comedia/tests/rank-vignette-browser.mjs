import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

/** Invoke from the existing real free-mode browser journey, after the
 * current chapter is ready and before other duel/view tests. The only
 * fixture setup sets practice one short and positions a real resident enemy.
 * A public mouse action must actually hit it and earn the next rank. */
export async function checkRankVignette(page,out='dist/rank-vignette',{id='ice',third=true}={}){
  mkdirSync(out,{recursive:true})
  if(await page.evaluate(()=>lab.settings.third)!==third)await page.keyboard.press('v')
  await page.waitForFunction(wanted=>lab.view.outside===wanted&&!lab.rankQueued,third)
  const prefix=(third?'3p-to-1p-':'1p-to-1p-')+id+'-'
  const binding='__rankFrame_'+(third?'three':'one')+'_'+id
  // The capture binding acknowledges the actual presented framebuffer. On
  // software GL an additional Playwright RAF poll can miss the completed
  // sample at its deadline even though the page already captured it.
  const received=new Set(),waiters=new Map()
  const awaitFrame=name=>received.has(name)?Promise.resolve():new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{waiters.delete(name);reject(Error('rank preview stalled before '+name))},30000)
    waiters.set(name,()=>{clearTimeout(timeout);resolve()})
  })
  await page.exposeFunction(binding,(name,png)=>{
    assert.match(png,/^data:image\/png;base64,/);assert.ok(png.length>8000,'nonempty rendered scene capture')
    writeFileSync(join(out,prefix+name+'.png'),Buffer.from(png.split(',')[1],'base64'))
    received.add(name);waiters.get(name)?.();waiters.delete(name)
  })
  const stageLog=m=>{if(m.text().startsWith('rank-preview-stage:'))console.log(m.text())}
  page.on('console',stageLog)
  const setup=await page.evaluate(({id,binding})=>{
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
    g.book.profile.ranks[id]=1;g.book.profile.practice[id]=7;g.book.cooldowns.delete(id)
    if(id==='fire'){p.yaw=Math.atan2(target.x-p.x,p.z-target.z);p.pitch=Math.atan2(g.eye(target)-.2-g.eye(p),Math.hypot(target.x-p.x,target.z-p.z))}
    p.mana=100;p.wait=0
    if(!g.equip(id))throw Error('cannot equip real '+id+' gift')
    g.loadout.reset();p.charge=0
    const view=lab.view,send=g.send,draw=view.draw,drawRank=view.drawRankVignette,releaseRank=g.releaseRank,events=[],captures=[],writes=[],releases=[];let saves=0,finished=false,clicks=0
    const canvas=document.querySelector('#world'), spells=g.data.spells
    const trusted=e=>{if(e.button===0&&e.isTrusted)clicks++};canvas.addEventListener('mousedown',trusted,true)
    g.send=(type,data)=>{if(type==='abilityRankChanged')events.push({...data});if(type==='save')saves++;return send.call(g,type,data)}
    const snapshot=()=>{
      const r=lab.rankVignette
      return {time:g.time,visualAge:view.age,hp:p.hp,mana:p.mana,x:p.x,y:p.y,z:p.z,shots:g.shots.length,warnings:g.warnings.length,
        targetHp:target.hp,targetState:[target.x,target.z,target.y,target.vx,target.vz,target.stun,target.wait,target.wind],
        shotState:g.shots.map(b=>[b.x,b.y,b.z,b.life,b.vx,b.vy,b.vz]),cooldown:g.book.remaining(id,g.time),
        castRank:p.castRank,previewRank:view.cast.hero.pose.castRank,spells:g.data.spells,clicks,rank:g.book.rank(id),events:events.slice(),saves,
        camera:[...view.cam.position.toArray(),...view.cam.quaternion.toArray(),view.cam.fov],third:lab.settings.third,
        frame:r&&{elapsed:r.elapsed,lift:r.lift,gesture:r.gesture,active:r.gesturing,charge:r.charge,released:r.released,power:r.power},rankCamera:!!view.rankView,viewmodel:!!view.cast.hero.run.viewmodel?.active,worldHidden:view.cast.hero.group.getObjectByName('Humano').children.filter(o=>o.isSkinnedMesh).every(o=>o.layers.mask===0),outside:view.outside,previewVariant:view.cast.hero.pose.castVariant,effectShape:view.rankView?.effects?.shape??null,effectCount:view.rankView?.effects?.stats.count??0,eyeOffset:view.rankView?Math.hypot(view.rankView.camera.position.x-p.x,view.rankView.camera.position.z-p.z):null,previewY:view.cast.hero.pose.y}
    }
    // Observe the actual earned release, never inject a combat action.
    // This exact boundary precedes resumed physics/mana regeneration.
    g.releaseRank=function(id,rank){
      const before=snapshot(),result=releaseRank.call(this,id,rank),after=snapshot()
      releases.push({id,rank,result,before,after})
      return result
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
      captures.push({name,state:snapshot(),palms:name==='02-formation'||name==='03-release'?palms():null,ui:{shown:!ui.hidden,dim:Number(getComputedStyle(ui.querySelector('.rank-dim')).opacity),title:Number(getComputedStyle(ui.querySelector('.rank-title')).opacity),cut:Number(getComputedStyle(ui.querySelector('.rank-cut')).opacity),name:document.querySelector('#rankName').textContent,levels:document.querySelector('#rankLevels').textContent}})
      writes.push(window[binding](name,canvas.toDataURL('image/png')))
      console.info('rank-preview-stage:'+id+':'+name+':'+String(lab.rankVignette?.elapsed??'resumed'))
    }
    const stages=[['01-lift',.48],['02-formation',.78],['03-release',1.50],['04-land',2.12]]
    view.drawRankVignette=function(frame){
      const result=drawRank.call(this,frame)
      const stage=stages[captures.length]
      if(stage&&frame.elapsed>=stage[1])capture(stage[0])
      if(frame.done){finished=true;console.info('rank-preview-stage:'+id+':done')}
      return result
    }
    view.draw=function(...args){
      const result=draw.apply(this,args)
      // A prepared visual frame may arrive before the fixed-step accumulator
      // contains one tick after pause; capture the actual resumed tick only.
      if(finished&&captures.length===4&&!lab.rankQueued&&g.time>captures[0].state.time)capture('05-resumed')
      if(finished&&captures.length===5&&!lab.rankQueued&&g.data.spells===spells+2&&view.cast.hero.pose.castRank===2&&view.cast.hero.pose.cast>0)capture('06-rank2-gameplay')
      return result
    }
    window.__rankProof={captures,writes,releases,target,restore(){canvas.removeEventListener('mousedown',trusted,true);g.send=send;g.releaseRank=releaseRank;view.draw=draw;view.drawRankVignette=drawRank;delete window.__rankProof}}
    return {rank:g.book.rank(id),practice:g.book.profile.practice[id],targetId:target.id,targetHp:target.hp,third:lab.settings.third,spells}
  },{id,binding})
  assert.equal(setup.rank,1);assert.equal(setup.practice,7)
  const frozenKeys=['time','visualAge','hp','mana','x','y','z','shots','warnings','targetHp','targetState','shotState','cooldown','castRank','spells','clicks','rank','events','saves','camera','third']
  try{
    await page.mouse.click(430,260)
    // A separate composited browser screenshot is best-effort, since the
    // software GPU can delay capture past the gesture. The four mandatory
    // raw render frames and actual DOM opacity assertions never depend on it.
    const composited=(async()=>{
      try{
        await page.waitForFunction(()=>{const t=lab.rankVignette?.elapsed;return t>=1.35&&t<1.8},null,{polling:'raf',timeout:10000})
        const png=await page.screenshot()
        if(await page.evaluate(()=>{const t=lab.rankVignette?.elapsed;return t>=1.35&&t<1.95&&!document.querySelector('#rankup').hidden})){
          writeFileSync(join(out,prefix+'03-composited.png'),png);return true
        }
      }catch{}
      return false
    })()
    // Keep the original no-progress deadline for each real stage, rather than
    // treating CPU rendering speed as game time. No skipped stage is accepted.
    for(const name of ['01-lift','02-formation','03-release','04-land','05-resumed'])await awaitFrame(name)
    const captured=await page.evaluate(()=>__rankProof.captures)
    console.log('Composição de navegador capturada durante gesto:',await composited)
    assert.deepEqual(captured.map(c=>c.name),['01-lift','02-formation','03-release','04-land','05-resumed'])
    // Each real framebuffer was saved immediately through the browser binding;
    // await all writes before accepting the visual proof.
    await page.evaluate(()=>Promise.all(__rankProof.writes))
    const [lift,formation,hands,land,resumed]=captured.map(c=>c.state)
    assert.equal(lift.rank,2);assert.equal(lift.castRank,1);assert.equal(lift.previewRank,2);assert.equal(lift.clicks,1);assert.equal(lift.spells,setup.spells+1);assert.ok(lift.targetHp<setup.targetHp,'real cast actually damaged its resident target')
    assert.equal(lift.events.length,1);assert.equal(lift.events[0].id,id);assert.equal(lift.events[0].from,1);assert.equal(lift.events[0].to,2);assert.ok(lift.saves>=1)
    assert.ok(lift.frame.lift>.2);assert.ok(lift.previewY>lift.y+.15);assert.equal(lift.third,setup.third)
    for(const state of [formation,hands,land])for(const key of frozenKeys)assert.deepEqual(state[key],lift[key],key+' changed during frozen sequence')
    assert.ok(formation.frame.charge>.5&&formation.effectShape==='formation'&&formation.effectCount>0,'native charged formation')
    assert.ok(hands.frame.released&&hands.frame.power>0&&hands.frame.lift>.6)
    assert.equal(hands.effectShape,id==='fire'?'projectile':'area');assert.ok(hands.effectCount>0,'real presentation-only emitted power')
    for(const state of [lift,formation,hands,land]){assert.equal(state.viewmodel,true);assert.equal(state.worldHidden,true);assert.ok(state.eyeOffset<.10);assert.equal(state.previewVariant,'hold')}
    assert.equal(resumed.outside,third);assert.equal(resumed.viewmodel,!third)
    assert.ok(land.frame.lift<hands.frame.lift)
    const ui=captured[2].ui
    assert.ok(ui.shown&&ui.dim>.9&&ui.title>.9&&ui.cut<.01,'actual cinematic dark surround and title are visible')
    assert.equal(ui.name,id==='fire'?'Brasa':'Geada');assert.match(ui.levels,/Nível 1.*Nível 2/)
    assert.equal(captured[4].ui.shown,false)
    const wrists=captured[2].palms
    console.log('Punhos em primeira pessoa, coordenadas projetadas NDC:',wrists)
    assert.ok(wrists.every(([x,y,z])=>[x,y,z].every(Number.isFinite)&&Math.abs(x)<1.03&&Math.abs(y)<1.03&&z>-1&&z<1),'both actual native wrists inside first-person cinematic projection')
    assert.ok(Math.hypot(wrists[0][0]-wrists[1][0],wrists[0][1]-wrists[1][1])>.08,'both actual wrists visibly separated')
    assert.equal(resumed.frame,null);assert.equal(resumed.rankCamera,false);assert.equal(resumed.effectCount,0);assert.ok(resumed.time>lift.time);assert.equal(resumed.third,setup.third)
    const releases=await page.evaluate(()=>__rankProof.releases)
    assert.equal(releases.length,1,'one authoritative release')
    const release=releases[0]
    assert.equal(release.id,id);assert.equal(release.rank,2);assert.equal(release.result,true)
    for(const key of ['time','mana','cooldown','castRank','spells','events','clicks'])assert.deepEqual(release.before[key],release.after[key],key+' changed by free rank release')
    assert.equal(release.before.targetHp,lift.targetHp)
    if(id==='ice')assert.ok(release.after.targetHp<release.before.targetHp,'actual charged area damage at resume')
    else assert.equal(release.after.shots,release.before.shots+1,'one physical fire projectile at resume')
    await page.waitForFunction(hp=>__rankProof.target.hp<hp,lift.targetHp,{polling:100,timeout:15000})
    assert.equal(await page.evaluate(id=>lab.game.book.progress(id).earned,id),0,'demonstration damage cannot earn practice')
    // Wait for the actual game cooldown with no extra frame stepping, then
    // use a second trusted cast. Its real rig must select the learned rank.
    await page.waitForFunction(id=>!lab.rankQueued&&lab.game.book.remaining(id,lab.game.time)===0&&lab.game.p.mana>=26,id,{polling:100,timeout:90000})
    await page.mouse.click(430,260)
    await awaitFrame('06-rank2-gameplay')
    const gameplay=await page.evaluate(()=>__rankProof.captures[5])
    assert.equal(gameplay.state.clicks,2);assert.equal(gameplay.state.castRank,2);assert.equal(gameplay.state.previewRank,2)
    assert.equal(gameplay.state.events.length,1);assert.equal(gameplay.state.spells,setup.spells+2);assert.equal(gameplay.state.rankCamera,false)
    await page.evaluate(()=>Promise.all(__rankProof.writes))
    console.log('Evolução real '+id+': '+(third?'3P→1P→3P':'1P→1P')+' · carga/release real, rank 2, mundo congelado, seis quadros WebGL reais OK')
  }catch(error){
    // Retain observed frames on a failing browser without masking its gate.
    await Promise.race([page.evaluate(()=>Promise.all(window.__rankProof?.writes??[])).catch(()=>{}),new Promise(resolve=>setTimeout(resolve,2000))])
    throw error
  }finally{page.off('console',stageLog);await page.evaluate(()=>window.__rankProof?.restore())}
}
