import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync,readFileSync } from 'node:fs'
import { resolve,join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { launchNativeAudioBrowser,newNativeAudioPage } from '../native-browser-audio.mjs'
import { fresh } from '../../games/divina-comedia/src/memoria.js'
import {watch,saveLoads} from './watch.mjs'
const dir=resolve(process.env.OUT??'dist/scout')
mkdirSync(dir,{recursive:true})
const dual=process.env.DUAL_CAMERA==='1'
const close=process.env.CLOSE_CAMERA==='1'||dual
const sampleCast=process.env.CAST_ONLY==='1'&&process.env.METRICS_ONLY==='1'
if(sampleCast&&close)throw Error('Select inspection film or Cast sampling')
const native=process.env.BODY_GPU==='native'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle',...(native?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--disable-dev-shm-usage']})
try{
  const [seed,x,z,prep,frames]=process.argv.slice(2).map(Number)
  const story=!process.env.FREE
  const data=seed=>({...fresh('Dízimo · corpo',!story),chapter:1,seeds:{1:seed}})
  const page=await newNativeAudioPage(browser,{viewport:close?{width:800,height:500}:{width:1152,height:728},offline:true})
  page.setDefaultTimeout(150000)
  await watch(page)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=cb=>raf(t=>{
    if(!window.dizimoFrozen){cb(t)
      if(window.lab?.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading')?.hidden)window.dizimoFrozen=true
    }
   })
  })
  await page.goto(pathToFileURL(resolve(process.env.HTML??'dist/test-index.html')).href)
  await page.waitForFunction(()=>window.lab,null,{polling:100})
  await page.getByRole('button',{name:'Opções',exact:true}).click()
  const option=page.locator('label').filter({hasText:'Corpo físico dos Dízimos'}).locator('input')
  assert.equal(await option.isChecked(),false,'clean campaign requires consent')
  await option.check()
  await page.screenshot({path:join(dir,'option.png')})
  await page.reload()
  await page.waitForFunction(()=>window.lab,null,{polling:100})
  assert.equal(await page.evaluate(()=>lab.settings.guardProtection),true)
  if(process.env.MOTOR){
    await page.getByRole('button',{name:'Opções',exact:true}).click()
    await page.setInputFiles('#motor-policy',process.env.MOTOR)
    await page.waitForFunction(()=>document.querySelector('#motor-policy').parentElement.textContent.includes('Neural v'))
    await page.getByRole('button',{name:'Voltar',exact:true}).last().click()
  }
  await page.evaluate(close=>{lab.settings.quality=close?0:1;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined},close)
  await page.evaluate(data=>void lab.begin(data),data(seed))
  if(story){
    await page.waitForFunction(()=>lab.film,null,{polling:100})
    await page.evaluate(()=>lab.endFilm())
  }
  await page.waitForFunction(()=>lab.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})

  await page.mouse.move(close?400:576,close?250:364)
  const setup=await page.evaluate(({x,z,prep})=>{
    window.dizimoFrozen=true
    const g=lab.game,p=g.p,v=lab.view
    let a
    for(let i=0;i<600;i++){
      a=g.mobs.find(m=>m.kind==='guarda'&&!m.boss)
      if(a)break
      g.tick(1/60,{})
    }
    if(!a)throw Error('No native guard in this chapter')
    const gl=v.display.gl.getContext()
    const renderer=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    const spawn=[a.x,a.z,a.yaw]
    const height=(x,z)=>g.field.height(x,z),h=.25
    const slope=Math.atan(Math.hypot(height(a.x+h,a.z)-height(a.x-h,a.z),height(a.x,a.z+h)-height(a.x,a.z-h))/(2*h))*180/Math.PI
    // Stage only the observer. Keep the entire chapter, patrols and enemies.
    Object.assign(p,{x:a.x+x,z:a.z+z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
    function aim(){
      p.yaw=Math.atan2(a.x-p.x,p.z-a.z)
      p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
    }
    aim();g.equip('fire');lab.settings.third=false;g.view.free=false
    g.view.yaw=g.view.pitch=0;v.follow.reset()
    const steps=new Map(),native=g.character.step.bind(g.character)
    g.character.step=(body,dt,input)=>{
      if(body.kind===a.kind&&body.id===a.id)steps.set(g.time,(steps.get(g.time)??0)+1)
      return native(body,dt,input)
    }
    for(let j=0;j<prep;j++)g.tick(1/60,{})
    aim()
    const mana=p.mana,hp=a.hp,roster=g.mobs.map(m=>[m.id,m.kind])
    const camera=[p.x,p.z,p.yaw,p.pitch]
    if(!g.canSee(p,a))throw Error('No direct line of sight')
    window.beforeMana=mana
    window.proof={a,steps,rows:[],shots:[]}
    return {renderer,id:a.id,spawn,slope,hp,roster,camera,free:g.data.free,preview:g.dizimoBodyEnabled,
      pilot:!!g.dizimoPilot,chapter:g.i,seed:g.seed}
  },{x,z,prep})
  if(native)assert.ok(/Direct3D11/i.test(setup.renderer)&&!/SwiftShader|Microsoft Basic|WARP/i.test(setup.renderer))
  // Press the normal canvas control. Don't inject a projectile or a paid outcome.
  await page.mouse.down()
  await page.mouse.up()
  setup.paid=await page.evaluate(()=>beforeMana-lab.game.p.mana)
  console.log(JSON.stringify(setup))
  assert.ok(!setup.preview&&setup.pilot&&setup.paid===12&&setup.free===!story)
  if(process.env.MOTOR)assert.deepEqual(await page.evaluate(()=>lab.game.motorPolicy),JSON.parse(readFileSync(process.env.MOTOR)))
  const stride=frames?Number(process.env.STRIDE??4):30
  for(let t=0;t<Number(process.env.TICKS??750);t+=stride){
    const shot=await page.evaluate(({t,stride,frames,withdraw,again,detail,close,dual,sampleCast,metricsOnly})=>{
      const g=lab.game,v=lab.view,{a,steps,rows}=window.proof
      for(let j=t;j<t+stride;j++){
        if(again&&j===36){
          const mana=g.p.mana,before=g.shots.length
          g.action('primary')
          proof.shots.push({j,cost:mana-g.p.mana,created:g.shots.length-before})
        }
        const move=withdraw==='back'?{z:-1,run:true}:{x:1,z:0,run:true}
        g.tick(1/60,withdraw&&j>=(again?66:30)&&j<240?move:{})
        const r=g.dizimoPilot.receipts.find(r=>r.id===a.id)
        if(!r){
          // Keep the tick after a despawn. Report the absence explicitly,
          // without repeating the dead actor's last pose or joint count.
          rows.push({j,hp:a.hp,kcc:steps.get(g.time)??0,position:[null,null],
            present:g.mobs.includes(a),missingReceipt:true})
          continue
        }
        rows.push({j,patrol:lab.readPatrol(a)?.intent?.kind,player:[g.p.x,g.p.z],hp:a.hp,kcc:steps.get(g.time)??0,position:[a.x,a.z],yaw:a.yaw,
          moving:a.moving,depth:g.field.depth(a.x,a.z),relative:Math.acos(Math.cos(a.yaw-g.p.yaw))*180/Math.PI,
          owner:r.owner,phase:r.phase,stage:r.control?.stage,margin:r.margin,plan:r.armPlan,
          soles:r.soles,deepest:r.deepest,pressureY:r.pressureY,braced:r.braced,pen:r.penetration,rise:r.peakRecoveryPenetration,hosts:r.hosts,
          strideScale:r.strideScale,motor:r.motor,active:r.armActive,impacts:r.impacts,returns:r.returns,joints:r.joints})
      }
      if(sampleCast&&frames&&t<frames){
        v.cast.draw(g.time,v.cam,true,-1,0)
        return
      }
      if(close&&frames&&t<frames){
        // Continuous inspection camera on the actual chapter scene. Keep
        // the simulation viewpoint, combat target and all other actors.
        const camera=proof.camera??=v.cam.clone(),y=g.field.height(a.x,a.z)
        camera.position.set(a.x+2.6,y+1.28,a.z-2.25)
        camera.lookAt(a.x,y+.81,a.z)
        camera.fov=41;camera.far=16;camera.updateProjectionMatrix();camera.updateMatrixWorld()
        const elapsed=stride/60
        if(dual){
          v.draw(elapsed,null)
          const screen=document.querySelector('#world')
          const normal=screen.toDataURL('image/jpeg',.95)
          v.gl.render(v.scene,camera)
          if(v.gl.getContext().getError()||v.gl.getContext().isContextLost())throw Error('dual camera context')
          return [normal,screen.toDataURL('image/jpeg',.95)]
        }
        v.age+=elapsed
        v.cast.draw(v.age,camera,true,-1,0)
        v.effects(elapsed)
        v.animateLevel(v.age,elapsed,camera,lab.settings.motion)
        v.gl.render(v.scene,camera)
        const gl=v.gl.getContext()
        if(gl.getError()||gl.isContextLost())throw Error('inspection camera context')
        return document.querySelector('#world').toDataURL('image/jpeg',.97)
      }
      if(frames&&t<frames){
        v.draw(stride/60,null)
        const gl=v.display.gl.getContext()
        if(gl.getError()||gl.isContextLost())throw Error('context')
        if(metricsOnly)return
        if(detail){
          // Independent view of this exact tick. Do not call Game.tick,
          // mutate the player camera, resample the pose or change LOD.
          const camera=proof.camera??=v.cam.clone(),y=g.field.height(a.x,a.z)
          camera.position.set(a.x+2.55,y+1.37,a.z-1.9)
          camera.lookAt(a.x,y+.83,a.z)
          camera.fov=45;camera.aspect=v.cam.aspect;camera.updateProjectionMatrix()
          v.gl.render(v.scene,camera)
          if(gl.getError()||gl.isContextLost())throw Error('camera context')
        }
        return document.querySelector('#world').toDataURL('image/jpeg',.97)
      }
    },{t,stride,frames,close,dual,sampleCast,withdraw:process.env.WITHDRAW,again:process.env.SECOND_HIT==='1',detail:process.env.DETAIL==='1',metricsOnly:process.env.METRICS_ONLY==='1'})
    if(dual&&shot){
      for(const [i,value] of shot.entries())writeFileSync(join(dir,(i?'close-':'normal-')+String(t).padStart(4,'0')+'.jpg'),Buffer.from(value.split(',')[1],'base64'))
    }else if(shot)writeFileSync(join(dir,String(t).padStart(4,'0')+'.jpg'),Buffer.from(shot.split(',')[1],'base64'))
  }
  const result=await page.evaluate(()=>{
    const g=lab.game
    const checkpoints=[]
    if(!g.data.free){
      g.save()
      for(const key of Object.keys(localStorage))if(localStorage.getItem(key)?.includes(g.data.name))checkpoints.push(key)
    }
    // Distance from the live host trajectory to the rim of the nearest
    // native step obstacle. Proximity alone never counts as a reaction.
    const steps=g.obstacles.filter(o=>o.stepHeight>0).map(({x,z,r,stepHeight})=>{
      let clearance=Infinity,tick
      for(const {j,joints,position:[px,pz]} of proof.rows)if(joints){
        const gap=Math.hypot(x-px,z-pz)-r
        if(gap<clearance){clearance=gap;tick=j}
      }
      return {x,z,r,stepHeight,clearance,tick}
    }).sort((a,b)=>a.clearance-b.clearance)
    return {additionalShots:proof.shots,checkpoints,nearestStep:steps[0],rows:proof.rows,stats:g.dizimoPilot.stats,mode:g.mode,roster:g.mobs.map(m=>[m.id,m.kind])}
  })
  const {rows}=result
  const first=rows.find(r=>r.joints),back=rows.find(r=>r.returns&&r.owner==='kcc'&&!r.joints)
  const summary={first:first?.j,angle:first?.relative,hp:first?.hp,wet:Math.max(...rows.filter(r=>r.joints).map(r=>r.depth)),
    active:rows.filter(r=>r.active).length,back:back?.j,walk:rows.find(r=>r.j>back?.j&&r.moving>.1)?.j}
  if(process.env.WITHDRAW){
    summary.patrol=rows.find(r=>r.j>back?.j&&r.patrol==='patrol'&&r.kcc===1&&r.moving>.1)?.j
  }
  if(process.env.MOTOR){
    const policy=JSON.parse(readFileSync(process.env.MOTOR))
    summary.loadedPolicy=true
    summary.generation=policy.generation
    summary.commands=rows.filter(r=>r.motor?.active&&r.motor.maxDelta>0).length
    summary.strides=rows.filter(r=>r.strideScale!=null&&r.strideScale!==1).length
    summary.fullMm=1000*Math.max(...rows.map(r=>r.pen??0))
    assert.ok(!rows.some(r=>r.motor?.fallback))
  }
  console.log(summary)
  writeFileSync(join(dir,'game.json'),JSON.stringify({setup,summary,result,errors,requests}))
  await saveLoads(page,dir)
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  assert.ok(rows.length&&rows.every(r=>r.kcc<=1&&(!r.joints||r.owner==='rapier'&&!r.kcc)))
  assert.ok(first?.hp===setup.hp-36&&back&&summary.walk&&summary.wet<=.08)
  if(story)assert.ok(result.checkpoints.length,'normal campaign must persist a checkpoint')
  if(process.env.WITHDRAW){
    assert.ok(rows.some(r=>r.patrol==='alert'))
    assert.ok(summary.patrol>summary.back)
  }
  if(process.env.SECOND_HIT){
    assert.deepEqual(result.additionalShots,[{j:36,cost:12,created:1}])
    const repeat=rows.find(r=>r.impacts===2)
    assert.ok(repeat&&repeat.hp<=setup.hp-72&&repeat.hosts===first.hosts&&repeat.joints===14)
    assert.equal(rows.at(-1).returns,1)
  }
  if(process.env.EXPECT_REACH)assert.ok(summary.active>0)
}finally{await browser.close()}
