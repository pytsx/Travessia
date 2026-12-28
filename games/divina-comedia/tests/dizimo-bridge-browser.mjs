import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Real campaign checkpoint -> actual mission exit -> native bridge combat ->
// actual Aqueronte. This fixture starts from a legitimate completed Selva
// checkpoint; it does not claim to replay the Selva boss itself here.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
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
const snap=async name=>{if(out){const image=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(image.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}}
try{
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.bridgeFixtureFrozen)fn(t)})})
  console.log('open')
  await page.goto(pathToFileURL('dist/test-index.html').href+'?dizimo-body=1')
  await page.waitForFunction(()=>window.lab)
  assert.equal(new URL(page.url()).searchParams.get('dizimo-body'),'1')
  await page.evaluate(()=>{
    lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined
    void lab.begin({name:'Peregrino · ponte',free:false,chapter:0,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}})
  })
  try { await page.waitForFunction(()=>lab.view?.campaignBridge&&document.querySelector('#loading').hidden) } catch(error) {console.error('bridge startup',await page.evaluate(()=>({chapter:lab.game?.i,mode:lab.game?.mode,view:!!lab.view,bridge:!!lab.view?.campaignBridge,mouth:lab.game?.connectionMouth,loading:document.querySelector('#loading').hidden,panel:document.querySelector('#panel').textContent.slice(0,300)})).catch(()=>null),errors);throw error}
  await page.evaluate(()=>{lab.endFilm();window.bridgeFixtureFrozen=true;window.proof={actor:lab.game.p,camera:lab.view.cam,game:lab.game,step:0,cam:0,loading:false}})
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
        if(before.origin!==b.origin){const after=v.cam.position.clone();after.z+=b.origin;proof.cam=Math.max(proof.cam,after.distanceTo(camera));v.draw(dt,null)}
        proof.step=Math.max(proof.step,Math.hypot(p.x-before.x,p.z+b.origin-before.z))
        if(record&&b.progress>=68&&b.progress<=92){
          if(tick%12===0){v.draw(dt*12,null);frames.push(document.querySelector('#world').toDataURL('image/png'))}
        }else if(tick%120===0){v.draw(.1,null);proof.loading||=!document.querySelector('#loading').hidden}
      }
      v.draw(dt,null)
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
  const after=await page.evaluate(()=>{
    const g=lab.game,v=lab.view,p=g.p,dt=1/60
    if(!g.character?.surfaces||g.connection?.active||g.i!==1)throw Error('Destination authority unavailable')
    let a
    const activation=[]
    const observeActivation=()=>{const r=g.dizimoPilot?.receipt;if(r?.id===100&&r.poseClock&&activation.length<8&&activation.at(-1)?.ticks!==r.ticks)activation.push({time:g.time,ticks:r.ticks,poseClock:r.poseClock,owner:r.owner,x:r.x,z:r.z})}
    for(let i=0;i<600&&!a;i++){
      g.tick(dt,{})
      observeActivation();a=g.mobs.find(m=>m.kind==='guarda'&&m.id===100)
      if(i%60===0)v.draw(dt,null)
    }
    if(!a)throw Error('Designated first Aqueronte guard did not spawn')
    const roster=g.mobs.map(m=>[m.id,m.kind]),kcc=new Map(),adoption=new Map()
    const step=g.character.step.bind(g.character),probe=g.character.probeAdoption.bind(g.character)
    g.character.step=(body,dt,input)=>{if(body.kind==='guarda'&&body.id===a.id){const t=Math.round(g.time*60);kcc.set(t,(kcc.get(t)||0)+1)}return step(body,dt,input)}
    g.character.probeAdoption=(body,dt,input)=>{const selected=body.kind==='guarda'&&body.id===a.id,t=Math.round(g.time*60),before=selected?JSON.stringify(body):null,result=probe(body,dt,input);if(selected){const old=adoption.get(t)??{attempts:0,accepted:0,unchanged:true};adoption.set(t,{attempts:old.attempts+1,accepted:old.accepted+Number(!!result),unchanged:old.unchanged&&before===JSON.stringify(body)})}return result}
    // After the real arrival and encounter spawn, isolate the selected guard
    // without repositioning it or changing HP; the paid Brasa is normal gameplay.
    g.mobs=g.mobs.filter(m=>m===a);g.friends=[];g.shots=[];g.warnings=[]
    if(!g.equip('fire'))throw Error('Brasa must be available in chapter II')
    for(let i=0;i<900;i++){
      const d=Math.hypot(a.x-p.x,a.z-p.z),wanted=Math.atan2(a.x-p.x,p.z-a.z),dy=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
      if(d<7&&d>2&&g.canSee(p,a)&&Math.abs(dy)<.08&&p.wait<=0&&a.wind<=0&&a.swing<=0)break
      g.tick(dt,{look:Math.max(-1,Math.min(1,dy/(dt*2.15))),z:Math.abs(dy)<.65&&d>6?1:d<2?-1:0,run:d>8})
      observeActivation()
      if(i%120===0)v.draw(dt,null)
      if(g.mode!=='play')throw Error('Player left play before real cast')
    }
    const initialHp=a.hp,beforeMana=p.mana,base=g.book.current('fire')
    const distance=Math.hypot(a.x-p.x,a.z-p.z),desired=Math.atan2(a.x-p.x,p.z-a.z),aimError=Math.atan2(Math.sin(desired-p.yaw),Math.cos(desired-p.yaw))
    const castWitness={time:g.time,player:[p.x,p.z],target:[a.x,a.z],distance,aimError,canSee:g.canSee(p,a),wait:p.wait,wind:a.wind,swing:a.swing,moving:a.moving,depth:g.field.depth(a.x,a.z)}
    if(!(distance<7&&distance>2&&castWitness.canSee&&Math.abs(aimError)<.08&&p.wait<=0&&a.wind<=0&&a.swing<=0))throw Error('Campaign approach did not reach actual cast conditions '+JSON.stringify(castWitness))
    // Same exact observer aiming as the direct Brasa proof, no change in
    // actor position, weapon, target collision, projectile speed or clock.
    p.yaw=desired;p.pitch=Math.atan2(g.eye(a)-g.eye(p),distance)
    const previousShots=g.shots.length
    g.action('primary')
    const paid={cost:beforeMana-p.mana,expected:base.cost,damage:base.damage,projectiles:g.shots.length-previousShots,cooldown:g.book.remaining('fire',g.time),castWitness}
    const samples=[]
    const slot=v.cast.pool.get(a)
    for(let i=0;i<1020;i++){
      g.tick(dt,{})
      observeActivation();const r=g.dizimoPilot?.receipt
      const tick=Math.round(g.time*60)
      samples.push({tick:i,hp:a.hp,receipt:r&&{...r},pos:[a.x,a.z],moving:a.moving,depth:g.field.depth(a.x,a.z),kcc:kcc.get(tick)||0,adoption:adoption.get(tick)??{attempts:0,accepted:0,unchanged:true},sameSlot:!slot||slot===v.cast.pool.get(a)})
      if(i%120===0)v.draw(dt,null)
    }
    v.draw(dt,null)
    return {roster,activation,selected:a.id,initialHp,paid,samples,final: g.dizimoPilot?.receipt,chapter:g.i,physicalBrasa:g.physicalBrasa}
  })
  if(out)writeFileSync(join(out,'07-dizimo-body.json'),JSON.stringify(after,null,2))
  assert.equal(after.selected,100)
  assert.ok(after.activation.length>0,'actual campaign pose clock activation witness')
  assert.ok(after.activation.every(r=>Math.abs(r.poseClock.after-r.poseClock.before-1/60)<1e-10&&Object.values(r.poseClock.loads).every(n=>Number.isFinite(n)&&n>=0&&n<=1)))
  assert.ok(after.samples.every(s=>!s.receipt?.poseClock||Math.abs(s.receipt.poseClock.after-s.receipt.poseClock.before-1/60)<1e-10))
  assert.equal(after.chapter,1)
  assert.equal(after.physicalBrasa,false)
  assert.equal(after.paid.cost,after.paid.expected)
  assert.equal(after.paid.projectiles,1)
  assert.equal(after.samples.at(-1).hp,after.initialHp-after.paid.damage)
  assert.ok(after.samples.every(s=>s.sameSlot))
  assert.ok(after.samples.some(s=>s.receipt?.id===100&&s.receipt.owner==='rapier'&&s.receipt.joints===14))
  assert.ok(after.samples.every(s=>s.kcc+s.adoption.attempts<=1&&s.adoption.unchanged))
  assert.ok(after.samples.every(s=>s.receipt?.owner!=='rapier'||s.kcc===0))
  const returned=after.samples.findIndex(s=>s.receipt?.id===100&&s.receipt.owner==='kcc'&&s.receipt.returns===1&&s.receipt.joints===0&&s.adoption.accepted===1)
  assert.ok(returned>=0,'real campaign body must return via one accepted adoption')
  assert.ok(after.samples.slice(returned+1).some(s=>s.receipt?.owner==='kcc'&&s.moving>.1),'real campaign locomotion resumes')
  await snap('07-dizimo-body-recovered')

  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  console.log('PASS actual campaign crossing and exclusive Guarda Dízimo handoff')
}finally{await browser.close()}
