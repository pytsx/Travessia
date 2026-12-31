import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Real campaign checkpoint -> actual mission exit -> native bridge combat ->
// actual Aqueronte. This fixture starts from a legitimate completed Selva
// checkpoint; it does not claim to replay the Selva boss itself here.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gameSpec} from '../game.js'
const wallRadius=gameSpec.projectiles.friendly.sweeps.find(s=>s.id==='wall').radius
const native=process.env.BODY_GPU==='native'
const continuous=process.env.CONTINUOUS==='1'
const detail=process.env.DETAIL==='1'
const cadence=process.env.CADENCE
if(cadence)assert.ok(!continuous&&['30','60','120','irregular'].includes(cadence))
const delay=Number(process.env.CAST_DELAY??0)
assert.ok(Number.isSafeInteger(delay)&&delay>=0&&delay<=120)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle',...(native?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
const errors=[],requests=[],routeReceipts=[]
page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,500));console.error(m.text().slice(0,500))}})
page.setDefaultTimeout(180000)
const out=process.env.SNAP_DIR,seamDir=process.env.SEAM_FRAMES
if(out)mkdirSync(out,{recursive:true})
if(seamDir)mkdirSync(seamDir,{recursive:true})
// Capture the actual renderer immediately after its present call, avoiding
// software Chromium's repeated compositor mailbox crash on page.screenshot.
const snap=async name=>{if(out&&!cadence){const image=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(image.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}}
try{
  if(process.env.TRACE_LOADS)await (await import('../../../tools/body-campaign/watch.mjs')).watch(page)
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.bridgeFixtureFrozen)fn(t)})})
  console.log('open')
  const ordinary=process.env.DIZIMO_CAMPAIGN_PREFERENCE==='1'
  const frames=Number(process.env.FILM_TICKS??0)
  if(process.env.FULL_ROSTER)assert.ok(ordinary&&['stay','withdraw'].includes(process.env.FULL_ROSTER))
  if(frames||continuous){
    assert.ok(out&&ordinary)
    await page.exposeFunction('bridgeFrame',(j,data)=>writeFileSync(join(out,String(j).padStart(4,'0')+'.jpg'),Buffer.from(data.split(',')[1],'base64')))
  }
  await page.goto(pathToFileURL(process.env.HTML??'dist/test-index.html').href+(ordinary?'':'?dizimo-body=1'))
  await page.waitForFunction(()=>window.lab)
  if(ordinary){
    await page.getByRole('button',{name:'Opções',exact:true}).click()
    const pref=page.locator('label').filter({hasText:'Corpo físico dos Dízimos'}).locator('input')
    assert.equal(await pref.isChecked(),false)
    await pref.check()
    await page.reload()
    await page.waitForFunction(()=>window.lab)
    assert.equal(await page.evaluate(()=>lab.settings.guardProtection),true)
  }else if(process.env.DIZIMO_REACH)await page.evaluate(()=>{lab.settings.guardProtection=true})
  if(process.env.MOTOR){
    await page.getByRole('button',{name:'Opções',exact:true}).click()
    await page.setInputFiles('#motor-policy',process.env.MOTOR)
    await page.waitForFunction(()=>document.querySelector('#motor-policy').parentElement.textContent.includes('Neural v'))
    await page.getByRole('button',{name:'Voltar',exact:true}).last().click()
  }
  assert.equal(new URL(page.url()).searchParams.get('dizimo-body'),ordinary?null:'1')
  await page.evaluate(()=>{
    lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined
    void lab.begin({name:'Peregrino · ponte',free:false,chapter:0,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}})
  })
  try { await page.waitForFunction(()=>lab.view?.campaignBridge&&document.querySelector('#loading').hidden) } catch(error) {console.error('bridge startup',await page.evaluate(()=>({chapter:lab.game?.i,mode:lab.game?.mode,view:!!lab.view,bridge:!!lab.view?.campaignBridge,mouth:lab.game?.connectionMouth,loading:document.querySelector('#loading').hidden,panel:document.querySelector('#panel').textContent.slice(0,300)})).catch(()=>null),errors);throw error}
  await page.evaluate(()=>{lab.endFilm();window.bridgeFixtureFrozen=true;window.proof={actor:lab.game.p,camera:lab.view.cam,game:lab.game,step:0,cam:0,loading:false}})
  const renderer=await page.evaluate(({continuous,detail})=>{
    const gl=lab.view.display.gl.getContext()
    const info=gl.getExtension('WEBGL_debug_renderer_info')
    if(continuous){
      proof.elapsed=0
      proof.frames=[]
      const inspection=lab.view.cam.clone()
      // Extra render of the same scene, never advance Cast or the world
      // twice. The primary player image and camera remain untouched.
      proof.record=async(section,shot=null)=>{
        const t=proof.elapsed++
        if(t%4)return
        const v=lab.view
        v.draw(4/60,null)
        if(gl.getError()||gl.isContextLost())throw Error('Renderer lost')
        proof.frames.push({t,section,shot,gameTime:lab.game.time,chapter:lab.game.i})
        await window.bridgeFrame(t,document.querySelector('#world').toDataURL('image/jpeg',.95))
        if(detail&&shot!=null){
          const g=lab.game,a=g.mobs.find(m=>m.kind==='guarda'&&m.id===100)
          if(!a)return
          const y=g.field.height(a.x,a.z)
          inspection.position.set(a.x+2.55,y+1.37,a.z-1.9)
          inspection.lookAt(a.x,y+.83,a.z)
          inspection.fov=45
          inspection.aspect=v.cam.aspect
          inspection.updateProjectionMatrix()
          v.gl.render(v.scene,inspection)
          await window.bridgeFrame('close-'+String(t).padStart(4,'0'),document.querySelector('#world').toDataURL('image/jpeg',.95))
        }
      }
    }
    return info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown'
  },{continuous,detail})
  if(native)assert.ok(/Direct3D11/i.test(renderer)&&!/SwiftShader|Microsoft Basic|WARP/i.test(renderer),renderer)
  console.log(renderer)
  if(cadence){
    const {installClockTrace}=await import('../../../tools/body-campaign/clock-trace.mjs')
    await page.evaluate(installClockTrace,{cadence,castOnly:process.env.CAST_ONLY==='1'})
  }
  await snap('01-real-selva')
  async function drive(goal,bridge=false,third=false){
    const result=await page.evaluate(async({goal,bridge,third,record})=>{
      const g=lab.game,v=lab.view,b=v.campaignBridge,p=g.p,proof=window.proof,dt=1/60
      lab.settings.third=third
      let tick=0,frames=[]
      for(;tick<5000&&g.mode==='play'&&!b.committed;tick++){
        if(g.dizimoPilot?.receipt)throw Error('Dízimo physics must not run during the bridge')
        const progress=b.progress
        if(bridge&&progress>=goal&&(goal!==62||g.alive.length===0))break
        if(!bridge&&b.active)break
        b.update()
        if(tick%12===0)await Promise.resolve()
        const enemy=bridge?g.alive.filter(m=>Math.hypot(m.x-p.x,m.z-p.z)<20).sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]:null
        const globalZ=p.z+b.origin
        let target
        if(!bridge)target={x:Math.abs(p.x)<2?0:p.x*.7,z:p.z>21?18:p.z>8?2:p.z>0?-5:-49}
        else if(globalZ>-72)target={x:0,z:-72-b.origin}
        else if(globalZ<b.route.stations.at(-1).point.z)target={x:0,z:43}
        else {const point=b.route.stationAt(progress+2).point;target={x:point.x,z:point.z-b.origin}}
        if(enemy)target=enemy
        const d=Math.hypot(target.x-p.x,target.z-p.z),wanted=Math.atan2(target.x-p.x,p.z-target.z)
        const delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
        const guard=!!enemy&&enemy.wind>0&&d<4&&p.swing<=0
        const before={x:p.x,z:globalZ,origin:b.origin}, camera=v.cam.position.clone();camera.z+=b.origin
        g.tick(dt,{look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65&&(!enemy||d>1.9)?1:0,run:!enemy,primary:!!enemy&&d<2.8&&Math.abs(delta)<.55&&!guard,secondary:guard})
        b.update()
        if(before.origin!==b.origin){const after=v.cam.position.clone();after.z+=b.origin;proof.cam=Math.max(proof.cam,after.distanceTo(camera));if(!proof.trace)v.draw(dt,null)}
        proof.step=Math.max(proof.step,Math.hypot(p.x-before.x,p.z+b.origin-before.z))
        if(proof.record)await proof.record(bridge?'ponte':'selva')
        else if(record&&b.progress>=68&&b.progress<=92){
          if(tick%12===0){v.draw(dt*12,null);frames.push(document.querySelector('#world').toDataURL('image/png'))}
        }else if(tick%120===0){v.draw(.1,null);proof.loading||=!document.querySelector('#loading').hidden}
      }
      if(!proof.trace)v.draw(dt,null)
      return {tick,progress:b.progress,origin:b.origin,pos:[p.x,p.z],hp:p.hp,active:b.active,committed:b.committed,chapter:g.i,kills:g.data.kills,assists:g.data.assists,alive:g.alive.length,checkpoint:b.checkpoint,events:b.events,sameActor:g.p===proof.actor,sameCamera:v.cam===proof.camera,sameGame:g===proof.game,step:proof.step,cam:proof.cam,loading:proof.loading,frames}
    },{goal,bridge,third,record:!!seamDir&&goal===92})
    if(result.frames.length){for(const [i,frame] of result.frames.entries())writeFileSync(join(seamDir,String(i).padStart(3,'0')+'.png'),Buffer.from(frame.split(',')[1],'base64'));console.log('Native seam frames',result.frames.length)}
    delete result.frames;console.log(result)
    routeReceipts.push({goal,bridge,...result});if(out)writeFileSync(join(out,'route-receipts.json'),JSON.stringify(routeReceipts,null,2))
    assert.ok(result.hp>0);assert.ok(result.step<.42);assert.ok(result.cam<1e-5,'camera origin must not jump');assert.ok(result.sameActor&&result.sameCamera&&result.sameGame&&!result.loading)
    return result
  }
  const entered=await drive(0)
  assert.ok(entered.active,'walking through the actual exit should start the real connection without E')
  assert.ok(entered.pos[1]<=-43 && entered.pos[1]>-45)
  await snap('02-exit')
  await drive(20,true)
  await snap('03-bridge')
  await drive(62,true,true)
  await snap('04-combat-third')
  await drive(92,true)
  await snap('05-fog-seam')
  const arrived=await drive(999,true,true)
  assert.equal(arrived.chapter,1);assert.equal(arrived.committed,true)
  assert.ok(arrived.kills+arrived.assists>=3)
  await snap('06-aqueronte')
  // The original bridge fixture just proved the same Game, camera and
  // actor crossed the real connection. The pilot cannot own a bridge mob.
  const after=await page.evaluate(async({wallRadius,ordinary,frames,rosterIntact,withdraw,delay})=>{
    const g=lab.game,v=lab.view,p=g.p,dt=1/60
    if(!g.character?.surfaces||g.connection?.active||g.i!==1)throw Error('Destination authority unavailable')
    if(ordinary&&(!g.guardProtection||!g.dizimoPilot||g.dizimoBodyEnabled||g.data.free))throw Error('Missing normal campaign protection after crossing')
    let a
    const nativeVelocity={x:0,y:0,z:0}
   const witness={boneNames:['Humano','root','pelvis','spine_01','spine_02','spine_03','neck_01','Head','clavicle_l','upperarm_l','lowerarm_l','hand_l','middle_01_l','clavicle_r','upperarm_r','lowerarm_r','hand_r','middle_01_r','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r'],reference:[],acquisition:null,hostAnchor:null}
   if(g.dizimoPilot){
     const takePush=g.dizimoPilot.takePush.bind(g.dizimoPilot),advance=g.dizimoPilot.step.bind(g.dizimoPilot)
     let pending=null,wrappedSlot=null,sampling=false
     // Read the receipt only after the shared world publishes all slots.
     let readPublished
     const publish=g.dizimoPilot.after.bind(g.dizimoPilot)
     g.dizimoPilot.after=(...args)=>{
       const result=publish(...args)
       readPublished?.()
       readPublished=null
       return result
     }
     const snapshot=(slot,reference=false)=>{
       const rig=slot.run.articulated.rig
       // Read actual world matrix as already sampled by the native owner.
       // Do not call an updater or alter the rig. For the reference-only
       // observation, derive the exact subsequent authored toe bind copies.
       const joints=witness.boneNames.map((name,i)=>{
         const b=i===0?rig.root:rig.bones[name],q=b.quaternion.clone()
         if(reference&&name.startsWith('ball_')){
           const foot=rig.bones[name.replace('ball','foot')],bind=b=>rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(b)]
           const local=bind(foot).clone().multiply(bind(b).clone().invert())
           q.setFromRotationMatrix(local.extractRotation(local))
         }
         return [...b.position.toArray(),...q.toArray()]
       })
       return {parent:rig.root.parent.matrixWorld.toArray(),joints,sampleClock:slot.run.articulated.poseClock}
     }
     const describeAsset=slot=>{
       const source=slot.run.articulated.source,{points,indices}=source
       let signedVolume=0
       for(let i=0;i<indices.length;i+=3){const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3
         signedVolume+=(points[a]*(points[b+1]*points[c+2]-points[b+2]*points[c+1])+points[a+1]*(points[b+2]*points[c]-points[b]*points[c+2])+points[a+2]*(points[b]*points[c+1]-points[b+1]*points[c]))/6}
       return {vertices:points.length/3,triangles:indices.length/3,signedVolume,meshVertices:slot.run.articulated.mesh.geometry.attributes.position.count}
     }
     witness.requests=[]
     g.dizimoPilot.takePush=(actor)=>{
       const push=actor===a&&actor.push?{...actor.push}:null,before=g.dizimoPilot.receipt
       const result=takePush(actor)
       if(push)witness.requests.push({time:g.time,hp:a.hp,wind:a.wind,swing:a.swing,pulling:a.pulling,
         grounded:a.grounded,impact:!!push.impact,depth:g.field.depth(a.x,a.z),accepted:result,
         owner:before?.owner,planted:before?.contactRows?.filter(c=>c.planted).map(c=>c.id)})
       if(actor===a&&result&&push&&!witness.acquisition){
         const length=Math.hypot(push.x,push.z),ns=Math.min(180,length/(push.duration??.32)*before.mass)
         pending={at:g.time,push,impulse:{x:ns*push.x/length,y:0,z:ns*push.z/length}}
       }
       return result
     }
     g.dizimoPilot.step=(actor,dx,dz,dt)=>{
       const selected=actor.kind==='guarda'&&actor.id===100,slot=selected?v.cast.pool.get(actor):null,before=g.dizimoPilot.receipt
       if(selected&&!witness.hostAnchor)witness.hostAnchor={x:actor.x,z:actor.z,time:g.time}
       if(slot?.run.articulated&&slot!==wrappedSlot){
         const original=slot.run.articulated.sampleFixed.bind(slot.run.articulated)
         slot.run.articulated.sampleFixed=(...args)=>{const result=original(...args);if(sampling&&witness.reference.length<40)witness.reference.push({time:g.time,...snapshot(slot,true)});return result}
         wrappedSlot=slot
       }
       const prior=selected&&pending&&slot&&!witness.acquisition?{...pending,time:g.time,actor:{x:a.x,z:a.z,y:a.y,support:a.support,yaw:a.yaw,moving:a.moving},velocity:{...nativeVelocity},pose:snapshot(slot),asset:describeAsset(slot),prior:before,obstacles:g.obstacles.map(o=>({x:o.x,z:o.z,height:o.stepHeight||o.h||1.2,r:o.r})),waterSwell:g.climate.state.swell}:null
       sampling=selected&&!!(prior||witness.acquisition)
       const result=advance(actor,dx,dz,dt)
       sampling=false
       if(prior)readPublished=()=>{
       const after=g.dizimoPilot.receipt
       if(prior&&after?.owner==='rapier'&&after.impacts>(before?.impacts??0)){
         witness.acquisition={...prior,after,poseAfter:snapshot(slot),dt,dx,dz};pending=null
       }else if(prior){pending=null;witness.reference=[]}
       }
       return result
     }
   }
    const activation=[]
    const observeActivation=()=>{const r=g.dizimoPilot?.receipt;if(r?.id===100&&r.poseClock&&activation.length<8&&activation.at(-1)?.ticks!==r.ticks)activation.push({time:g.time,ticks:r.ticks,poseClock:r.poseClock,owner:r.owner,x:r.x,z:r.z})}
    for(let i=0;i<600&&!a;i++){
      g.tick(dt,{})
      observeActivation();a=g.mobs.find(m=>m.kind==='guarda'&&m.id===100)
      if(proof.record)await proof.record('aqueronte')
      else if(i%60===0)v.draw(dt,null)
    }
    if(!a)throw Error('Designated first Aqueronte guard did not spawn')
    const roster=g.mobs.map(m=>[m.id,m.kind]),kcc=new Map(),adoption=new Map()
    const step=g.character.step.bind(g.character),probe=g.character.probeAdoption.bind(g.character)
    g.character.step=(body,dt,input)=>{const selected=body.kind==='guarda'&&body.id===a.id,x=body.x,z=body.z;if(selected){const t=Math.round(g.time*60);kcc.set(t,(kcc.get(t)||0)+1)}const result=step(body,dt,input);if(selected)Object.assign(nativeVelocity,{x:(body.x-x)/dt,y:body.vy??0,z:(body.z-z)/dt});return result}
    g.character.probeAdoption=(body,dt,input)=>{
      const selected=body.kind==='guarda'&&body.id===a.id,t=Math.round(g.time*60)
      const before=selected?JSON.stringify(body):null,hpAtProbe=a.hp,result=probe(body,dt,input)
      if(selected){
        const old=adoption.get(t)??{attempts:0,accepted:0,unchanged:true}
        adoption.set(t,{attempts:old.attempts+1,accepted:old.accepted+Number(!!result),hpAtProbe,
          unchanged:old.unchanged&&before===JSON.stringify(body)})
      }
      return result
    }
    // After the real arrival and encounter spawn, isolate the selected guard
    // without repositioning it or changing HP; the paid Brasa is normal gameplay.
    if(!rosterIntact){g.mobs=g.mobs.filter(m=>m===a);g.friends=[];g.shots=[];g.warnings=[]}
    if(!g.equip('fire'))throw Error('Brasa must be available in chapter II')
    // Sight uses 6cm in Game.canSee; the actual friendly projectile uses
    // the authored 9cm wall-disc sweep. Approach by normal movement until
    // the wider actual segment (plus a small observer clearance) is clear.
    // The extra 5cm is only a fixture route choice, never a gameplay change.
    const clearRadius=wallRadius+.05,approach=[],preCast=[]
    const clearance=(from,to)=>{
      const dx=to.x-from.x,dz=to.z-from.z,den=dx*dx+dz*dz||1
      let nearest=Infinity
      for(const o of g.obstacles){const t=Math.max(0,Math.min(1,((o.x-from.x)*dx+(o.z-from.z)*dz)/den));nearest=Math.min(nearest,Math.hypot(from.x+dx*t-o.x,from.z+dz*t-o.z)-o.r)}
      return nearest
    }
    let firstClear=null
    for(let i=0;i<1200;i++){
      const d=Math.hypot(a.x-p.x,a.z-p.z),wanted=Math.atan2(a.x-p.x,p.z-a.z),dy=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw)),pitch=Math.atan2(g.eye(a)-g.eye(p),d),dp=pitch-p.pitch
      const clear=!g.obstructed(p,a,clearRadius),depth=g.field.depth(a.x,a.z)
      preCast.push({i,time:g.time,patrol:lab.readPatrol(a)?.intent?.kind,moving:a.moving,x:a.x,z:a.z})
      if(i%30===0)approach.push({i,time:g.time,player:[p.x,p.z],target:[a.x,a.z],d,clearance:clearance(p,a),clear,dy,dp,depth})
      if(d<7&&d>2&&g.canSee(p,a)&&clear&&depth<=.08&&Math.abs(dy)<.025&&Math.abs(dp)<.025&&p.wait<=0&&a.wind<=0&&a.swing<=0){
        firstClear??=i
        if(i>=firstClear+delay)break
      }
      const side=Math.cos(p.yaw),forward=Math.sin(p.yaw)
      const l=clearance({x:p.x-side*.65,z:p.z-forward*.65},a),r=clearance({x:p.x+side*.65,z:p.z+forward*.65},a)
      const strafe=!clear&&Math.abs(dy)<.65?(r>=l?.7:-.7):0
      g.tick(dt,{look:Math.max(-1,Math.min(1,dy/(dt*2.15))),tilt:Math.max(-1,Math.min(1,dp/(dt*1.5))),x:strafe,z:Math.abs(dy)<.65&&d>6?1:d<2.5?-1:0,run:d>8})
      observeActivation()
      if(proof.record)await proof.record('aproximacao')
      else if(i%120===0)v.draw(dt,null)
      if(g.mode!=='play')throw Error('Player left play before real cast')
    }
    const initialHp=a.hp,beforeMana=p.mana,base=g.book.current('fire')
    const distance=Math.hypot(a.x-p.x,a.z-p.z),desired=Math.atan2(a.x-p.x,p.z-a.z),aimError=Math.atan2(Math.sin(desired-p.yaw),Math.cos(desired-p.yaw)),pitchError=Math.atan2(g.eye(a)-g.eye(p),distance)-p.pitch
    const castWitness={firstClear,delay,actualDelay:firstClear==null?null:Math.round((g.time-approach[0].time)*60)-firstClear,time:g.time,player:[p.x,p.z],target:[a.x,a.z],distance,aimError,pitchError,canSee:g.canSee(p,a),actualSweepClear:!g.obstructed(p,a,wallRadius),observerClear:!g.obstructed(p,a,clearRadius),clearance:clearance(p,a),wait:p.wait,wind:a.wind,swing:a.swing,moving:a.moving,depth:g.field.depth(a.x,a.z),selectedAim:g.aim(38,.135,true)?.id}
    if(!(distance<7&&distance>2&&castWitness.canSee&&castWitness.actualSweepClear&&castWitness.observerClear&&castWitness.depth<=.08&&Math.abs(aimError)<.025&&Math.abs(pitchError)<.025&&p.wait<=0&&a.wind<=0&&a.swing<=0&&castWitness.selectedAim===a.id))throw Error('Campaign approach did not reach actual clear native cast conditions '+JSON.stringify({castWitness,approach}))
    // Native input above aligned view and moved player. No teleport,
    // assignment of aim or target state, and no altered projectile rules.
    const launches=[],terminals=[],flight=[]
    const previousEvent=g.onProjectileEvent,originalShoot=g.shoot.bind(g)
    let observedShot
    const describe=(m)=>m?{id:m.id??null,kind:m.kind??null,x:m.x,z:m.z,y:m.y,support:m.support,eye:g.eye(m),ground:g.field.height(m.x,m.z),radius:m.r,hp:m.hp,moving:m.moving}:null
    const sampleShot=(b)=>({x:b.x,y:b.y,z:b.z,vx:b.vx,vy:b.vy,vz:b.vz,life:b.life,ground:g.field.height(b.x,b.z),target:describe(a)})
    g.onProjectileEvent=(e)=>{
      previousEvent?.(e)
      if(e.projectile===observedShot)terminals.push({time:g.time,type:e.type,reason:e.reason,point:e.point,projectileId:e.projectileId,contactId:e.contactId,group:e.group,targetId:e.target?.id??null,obstacle:e.group==='wall'&&e.target?{x:e.target.x,z:e.target.z,r:e.target.r,height:e.target.h??e.target.stepHeight}:null,shot:sampleShot(e.projectile)})
    }
    g.shoot=(from,to,...args)=>{
      const result=originalShoot(from,to,...args)
      if(from===p&&args[0]==='fire'){
        observedShot=g.shots.at(-1)
        launches.push({time:g.time,aim:g.effectiveAim(),requestedTarget:describe(to),selectedTarget:describe(a),player:describe(p),shot:sampleShot(observedShot)})
      }
      return result
    }
    const previousShots=g.shots.length
    g.action('primary')
    g.shoot=originalShoot
    if(observedShot)flight.push({tick:-1,...sampleShot(observedShot)})
    const paid={cost:beforeMana-p.mana,expected:base.cost,damage:base.damage,projectiles:g.shots.length-previousShots,cooldown:g.book.remaining('fire',g.time),castWitness}
    const samples=[],cameras=[],friends=g.friends.length
    if(frames||proof.record)lab.settings.third=false
    const slot=v.cast.pool.get(a)
    for(let i=0;i<1020;i++){
      // Keep allies and targets intact. Only the player retreats via movement input.
      g.tick(dt,withdraw&&i>=36&&i<180?{z:-1,run:true}:{})
      observeActivation();const r=g.dizimoPilot?.receipt
      if(observedShot&&g.shots.includes(observedShot))flight.push({tick:i,...sampleShot(observedShot)})
      const tick=Math.round(g.time*60)
      if(i<36)(witness.entry??=[]).push({i,tick,hp:a.hp,wind:a.wind,swing:a.swing,pulling:a.pulling,
        grounded:a.grounded,push:!!a.push,impact:!!a.push?.impact,owner:r?.owner,joints:r?.joints})
      samples.push({tick:i,time:g.time,patrol:lab.readPatrol(a)?.intent?.kind,player:[p.x,p.z],swell:g.climate.state.swell,hp:a.hp,receipt:r&&{...r},pos:[a.x,a.z],moving:a.moving,depth:g.field.depth(a.x,a.z),kcc:kcc.get(tick)||0,adoption:adoption.get(tick)??{attempts:0,accepted:0,unchanged:true},sameSlot:!slot||slot===v.cast.pool.get(a)})
      if(proof.record)await proof.record('guarda',i)
      else if(i<frames&&i%4===0){
        v.draw(dt*4,null)
        const gl=v.display.gl.getContext()
        if(gl.getError()||gl.isContextLost())throw Error('Lost renderer')
        cameras.push([i,...v.cam.position.toArray(),...v.cam.quaternion.toArray(),v.cam.fov])
        await window.bridgeFrame(i,document.querySelector('#world').toDataURL('image/jpeg',.97))
      }else if(i%120===0)v.draw(dt,null)
    }
    if(!proof.trace)v.draw(dt,null)
    g.onProjectileEvent=previousEvent
    return {film:proof.frames,preCast,resources:g.dizimoPilot.stats,cameras,ordinary,rosterIntact,withdraw,friends,roster,activation,selected:a.id,initialHp,paid,approach,witness,projectile:{launches,terminals,flight},samples,final: g.dizimoPilot?.receipt,chapter:g.i,physicalBrasa:g.physicalBrasa}
  },{wallRadius,ordinary,frames,delay,rosterIntact:!!process.env.FULL_ROSTER,withdraw:process.env.FULL_ROSTER==='withdraw'})
  after.renderer=renderer
  if(cadence){
    const result=await page.evaluate(()=>proof.flush())
    writeFileSync(join(out,'clock.json'),JSON.stringify(result))
  }
  if(out&&process.env.TRACE_LOADS)await (await import('../../../tools/body-campaign/watch.mjs')).saveLoads(page,out)
  if(out)writeFileSync(join(out,'07-dizimo-body.json'),JSON.stringify(after,null,2))
  assert.equal(after.selected,100)
  assert.equal(after.paid.castWitness.actualDelay,delay)
  if(continuous){
    assert.ok(after.film.every((row,i)=>row.t===i*4))
    assert.ok(after.film.at(-1).shot>=1016)
  }
  assert.ok(after.activation.length>0,'actual campaign pose clock activation witness')
  assert.ok(after.activation.every(r=>Math.abs(r.poseClock.after-r.poseClock.before-1/60)<1e-10&&Object.values(r.poseClock.loads).every(n=>Number.isFinite(n)&&n>=0&&n<=1)))
  assert.ok(after.samples.every(s=>!s.receipt?.poseClock||Math.abs(s.receipt.poseClock.after-s.receipt.poseClock.before-1/60)<1e-10))
  assert.equal(after.chapter,1)
  assert.equal(after.physicalBrasa,false)
  assert.equal(after.paid.cost,after.paid.expected)
  assert.equal(after.paid.projectiles,1)
  assert.equal(after.projectile.launches.length,1,'actual paid launch observed through original shoot')
  assert.equal(after.projectile.terminals.length,1,'actual terminal receipt observed through original runtime')
  console.log('campaign projectile witness',JSON.stringify({launches:after.projectile.launches,terminals:after.projectile.terminals,samples:after.projectile.flight.length}))
  if(after.rosterIntact){
    assert.ok(after.friends>0)
    const acquired=after.samples.find(s=>s.receipt?.joints)
    assert.ok(acquired,'no physical acquisition after projectile terminal '+JSON.stringify(after.witness.requests.slice(0,2)))
    // Allies may hit in the same tick before Brasa. Charge its damage to
    // the target observed by the projectile's own terminal event.
    const terminal=after.projectile.terminals[0]
    assert.equal(terminal.reason,'actor')
    assert.equal(terminal.targetId,after.selected)
    const hit=after.samples.find(s=>s.time===terminal.time)
    assert.equal(hit.hp,terminal.shot.target.hp-after.paid.damage)
    assert.ok(acquired.tick>hit.tick&&acquired.hp>0&&acquired.hp<=hit.hp)
    if(delay===19){
      const request=after.witness.requests[0],entry=after.witness.entry[acquired.tick]
      assert.ok(request.wind>0&&request.accepted&&request.planted.length)
      assert.equal(acquired.tick,hit.tick+1)
      assert.ok(!entry.wind&&!entry.push&&entry.swing<=0&&entry.joints===14)
    }
    console.log('HP changes',after.samples.filter((s,i)=>s.hp!==after.samples[i-1]?.hp).map(s=>[s.tick,s.hp]))
    if(after.withdraw)assert.ok(after.samples.at(-1).hp>0,'survival required to claim recovery')
  }else assert.equal(after.samples.at(-1).hp,after.initialHp-after.paid.damage)
  const lethal=ordinary&&after.rosterIntact&&!after.withdraw
  // Only a despawned corpse may have lost the presentation slot.
  assert.ok(after.samples.every(s=>s.sameSlot||(lethal&&s.hp===0&&!s.receipt)))
  assert.ok(after.samples.some(s=>s.receipt?.id===100&&s.receipt.owner==='rapier'&&s.receipt.joints===14))
  assert.ok(after.witness.acquisition&&after.witness.hostAnchor&&after.witness.reference.length>0,'actual campaign rig acquisition witness')
  assert.ok(after.samples.every(s=>s.kcc+s.adoption.attempts<=1&&s.adoption.unchanged))
  assert.ok(after.samples.every(s=>s.receipt?.owner!=='rapier'||s.kcc===0))
  const returned=after.samples.findIndex(s=>s.receipt?.id===100&&s.receipt.owner==='kcc'&&s.receipt.returns===1&&s.receipt.joints===0&&s.adoption.accepted===1)
  const prior=ordinary&&process.env.CONTROL==='396'
  if(lethal){
    const death=after.samples.find(s=>s.hp===0)
    assert.ok(death?.receipt?.joints===14)
    assert.equal(returned,-1)
    assert.ok(after.samples.every(s=>s.adoption.accepted===0))
    assert.ok(!after.samples.at(-1).receipt?.joints)
    assert.equal(after.resources.segments+after.resources.joints,0)
  }else if(prior){
    assert.equal(returned,-1)
    assert.ok(Math.abs(after.final.peakRecoveryPenetration-.007411166)<1e-7)
    assert.equal(after.final.owner,'rapier')
  }else{
    assert.ok(returned>=0,'real campaign body must return via one accepted adoption')
    assert.equal(after.samples.reduce((n,r)=>n+r.adoption.accepted,0),1)
    assert.ok(after.samples.slice(returned+1).some(s=>s.receipt?.owner==='kcc'&&s.kcc===1&&s.moving>.1),'real campaign locomotion resumes')
    if(ordinary){
      // Only the historical acquisition must reproduce the seated jam.
      if(!delay)assert.ok(after.samples.some(s=>s.receipt?.control?.lead))
      if(after.withdraw)assert.ok(after.samples.some(s=>s.tick>returned&&s.kcc===1&&s.moving>.1&&s.patrol==='patrol'))
      assert.ok(after.samples[returned].receipt.peakRecoveryPenetration<=.004)
      assert.ok(after.samples.filter(s=>s.tick>returned&&s.kcc===1&&s.moving>.1).length>=120)
    }
    await snap('07-dizimo-body-recovered')
  }

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  console.log(lethal?'PASS lethal interruption without adoption':prior?'Reproduced #396 transfer stall':'PASS actual campaign crossing and exclusive Guarda Dízimo handoff')
}finally{await browser.close()}
