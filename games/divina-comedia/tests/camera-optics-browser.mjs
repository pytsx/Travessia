// Native production HDR path in an actual seeded Selva. The disposable
// fixture freezes the game loop after loading, and controls presentation
// camera only to make paired captures reproducible. No shader substitutions.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
const out=process.env.OPTICS_PROOF_DIR??'dist/camera-optics-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:760,height:460},offline:true});page.setDefaultTimeout(120000)
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.opticsFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(process.env.OPTICS_HTML??'dist/test-index.html').href)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova câmera óptica',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  console.log('Actual Selva ready')
  const result=await page.evaluate(async()=>{
    window.opticsFixtureFrozen=true
    const g=lab.game,v=lab.view,d=v.display,camera=v.cam,gl=d.gl,ctx=gl.getContext(),frames=[]
    if(!d.postprocessing)throw Error('HDR required')
    d.adapt=()=>1;d.scale=1;d.resize(0);d.setOpticalPreferences({reducedMotion:false,paused:false})
    g.climate.advance();g.climate.advance();g.climate.update(g.climate.state.time+3)
    lab.settings.third=false;v.draw(1/60,null)
    const hands=v.cast.hero.run.viewmodel
    if(!hands?.active)throw Error('actual native first person hands missing')
    const x=g.field.path(22),z=22,h=g.field.height(x,z)+1.72
    const gameplay=()=>JSON.stringify([g.time,g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.spells,g.mobs.map(m=>[m.id,m.hp,m.x,m.z])])
    const saved=gameplay()
    function pose(pitch,yaw=0){
      camera.position.set(x,h,z)
      camera.lookAt(x+Math.sin(yaw)*Math.cos(pitch)*12,h+Math.sin(pitch)*12,z-Math.cos(yaw)*Math.cos(pitch)*12)
      camera.updateMatrixWorld(true)
      v.animateLevel(v.age,0,camera)
    }
    function read(target,x,y){
      const old=gl.getRenderTarget(),data=new Float32Array(4)
      try{gl.setRenderTarget(target);ctx.readPixels(x,y,1,1,ctx.RGBA,ctx.FLOAT,data)}
      finally{gl.setRenderTarget(old)}
      return [...data]
    }
    function render(){
      const start=performance.now(); gl.info.autoReset=false;gl.info.reset()
      d.present(v.scene,hands.scene,hands.camera,camera)
      return {cpu:performance.now()-start,calls:gl.info.render.calls,triangles:gl.info.render.triangles}
    }
    function capture(label,timing){
      ctx.finish()
      const post=d.post,idx=1-post.index,history=post.history[idx]
      const meter=read(post.meters[idx],0,0),center=read(history,Math.floor(history.width/2),Math.floor(history.height/2))
      frames.push({label,...timing,focus:meter[1]>0?1/meter[1]:null,depth:center[3],optics:post.u.optics.value.toArray(),glError:ctx.getError(),png:gl.domElement.toDataURL('image/png')})
    }
    function reset(){d.post.reset()}
    // Auto gaze depth at real ground and actual distant terrain, paired camera
    // positions; reset both pairs to identical TAA/exposure sequence.
    for(const [label,pitch] of [['near',-.75],['far',.03]]){
      pose(pitch)
      for(const enabled of [false,true]){
        d.setOpticalPreferences({depthOfField:enabled,motionBlur:false});reset()
        let measurement;for(let i=0;i<3;i++)measurement=render()
        capture(label+'-'+(enabled?'on':'off'),measurement)
      }
    }
    // No camera cut (small pitch change), with genuine elapsed render time.
    d.setOpticalPreferences({depthOfField:true,motionBlur:false});pose(-.75);reset();capture('focus-transition-start',render())
    pose(-.48);capture('focus-transition-first',render())
    const until=performance.now()+650
    while(performance.now()<until){await new Promise(r=>setTimeout(r,30));render()}
    capture('focus-transition-settled',render())
    // Cinematic override and release are actual public intent API; do not
    // rewrite the camera or action state. Render snapshots show the resolved
    // profiles, plus OS/user reduced-motion gates.
    pose(-.15);d.setOpticalPreferences({depthOfField:true,motionBlur:true})
    d.optics.setIntent('diagnostic-cinematic',{focus:1.2,aperture:3,maxBlur:12,shutter:.8,maxMotion:12,blend:0},{priority:10})
    reset();capture('intent',render())
    d.setOpticalPreferences({reducedMotion:true});capture('reduced',render())
    d.optics.release('diagnostic-cinematic');d.setOpticalPreferences({reducedMotion:false})
    // The narrative ramp is timed by the real display clock. Advance normal
    // actual draws, with a real timer delay via frame-loop below if needed.
    const releaseUntil=performance.now()+400
    while(performance.now()<releaseUntil){await new Promise(r=>setTimeout(r,30));render()}
    capture('intent-release',render())
    // Motion proof uses camera rotations (small, non-cut) and all current
    // scene colour. Current software frame times may legitimately disable
    // motion if over 120ms; record that rather than override the threshold.
    for(const enabled of [false,true]){
      d.setOpticalPreferences({depthOfField:false,motionBlur:enabled})
      pose(-.15,0);reset();render()
      pose(-.15,.065);const timing=render();capture('motion-'+(enabled?'on':'off'),timing)
    }
    d.setOpticalPreferences({paused:true});pose(-.15,.13);capture('motion-paused',render())
    d.setOpticalPreferences({paused:false});pose(-.15,1.6);capture('motion-cut',render())
    const unchanged=saved===gameplay()
    return {unchanged,frames,noNewTargets:d.post.history.length===2,settings:{quality:d.quality,hdr:d.postprocessing},glError:ctx.getError()}
  })
  for(const f of result.frames){writeFileSync(out+'/'+f.label+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
  writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
  assert.ok(result.unchanged&&result.noNewTargets&&result.settings.hdr)
  assert.equal(result.glError,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  assert.ok(result.frames.every(f=>f.glError===0))
  const by=Object.fromEntries(result.frames.map(f=>[f.label,f]))
  assert.ok(by['near-on'].focus>0&&by['far-on'].focus>by['near-on'].focus*1.7,'Actual gaze depth failed near/far')
  for(const label of ['near','far']){
    assert.equal(by[label+'-on'].calls,by[label+'-off'].calls)
    assert.equal(by[label+'-on'].triangles,by[label+'-off'].triangles)
    assert.equal(by[label+'-off'].optics[0],0)
  }
  assert.equal(by.intent.optics[0],3);assert.equal(by.reduced.optics[0],0);assert.equal(by.reduced.optics[2],0);assert.ok(Math.abs(by['intent-release'].optics[0]-.72)<1e-5,'Narrative override did not release')
  assert.equal(by['motion-paused'].optics[2],0);assert.equal(by['motion-cut'].optics[2],0)
  // Require real active shutter for the actual moving capture; if this fails
  // on software, report and prove separately in a smaller real renderer.
  assert.ok(by['motion-on'].optics[2]>0,'Native frame time exceeded shutter safety threshold')
}finally{await browser.close()}
