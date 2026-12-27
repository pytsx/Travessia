// Actual offline Chromium, original authored Vendaval terrain and native
// renderer/physics/audio. Fixture only isolates actors and starts each view
// at the telegraph position; all subsequent movement/impact use Game.tick.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.SNAP_DIR??'dist/storm-hazard-proof')
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const report={}
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>raf(t=>{if(!window.stormFixtureFrozen)cb(t)})
    const original=AudioParam.prototype.setTargetAtTime
    window.stormAudioWrites=[]
    AudioParam.prototype.setTargetAtTime=function(value,at,tc){
      if(value>=2.7&&tc===.05)window.stormAudioWrites.push({value,at})
      return original.call(this,value,at,tc)
    }
  })
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+'?storm-hazard=1')
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=1;lab.settings.vol=.7;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Tempestade · piloto',true),chapter:2,seeds:{2:234892}})
  await page.waitForFunction(()=>lab.game?.i===2&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
  await page.evaluate(()=>{
    window.stormFixtureFrozen=true
    const g=lab.game,v=lab.view
    g.mobs=[];g.friends=[];g.shots=[];g.warnings=[];g.climate.set('storm')
    v.display.adapt=()=>1
  })
  const canvas=page.locator('#world')
  for(const [kind,third,escape] of [['hit',true,false],['escape',false,true]]){
    const setup=await page.evaluate(({third,escape})=>{
      const g=lab.game,v=lab.view,p=g.p,dt=1/60
      // Find the next naturally scheduled warning on the actual field.
      let w
      for(let i=0;i<1500&&!w;i++){g.tick(dt);w=g.stormPresentation?.warning}
      if(!w)throw Error('No physical warning')
      Object.assign(p,{x:w.point.x,z:w.point.z,y:0,support:0,deck:0,vx:0,vz:0,vy:0,grounded:true,
        yaw:0,pitch:-.18,hurt:0,dash:0,wardUntil:0,cycle:0})
      lab.settings.third=third;g.view.free=false;g.view.yaw=g.view.pitch=0
      v.follow.reset();v.cameraGait.reset();v.cameraSlope.reset();v.playerImpact.reset();g.hitFocus.reset()
      v.draw(dt,null);lab.audio.weather?.(g.climate.state)
      const proof=window.stormProof={w,escape,hp:p.hp,frames:[]}
      return {warning:w,hp:p.hp,mode:g.climate.state.mode,clock:g.stormPresentation.tick,markers:v.stormVisual?.warningCount}
    },{third,escape})
    assert.equal(setup.markers,1);assert.equal(setup.mode,'storm')
    const dir=join(out,kind);mkdirSync(dir,{recursive:true})
    await canvas.screenshot({path:join(dir,'000.png')})
    for(let i=1;i<=90;i++){
      const sample=await page.evaluate(i=>{
        const g=lab.game,v=lab.view,p=g.p,s=window.stormProof,dt=1/60
        // Native input only after initial fixture. Back away from the
        // marked circle while still facing it; no changes to geometry.
        g.tick(dt,s.escape&&i<=53?{z:-1,run:true}:{})
        v.draw(dt,null);lab.audio.weather?.(g.climate.state)
        const flash=g.climate.state.flash,thunder=g.climate.state.thunder,state=g.stormPresentation
        const gl=v.display.gl.getContext(),f={i,tick:state.tick,hp:p.hp,position:[p.x,p.y,p.z],dash:p.dash,
          distance:Math.hypot(p.x-s.w.point.x,p.z-s.w.point.z),marker:v.stormVisual?.warningCount??0,
          segments:v.stormVisual?.stats.segments??0,impact:state.impact,flash,thunder,gl:gl.getError(),lost:gl.isContextLost()}
        s.frames.push(f);return f
      },i)
      assert.equal(sample.gl,0);assert.equal(sample.lost,false)
      if(i<72)assert.equal(sample.hp,setup.hp)
      if(i%6===0||[71,72,73,74].includes(i))await canvas.screenshot({path:join(dir,String(i).padStart(3,'0')+'.png')})
    }
    const proof=await page.evaluate(()=>({frames:window.stormProof.frames,snapshot:lab.game.stormRuntime.scheduler.checkpoint(),audioState:lab.audio.ctx?.state,
      audioWrites:window.stormAudioWrites.length,clock:lab.audio.ctx?.currentTime,stats:{kills:lab.game.data.kills,assists:lab.game.data.assists,chapter:lab.game.i}}))
    const strike=proof.frames.find(f=>f.impact?.tick===f.tick)
    assert(strike&&strike.flash===1&&strike.segments>0&&strike.marker===0)
    assert.equal(strike.tick,setup.warning.impactTick)
    if(escape){assert(strike.distance>setup.warning.radius+.38);assert.equal(strike.hp,setup.hp);assert.deepEqual(strike.impact.targets,[])}
    else{assert.equal(strike.hp,setup.hp-14);assert.deepEqual(strike.impact.targets,[{id:'player',accepted:true}])}
    assert(proof.frames.some(f=>f.thunder>.9));assert(proof.audioWrites>0&&proof.audioState==='running'&&proof.clock>0)
    assert.deepEqual(proof.stats,{kills:0,assists:0,chapter:2})
    report[kind]={setup,proof,strike};console.log(kind,{tick:strike.tick,hp:strike.hp,distance:strike.distance,targets:strike.impact.targets,segments:strike.segments,audioWrites:proof.audioWrites})
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  console.log('PASS actual Vendaval warning/strike/escape and native WebAudio gain')
}finally{await browser.close()}
