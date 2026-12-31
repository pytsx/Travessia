import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createRankFrameReceipts} from './rank-frame-receipts.mjs'
import {installRankFrameBuffer} from './rank-frame-buffer.mjs'
import {waitForRankRearm} from './rank-rearm-gate.mjs'
import {createHeldNativeGate} from './rank-held-native-gate.mjs'

/** Invoke from the existing real free-mode browser journey, after the
 * current chapter is ready and before other duel/view tests. The only
 * fixture setup sets mastery one defeat short and positions actual residents.
 * A public mouse action must actually hit it and earn the next rank. */
export async function checkRankVignette(page,out='dist/rank-vignette',{id='ice',third=true}={}){
  mkdirSync(out,{recursive:true})
  if(await page.evaluate(()=>lab.settings.third)!==third)await page.keyboard.press('v')
  await page.waitForFunction(wanted=>lab.view.outside===wanted&&!lab.rankQueued,third)
  const prefix=(third?'3p-to-1p-':'1p-to-1p-')+id+'-'
  const binding='__rankFrame_'+(third?'three':'one')+'_'+id
  const names=['01-lift','02-formation','03-ready','04-land','05-release-world','06-resumed','07-rank2-gameplay']
  const receipts=createRankFrameReceipts(id,names),hostStart=performance.now(),hostPng=[],hostInputs=[]
  const hostNow=()=>performance.now()-hostStart
  await page.exposeFunction(binding,(name,png,browser)=>{
    const receive=hostNow()
    assert.match(png,/^data:image\/png;base64,/);assert.ok(png.length>8000,'nonempty rendered scene capture')
    writeFileSync(join(out,prefix+name+'.png'),Buffer.from(png.split(',')[1],'base64'))
    receipts.recordWrite(name)
    hostPng.push({name,receive,written:hostNow(),browser})
  })
  const heldGate=createHeldNativeGate(),heldBinding=binding+'_held'
  await page.exposeFunction(heldBinding,row=>heldGate.observe(row))
  await page.evaluate(installRankFrameBuffer,{binding,names,id})
  const stageLog=m=>{const message=m.text();if(receipts.observe(message))console.log(message);else if(message.startsWith('rank-preview-input:'+id+':'))hostInputs.push({name:'trusted-delivery',ms:hostNow(),browser:message})}
  page.on('console',stageLog)
  const setup=await page.evaluate(({id,binding,heldBinding})=>{
    const g=lab.game,p=g.p
    if(!g.data.free||g.mode!=='play'||!g.book.mastery)throw Error('rank fixture requires default defeat mastery')
    if(globalThis.__rankResidentFixture?.game!==g)globalThis.__rankResidentFixture={game:g,actors:g.alive.filter(x=>!x.boss)}
    const [target,neighbor,victim]=globalThis.__rankResidentFixture.actors.filter(x=>x.hp>0)
    if(!target||!neighbor||!victim)throw Error('rank fixture requires two surviving real residents and a distinct defeat target')
    g.mobs=[target,neighbor,victim]
    // Exact native spawn shelf in chapter 2 seed 234892; reset fixture support
    // inherited from distant resident positions, not the physics solver. CPU
    // Rapier proof observes both pulses here with unchanged distance gates.
    Object.assign(p,{x:0,z:43,y:0,vy:0,vx:0,vz:0,support:0,deck:0,grounded:true,yaw:0,pitch:0})
    let clear=false
    for(let i=0;i<12;i++){
      const a=p.yaw+i*Math.PI/6
      const targets=[[target,1.35,0],[neighbor,1.55,.60],[victim,.60,0]]
      const place=targets.every(([m,d,offset])=>{
        const q=a+offset
        m.x=p.x+Math.sin(q)*d;m.z=p.z-Math.cos(q)*d
        const beyond={x:p.x+Math.sin(q)*2.8,z:p.z-Math.cos(q)*2.8}
        return g.canSee(p,m)&&!g.obstructed(m,beyond,m.r)
      })
      if(place){p.yaw=a;clear=true;break}
    }
    if(!clear)throw Error('no two clear resident pulse targets')
    for(const m of [target,neighbor,victim]){
      m.hp=Math.max(m.hp,1000);m.grounded=true;m.y=0;m.support=m.deck=0;m.vx=m.vz=m.vy=0;m.push=null;m.pulling=0;m.aegis=m.boundUntil=0
      m.stun=10;m.wait=10;m.wind=m.swing=m.hurt=0
      m.yaw=Math.atan2(p.x-m.x,m.z-p.z)
    }
    victim.hp=20
    g.book.profile.ranks[id]=1;g.book.profile.mastery[id]={rank:1,sublevel:3,defeats:7,legacyCredit:0};g.book.cooldowns.delete(id)
    if(id==='fire'){p.yaw=Math.atan2(victim.x-p.x,p.z-victim.z);p.pitch=Math.atan2(g.eye(target)-.2-g.eye(p),Math.hypot(target.x-p.x,target.z-p.z))}
    p.mana=100;p.wait=0
    if(!g.equip(id))throw Error('cannot equip real '+id+' gift')
    g.loadout.reset();p.charge=0
    const view=lab.view,send=g.send,draw=view.draw,drawRank=view.drawRankVignette,releaseRank=g.releaseRank,beginRankEntry=g.beginRankEntry,tick=g.tick,aim=g.aim,projectileEvent=g.onProjectileEvent,events=[],captures=[],releases=[],pulses=[],noise=[],trustedTimeline=[],heldTicks=[],releaseTrace={aim:[],ticks:[],terminal:[]};let saves=0,finished=false,clicks=0,captureHeld=false,captureRelease=false,captureReleaseAim=false,heldStart=null,heldDelivered=null,heldEmitted=false,rearmObserver=null
    const canvas=document.querySelector('#world'), spells=g.data.spells,kills=g.data.kills
    const trustedAt=e=>{if(trustedTimeline.length<64){const event={type:e.type,button:e.button??null,key:e.code??null,wall:performance.now(),eventAt:e.timeStamp,gameTime:g.time,queued:lab.rankQueued,elapsed:lab.rankVignette?.elapsed??null};trustedTimeline.push(event);console.info('rank-preview-input:'+id+':'+JSON.stringify(event))}}
    const trusted=e=>{if(e.isTrusted){trustedAt(e);if(e.button===0)clicks++;if(lab.rankQueued)noise.push({mouse:e.button,time:g.time})}};canvas.addEventListener('mousedown',trusted,true)
    const trustedKey=e=>{if(e.isTrusted){trustedAt(e);if(captureHeld&&e.code==='KeyW'&&!lab.rankQueued&&heldDelivered===null)heldDelivered=g.time;if(lab.rankQueued)noise.push({key:e.code,time:g.time,repeat:e.repeat})}}
    window.addEventListener('keydown',trustedKey,true)
    g.send=(type,data)=>{if(type==='abilityRankChanged')events.push({...data});if(type==='save')saves++;return send.call(g,type,data)}
    // Observe actual fixed-step input, rather than assuming stationary means
    // no input. Chapter 2 has authoritative lateral wind even at x=z=0.
    const traceBody=m=>({id:m.id,x:m.x,y:m.y,z:m.z,hp:m.hp,r:m.r,support:m.support,deck:m.deck,grounded:m.grounded,eye:g.eye(m),yaw:m.yaw,pitch:m.pitch,stun:m.stun,wait:m.wait,wardUntil:m.wardUntil,frozenUntil:m.frozenUntil})
    const traceShot=b=>({kind:b.kind,x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,life:b.life,damage:b.damage,rank:b.rank,rankBonus:b.rankBonus,heavy:b.heavy})
    const traceState=()=>({time:g.time,mode:g.mode,heading:g.effectiveAim(),player:traceBody(p),target:traceBody(target),neighbor:traceBody(neighbor),shots:g.shots.filter(b=>b.rankBonus).map(traceShot)})
    // Observe the actual selected target and native projectile terminal
    // event. Neither query nor release is repeated, no extra game step.
    g.aim=function(...args){const result=aim.apply(this,args);if(captureReleaseAim&&releaseTrace.aim.length<8)releaseTrace.aim.push({args,result:result?traceBody(result):null,heading:g.effectiveAim()});return result}
    g.onProjectileEvent=function(event){if(captureRelease&&event.projectile?.rankBonus&&releaseTrace.terminal.length<8)releaseTrace.terminal.push({time:g.time,type:event.type,reason:event.reason,group:event.group,projectileId:event.projectileId,generation:event.generation,targetId:event.target?.id??null,targetKind:event.target?.kind??null,point:event.point,shot:traceShot(event.projectile)});return projectileEvent?.call(this,event)}
    g.tick=function(dt,input={}){
      const before=this.time,result=tick.call(this,dt,input)
      if(captureHeld&&this.time>before){
        heldTicks.push({dt,time:this.time,x:input.x??0,z:input.z??0,primary:!!input.primary,secondary:!!input.secondary,vx:p.vx,vz:p.vz,dash:p.dash,chapter:this.i})
        // Emit from the existing native fixed-step observer, rather than
        // competing with software WebGL for a renderer timer callback.
        // Require a real, trusted repeated W and the full original interval
        // AFTER delivery, not just ticks that happened before keyboard.down.
        if(!heldEmitted&&heldDelivered!==null&&this.time>heldDelivered+.04){
          heldEmitted=true
          void window[heldBinding]({start:heldStart,delivered:heldDelivered,time:this.time,mode:g.mode,queued:!!lab.rankQueued,rank:g.book.rank(id),spells:g.data.spells,tickCount:heldTicks.length}).catch(()=>{})
        }
      }
      if(captureRelease&&this.time>before&&releaseTrace.ticks.length<240)releaseTrace.ticks.push(traceState())
      rearmObserver?.()
      return result
    }
    const mobSnapshot=m=>{const slot=view.cast.slots.find(s=>s.actor===m);return {id:m.id,hp:m.hp,d:Math.hypot(m.x-p.x,m.z-p.z),x:m.x,y:m.y,z:m.z,timers:[m.vx,m.vz,m.stun,m.wait,m.wind,m.hurt],visible:!!slot?.group.parent,poseHurt:slot?.pose.hurt??0,poseWind:slot?.pose.wind??0,pulse:g.rankPulseVisuals.get(m)?.displaced??0}}
    const snapshot=()=>{
      const r=lab.rankVignette
      return {time:g.time,visualAge:view.age,hp:p.hp,mana:p.mana,x:p.x,y:p.y,z:p.z,shots:g.shots.length,warnings:g.warnings.length,
        victimHp:victim.hp,kills:g.data.kills,mobs:[target,neighbor].map(mobSnapshot),dash:p.dash,energy:p.energy,charge:p.charge,targetHp:target.hp,targetState:[target.x,target.z,target.y],targetTimers:[target.vx,target.vz,target.stun,target.wait,target.wind],targetDistance:Math.hypot(target.x-p.x,target.z-p.z),
        shotState:g.shots.map(b=>[b.x,b.y,b.z,b.life,b.vx,b.vy,b.vz]),cooldown:g.book.remaining(id,g.time),
        castRank:p.castRank,castSublevel:p.castSublevel,previewSublevel:view.cast.hero.pose.castSublevel,previewRank:view.cast.hero.pose.castRank,spells:g.data.spells,clicks,rank:g.book.rank(id),events:events.slice(),saves,
        camera:[...view.cam.position.toArray(),...view.cam.quaternion.toArray(),view.cam.fov],nativeOverlayCamera:[...view.cast.hero.run.viewmodel.camera.position.toArray(),...view.cast.hero.run.viewmodel.camera.quaternion.toArray(),view.cast.hero.run.viewmodel.camera.fov],third:lab.settings.third,
        frame:r&&{elapsed:r.elapsed,sourceTime:r.sourceTime,worldFade:r.worldFade,entry:r.entry,exit:r.exit,lift:r.lift,gesture:r.gesture,active:r.gesturing,charge:r.charge,released:r.released,power:r.power},rankCamera:!!view.rankView,viewmodel:!!view.cast.hero.run.viewmodel?.active,worldHidden:view.cast.hero.group.getObjectByName('Humano').children.filter(o=>o.isSkinnedMesh).every(o=>o.layers.mask===0),outside:view.outside,previewVariant:view.cast.hero.pose.castVariant,fogAmount:view.rankView?.fogAmount??0,renderedFog:view.rankView?.renderedFogDensity??0,weatherFog:view.scene.fog?.density??0,effectCount:view.rankView?.formation?.count??0,releaseCount:releases.length,eyeOffset:view.rankView?Math.hypot(view.rankView.camera.position.x-p.x,view.rankView.camera.position.z-p.z):null,previewY:view.cast.hero.pose.y}
    }
    // Observe the actual earned release, never inject a combat action.
    // This exact boundary precedes resumed physics/mana regeneration.
    g.releaseRank=function(id,rank){
      const before=snapshot()
      captureRelease=id==='fire'
      releaseTrace.before=traceState()
      captureReleaseAim=captureRelease
      let result
      try{result=releaseRank.call(this,id,rank)}finally{captureReleaseAim=false}
      const after=snapshot()
      releaseTrace.after=traceState()
      releases.push({id,rank,result,before,after})
      return result
    }
    g.beginRankEntry=function(id,rank,phase='lift'){
      const before=snapshot(),result=beginRankEntry.call(this,id,rank,phase)
      if(result)pulses.push({phase,before})
      return result
    }
    function palms(){
      const hero=view.cast.hero,vm=hero.run.viewmodel,outside=!vm?.active
      const camera=outside?view.rankView.camera:view.rankView.overlayCamera??vm.camera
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
      captures.push({name,state:snapshot(),palms:name==='02-formation'||name==='03-ready'?palms():null,ui:{shown:!ui.hidden,dim:Number(getComputedStyle(ui.querySelector('.rank-dim')).opacity),title:Number(getComputedStyle(ui.querySelector('.rank-title')).opacity),cut:Number(getComputedStyle(ui.querySelector('.rank-cut')).opacity),name:document.querySelector('#rankName').textContent,levels:document.querySelector('#rankLevels').textContent}})
      window.__rankFrameBuffer.capture(name,canvas,lab.rankVignette?.elapsed??'resumed')
    }
    const stages=[['01-lift',.14],['02-formation',2.1],['03-ready',3.40],['04-land',3.84]]
    view.drawRankVignette=function(frame){
      const beforeFog=[this.scene.fog.density,this.scene.fog.color.getHex()]
      const result=drawRank.call(this,frame)
      const afterFog=[this.scene.fog.density,this.scene.fog.color.getHex()]
      if(beforeFog.some((value,i)=>value!==afterFog[i]))throw Error('rank atmosphere scope did not restore exact weather: '+JSON.stringify({beforeFog,afterFog}))
      const stage=stages[captures.length]
      if(stage&&frame.elapsed>=stage[1])capture(stage[0])
      if(frame.done){finished=true;console.info('rank-preview-stage:'+id+':done')}
      return result
    }
    view.draw=function(...args){
      const result=draw.apply(this,args)
      // A prepared visual frame may arrive before the fixed-step accumulator
      // contains one tick after pause; capture the actual resumed tick only.
      if(finished&&captures.length===4&&!lab.rankQueued&&g.time===captures[0].state.time)capture('05-release-world')
      if(finished&&captures.length===5&&!lab.rankQueued&&g.time>captures[0].state.time)capture('06-resumed')
      if(finished&&captures.length===6&&!lab.rankQueued&&g.data.spells===spells+2&&view.cast.hero.pose.castRank===2&&view.cast.hero.pose.cast>0)capture('07-rank2-gameplay')
      return result
    }
    window.__rankProof={captures,flush:()=>window.__rankFrameBuffer.flush(),timings:()=>window.__rankFrameBuffer.timings(),trustedTimeline,releases,pulses,noise,target,releaseTrace,traceState,setRearmObserver(observer){rearmObserver=observer},beginHeld(){heldTicks.length=0;heldStart=g.time;heldDelivered=null;heldEmitted=false;captureHeld=true},finishHeld(){captureHeld=false;return heldTicks.slice()},restore(){rearmObserver=null;g.tick=tick;g.aim=aim;g.onProjectileEvent=projectileEvent;window.removeEventListener('keydown',trustedKey,true);canvas.removeEventListener('mousedown',trusted,true);g.send=send;g.releaseRank=releaseRank;g.beginRankEntry=beginRankEntry;view.draw=draw;view.drawRankVignette=drawRank;window.__rankFrameBuffer.dispose();delete window.__rankProof}}
    return {rank:g.book.rank(id),practice:g.book.progress(id).earned,targetId:target.id,targetHp:target.hp,third:lab.settings.third,spells,kills,victimId:victim.id,sublevel:g.book.sublevel(id)}
  },{id,binding,heldBinding})
  assert.equal(setup.rank,1);assert.equal(setup.sublevel,3);assert.equal(setup.practice,7)
  const frozenKeys=['time','visualAge','hp','mana','x','y','z','shots','warnings','targetHp','victimHp','kills','targetTimers','shotState','cooldown','castRank','spells','dash','energy','charge','rank','events','saves','camera','nativeOverlayCamera','third']
  try{
    hostInputs.push({name:'paid-click-send',ms:hostNow()})
    await page.mouse.click(430,260)
    hostInputs.push({name:'paid-click-return',ms:hostNow()})
    await receipts.waitForStage('01-lift')
    // Real trusted movement/double-tap, jump, attack and charge while rank
    // is active. Leave W and right mouse held through the actual reveal.
    // Queue trusted browser input in protocol order without one expensive
    // renderer round-trip per key. This still sends actual press/release
    // events and leaves W/right held through the cinematic boundary.
    hostInputs.push({name:'noisy-batch-start',ms:hostNow()})
    const cdp=await page.context().newCDPSession(page)
    try{
      const pending=[]
      const key=(name,type)=>{
        const letter=name.length===1,code=letter?'Key'+name.toUpperCase():name
        const key=name==='Space'?' ':name
        const vk=letter?name.toUpperCase().charCodeAt(0):name==='Space'?32:13
        pending.push(cdp.send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk}))
      }
      const mouse=(button,type)=>pending.push(cdp.send('Input.dispatchMouseEvent',{type,x:430,y:260,button,buttons:type==='mousePressed'?(button==='left'?1:2):0,clickCount:1}))
      for(const name of ['w','w','a','d','s','Space','Enter']){key(name,'rawKeyDown');key(name,'keyUp')}
      for(const button of ['left','right']){mouse(button,'mousePressed');mouse(button,'mouseReleased')}
      key('w','rawKeyDown');mouse('right','mousePressed')
      await Promise.all(pending)
    }finally{await cdp.detach();hostInputs.push({name:'noisy-batch-return',ms:hostNow()})}
    for(const name of ['02-formation','03-ready','04-land','05-release-world','06-resumed'])await receipts.waitForStage(name)
    const captured=await page.evaluate(()=>__rankProof.captures)
    assert.deepEqual(captured.map(c=>c.name),['01-lift','02-formation','03-ready','04-land','05-release-world','06-resumed'])
    // Keep the original synchronous native framebuffer captures and all
    // proofs. Bound the host writes before waiting on the browser binding;
    // otherwise an absent transport ACK could strand the fixture.
    await receipts.waitForWrites(names.slice(0,6))
    await page.evaluate(()=>__rankProof.flush())
    receipts.assertWritten(names.slice(0,6))
    const [lift,formation,hands,land,reveal,resumed]=captured.map(c=>c.state)
    assert.equal(lift.rank,2);assert.equal(lift.castRank,1);assert.equal(lift.castSublevel,3);assert.equal(lift.previewRank,2);assert.equal(lift.previewSublevel,1);assert.equal(lift.clicks,1);assert.equal(lift.spells,setup.spells+1);assert.equal(lift.victimHp,0,'real paid cast defeated a distinct native resident');assert.equal(lift.kills,setup.kills+1);if(id==='ice')assert.ok(lift.targetHp<setup.targetHp,'actual area also damaged the surviving pulse target')
    assert.equal(lift.events.length,1);assert.equal(lift.events[0].id,id);assert.equal(lift.events[0].from,1);assert.equal(lift.events[0].to,2);assert.ok(lift.saves>=1)
    assert.ok(lift.frame.lift>0);assert.ok(lift.previewY>lift.y);assert.equal(lift.third,setup.third)
    for(const state of [formation,hands,land])for(const key of frozenKeys)assert.deepEqual(state[key],lift[key],key+' changed during frozen sequence')
    assert.ok(formation.frame.charge>.5&&formation.effectCount>0,'native charged formation')
    assert.equal(hands.frame.charge,1);assert.ok(hands.effectCount>0)
    assert.ok(Math.abs((hands.frame.sourceTime-formation.frame.sourceTime)/(hands.frame.elapsed-formation.frame.elapsed)-.25)<1e-8)
    for(const state of [lift,formation,hands,land]){
      assert.equal(state.viewmodel,true);assert.equal(state.worldHidden,true);assert.ok(state.eyeOffset<.10)
      assert.equal(state.previewVariant,'hold')
      assert.equal(state.frame.released,false);assert.equal(state.frame.power,0);assert.equal(state.releaseCount,0)
    }
    assert.ok(lift.frame.worldFade>0&&lift.frame.worldFade<1)
    assert.ok(formation.fogAmount>.99&&formation.renderedFog>formation.weatherFog,'native cinematic fog')
    assert.ok(land.fogAmount<1&&land.renderedFog<formation.renderedFog,'fog disperses')
    // Frozen frames must retain identical weather. On the first resumed ordinary draw,
    // animateLevel may apply a newly sampled climate blend; the exact scoped density
    // and color restoration is asserted around every native rank draw above.
    for(const state of [formation,hands,land])assert.equal(state.weatherFog,lift.weatherFog,'weather restored after render')
    assert.ok(land.frame.worldFade<1,'gradual descent reveals world before release')
    assert.deepEqual(formation.targetState,hands.targetState,'no movement during formation hold')
    const pulses=await page.evaluate(()=>__rankProof.pulses)
    assert.deepEqual(pulses.map(p=>p.phase),['lift','land'])
    for(let i=0;i<2;i++){
      const first=pulses[0].before.mobs[i],second=pulses[1].before.mobs[i]
      console.log('Repulsões reais',first.id,first.d,formation.mobs[i].d,second.d,reveal.mobs[i].d)
      assert.equal(first.id,second.id)
      assert.ok(formation.mobs[i].d>first.d+.30,'visible first radial push '+first.id)
      assert.ok(reveal.mobs[i].d>second.d+.10,'second radial push '+first.id)
      assert.ok(reveal.mobs[i].d-first.d<=1.10+1e-4,'bounded combined impulse')
      assert.equal(formation.mobs[i].hp,first.hp);assert.equal(land.mobs[i].hp,first.hp)
      assert.deepEqual(formation.mobs[i].timers,first.timers);assert.deepEqual(land.mobs[i].timers,first.timers)
      assert.ok(lift.mobs[i].visible&&lift.mobs[i].poseHurt>0&&lift.mobs[i].pulse>0,'visible actual native first stumble')
      assert.ok(land.mobs[i].visible&&land.mobs[i].poseHurt>0&&land.mobs[i].pulse>0,'visible actual native second stumble')
    }
    assert.equal(reveal.outside,third);assert.equal(reveal.viewmodel,!third)
    assert.equal(reveal.time,lift.time,'real world release frame before any resumed simulation tick')
    assert.equal(reveal.rankCamera,false);assert.equal(reveal.releaseCount,1);assert.equal(reveal.previewRank,2)
    assert.equal(resumed.outside,third);assert.equal(resumed.viewmodel,!third)
    assert.ok(land.frame.lift<hands.frame.lift)
    const ui=captured[2].ui
    assert.ok(ui.shown&&ui.title===0&&ui.cut<.01,'no distracting title or opaque overlay over hands')
    assert.equal(ui.name,id==='fire'?'Brasa':'Geada');assert.match(ui.levels,/Nível 1.*Nível 2/)
    assert.equal(captured[4].ui.shown,false)
    const wrists=captured[2].palms
    console.log('Punhos em primeira pessoa, coordenadas projetadas NDC:',wrists)
    assert.ok(wrists.every(([x,y,z])=>[x,y,z].every(Number.isFinite)&&Math.abs(x)<1.03&&Math.abs(y)<1.03&&z>-1&&z<1),'both actual native wrists inside first-person cinematic projection')
    assert.ok(Math.hypot(wrists[0][0]-wrists[1][0],wrists[0][1]-wrists[1][1])>.08,'both actual wrists visibly separated')
    assert.equal(resumed.frame,null);assert.equal(resumed.rankCamera,false);assert.equal(resumed.effectCount,0);assert.ok(resumed.time>lift.time);assert.equal(resumed.third,setup.third)
    assert.equal(resumed.spells,setup.spells+1,'held attacks never rearm')
    assert.equal(resumed.charge,0,'held right button does not charge on return')
    const noise=await page.evaluate(()=>__rankProof.noise)
    assert.ok(noise.filter(n=>n.key==='KeyW').length>=3,'real repeated W during rank: '+JSON.stringify(noise))
    assert.ok(noise.some(n=>n.key==='Space')&&noise.some(n=>n.key==='Enter')&&noise.some(n=>n.mouse===0)&&noise.some(n=>n.mouse===2))
    assert.ok(noise.every(n=>n.time===lift.time),'all noisy input occurred while simulation frozen')
    const heldBefore=await page.evaluate(()=>{__rankProof.beginHeld();return {time:lab.game.time,x:lab.game.p.x,z:lab.game.p.z}})
    await page.keyboard.down('w') // OS repeat-like event while physically held
    const nativeHeld=await heldGate.wait({start:heldBefore.time,spells:setup.spells+1})
    console.log('Held input native receipt '+JSON.stringify(nativeHeld))
    const heldAfter=await page.evaluate(()=>({time:lab.game.time,x:lab.game.p.x,z:lab.game.p.z,charge:lab.game.p.charge,ticks:__rankProof.finishHeld()}))
    assert.ok(heldAfter.time>=nativeHeld.time&&heldAfter.ticks.length>=nativeHeld.tickCount,'held trace covers native trusted-W receipt')
    assert.ok(heldAfter.ticks.length>0)
    assert.ok(Math.abs(heldAfter.ticks.reduce((sum,t)=>sum+t.dt,0)-(heldAfter.time-heldBefore.time))<1e-7,'complete fixed-step observation')
    assert.ok(heldAfter.ticks.every(t=>Math.abs(t.x)<1e-8&&Math.abs(t.z)<1e-8&&!t.primary&&!t.secondary&&Math.hypot(t.vx,t.vz)<1e-6&&t.dash<=0),'held repeated W and mouse cannot enter simulation')
    const passiveWind=heldAfter.ticks.reduce((sum,t)=>sum+(t.chapter===2?Math.sin(t.time*1.34)*1.42*t.dt:0),0)
    const residual=Math.hypot(heldAfter.x-heldBefore.x-passiveWind,heldAfter.z-heldBefore.z)
    console.log('Held input trace',heldAfter.ticks.length,'native wind',passiveWind,'residual',residual)
    assert.ok(residual<.03,'held repeated W cannot move beyond the exact authored passive wind before physical release')
    assert.equal(heldAfter.charge,0,'held right mouse cannot charge after reveal')
    await page.keyboard.up('w')
    await page.mouse.up({button:'right'})
    const releases=await page.evaluate(()=>__rankProof.releases)
    assert.equal(releases.length,1,'one authoritative release')
    const release=releases[0]
    assert.equal(release.id,id);assert.equal(release.rank,2);assert.equal(release.result,true)
    for(const key of ['time','mana','cooldown','castRank','spells','events','clicks'])assert.deepEqual(release.before[key],release.after[key],key+' changed by free rank release')
    assert.equal(release.before.targetHp,lift.targetHp)
    if(id==='ice')assert.ok(release.after.targetHp<release.before.targetHp,'actual charged area damage at resume')
    else assert.equal(release.after.shots,release.before.shots+1,'one physical fire projectile at resume')
    try{
      // Geada's accepted area damage is synchronous at releaseRank() (above).
      // Re-read the same real surviving resident directly; adding a timer
      // poll for an already-satisfied predicate can starve on a busy renderer.
      // Brasa must still prove the asynchronous projectile impact by its
      // original native polling deadline.
      if(id==='ice')assert.ok(await page.evaluate(hp=>__rankProof.target.hp<hp,lift.targetHp),'native area target remains damaged after resume')
      else await page.waitForFunction(hp=>__rankProof.target.hp<hp,lift.targetHp,{polling:100,timeout:15000})
    }catch(error){
      // Diagnostic only: retain the failing gate and its original deadline.
      // Distinguish a finished/missed projectile from a stalled simulation.
      const trace=await Promise.race([page.evaluate(()=>({trace:__rankProof.releaseTrace,last:__rankProof.traceState()})).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),3000))])
      if(trace){
        try{writeFileSync(join(out,prefix+'release-trace.json'),JSON.stringify(trace,null,2))}catch{}
        console.error('Rank release diagnostic '+id+' '+JSON.stringify({before:trace.trace.before,after:trace.trace.after,aim:trace.trace.aim,terminal:trace.trace.terminal,ticks:trace.trace.ticks.length,first:trace.trace.ticks[0],last:trace.last}))
      }
      throw error
    }
    assert.equal(await page.evaluate(id=>lab.game.book.progress(id).earned,id),0,'demonstration damage cannot earn practice')
    // Wait for the actual game cooldown with no extra frame stepping, then
    // use a second trusted cast. Its real rig must select the learned rank.
    const rearm=await waitForRankRearm(page,id,setup.spells+1,release.after,binding+'_rearm')
    console.log('Rank rearm native progress '+JSON.stringify(rearm))
    await page.mouse.click(430,260)
    await receipts.waitForStage('07-rank2-gameplay')
    const gameplay=await page.evaluate(()=>__rankProof.captures[6])
    assert.equal(gameplay.state.clicks,reveal.clicks+1);assert.equal(gameplay.state.castRank,2);assert.equal(gameplay.state.previewRank,2)
    assert.equal(gameplay.state.events.length,1);assert.equal(gameplay.state.spells,setup.spells+2);assert.equal(gameplay.state.rankCamera,false)
    await receipts.waitForWrites(names)
    await page.evaluate(()=>__rankProof.flush())
    receipts.assertWritten(names)
    const telemetry=await page.evaluate(()=>({captures:__rankProof.timings(),trusted:__rankProof.trustedTimeline}))
    console.log('Rank capture transport telemetry '+JSON.stringify({id,hostPng,hostInputs,...telemetry}))
    console.log('Evolução real '+id+': '+(third?'3P→1P→3P':'1P→1P')+' · carga/release real, rank 2, mundo congelado, sete quadros WebGL reais OK')
  }catch(error){
    // Retain observed frames on a failing browser without masking its gate.
    // Capture current native state without advancing it, only on failure.
    // The same 2s diagnostic window includes the existing pending PNG writes.
    const browserState=await Promise.race([page.evaluate(async()=>{
      const g=lab.game,r=lab.rankVignette,proof=window.__rankProof
      const state={time:g?.time,mode:g?.mode,rankQueued:!!lab.rankQueued,
        preview:r&&{elapsed:r.elapsed,sourceTime:r.sourceTime,done:r.done},
        captures:proof?.captures.map(c=>({name:c.name,time:c.state.time,frame:c.state.frame?.elapsed??null,rank:c.state.rank,clicks:c.state.clicks})),
        spells:g?.data.spells,kills:g?.data.kills,third:lab.settings.third,transport:proof?.timings(),trusted:proof?.trustedTimeline}
      await proof?.flush();return state
    }).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),2000))])
    console.error('Rank receipt failure diagnostic '+JSON.stringify({case:prefix,id,receipts:receipts.diagnostics(),hostPng,hostInputs,browserState}))
    throw error
  }finally{await page.keyboard.up('w').catch(()=>{});await page.mouse.up({button:'right'}).catch(()=>{});page.off('console',stageLog);await page.evaluate(()=>window.__rankProof?.restore())}
}
