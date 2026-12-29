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
  const result=await page.evaluate(async({hostileOnly})=>{
    window.opticsFixtureFrozen=true
    const g=lab.game,v=lab.view,d=v.display,camera=v.cam,gl=d.gl,ctx=gl.getContext(),frames=[]
    if(!d.postprocessing)throw Error('HDR required')
    d.adapt=()=>1;d.scale=1;d.resize(0);d.setOpticalPreferences({focusMode:'dynamic',reducedMotion:false,paused:false})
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
    const observedPasses=[]
    const originalRender=gl.render
    // Count actual native full-screen passes, not shadow/mirror refreshes,
    // which are deliberately interleaved by the independent world scheduler.
    gl.render=function(root,eye){
      if(root===d.post?.triangle)observedPasses.push(root.material.name)
      return originalRender.call(this,root,eye)
    }
    function render(){
      observedPasses.length=0
      const start=performance.now(); gl.info.autoReset=false;gl.info.reset()
      d.present(v.scene,hands.scene,hands.camera,camera)
      return {cpu:performance.now()-start,calls:gl.info.render.calls,triangles:gl.info.render.triangles,passes:observedPasses.slice()}
    }
    function capture(label,timing){
      ctx.finish()
      const post=d.post,idx=1-post.index,history=post.history[idx]
      const meter=read(post.meters[idx],0,0),center=read(history,Math.floor(history.width/2),Math.floor(history.height/2))
      frames.push({label,...timing,focus:meter[1]>0?1/meter[1]:null,hostile:meter[3],activation:meter[2],semantic:post.u.semanticFocus.value.toArray(),depth:center[3],optics:post.u.optics.value.toArray(),glError:ctx.getError(),png:gl.domElement.toDataURL('image/png')})
    }
    // Compare the identical native history, exposure and bloom buffers.
    // Only optical uniforms differ. The reserved negative-depth overlay
    // pixels must be byte-identical, while world pixels actually change.
    function compareFinish(){
      const post=d.post,history=post.history[1-post.index],w=history.width,h=history.height
      const old=gl.getRenderTarget(),raw=new Float32Array(w*h*4),a=new Uint8Array(w*h*4),b=new Uint8Array(w*h*4)
      const config=post.u.optics.value.clone(),timings=[],syncPixel=new Uint8Array(4)
      const draw=(enabled,buffer)=>{
        post.u.optics.value.copy(config)
        if(!enabled){post.u.optics.value.x=0;post.u.optics.value.z=0}
        gl.setRenderTarget(null);ctx.finish()
        const start=performance.now();originalRender.call(gl,post.triangle,camera);ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,syncPixel)
        const ms=performance.now()-start
        if(buffer)ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.UNSIGNED_BYTE,buffer)
        return ms
      }
      try{
        gl.setRenderTarget(history);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,raw)
        draw(false,a);draw(true,b)
        // Bounded alternate measurements of ONLY the final pass, not a
        // claim about frame rate on the user's hardware.
        for(let i=0;i<6;i++){const first=!!(i%2);const x=draw(first),y=draw(!first);timings.push(first?[y,x]:[x,y])}
        let hands=0,changedHands=0,world=0,changedWorld=0
        for(let i=0;i<raw.length;i+=4){
          const changed=a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]
          if(raw[i+3]<0){hands++;if(changed)changedHands++}
          else{world++;if(changed)changedWorld++}
        }
        return {hands,changedHands,world,changedWorld,timings}
      }finally{post.u.optics.value.copy(config);gl.setRenderTarget(old)}
    }
    const finishComparisons={}
    function reset(){d.post.reset()}
    if(!hostileOnly){
    // Auto gaze depth at real ground and actual distant terrain, paired camera
    // positions; reset both pairs to identical TAA/exposure sequence.
    for(const [label,pitch] of [['near',-.75],['far',.03]]){
      pose(pitch)
      for(const enabled of [false,true]){
        d.setOpticalPreferences({depthOfField:enabled,motionBlur:false});reset()
        let measurement;for(let i=0;i<3;i++)measurement=render()
        capture(label+'-'+(enabled?'on':'off'),measurement)
        if(enabled)finishComparisons[label]=compareFinish()
      }
    }
    // No camera cut (small pitch change), with genuine elapsed render time.
    d.setOpticalPreferences({focusMode:'dynamic',depthOfField:true,motionBlur:false});pose(-.75);reset();capture('focus-transition-start',render())
    pose(-.48);capture('focus-transition-first',render())
    const until=performance.now()+650
    while(performance.now()<until){await new Promise(r=>setTimeout(r,30));render()}
    capture('focus-transition-settled',render())
    // Cinematic override and release are actual public intent API; do not
    // rewrite the camera or action state. Render snapshots show the resolved
    // profiles, plus OS/user reduced-motion gates.
    pose(-.15);d.setOpticalPreferences({focusMode:'dynamic',depthOfField:true,motionBlur:true})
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
      if(enabled)finishComparisons.motion=compareFinish()
    }
    d.setOpticalPreferences({paused:true});pose(-.15,.13);capture('motion-paused',render())
    d.setOpticalPreferences({paused:false});pose(-.15,1.6);capture('motion-cut',render())
    }
    const unchanged=saved===gameplay()
    // Real resident hostile and the ordinary View.draw host path. Fixture
    // places the actor on authored walkable terrain, then changes the
    // player's gaze explicitly; optics must not change any resulting aim.
    const target=g.mobs.find(m=>m.hp>0&&!m.boss&&m.beast)??g.mobs.find(m=>m.hp>0&&!m.boss)
    if(!target)throw Error('native Selva lacks resident hostile')
    const player=g.p,baseZ=34,baseX=g.field.path(baseZ)
    Object.assign(player,{x:baseX,z:baseZ,y:0,vy:0,vx:0,vz:0,support:0,deck:0,moving:0})
    Object.assign(target,{x:baseX,z:baseZ-3,y:0,vy:0,support:0,deck:0,stun:0,wait:10,moving:0,awake:false})
    lab.settings.focusMode='dynamic';lab.settings.depthOfField=true
    d.setOpticalPreferences({focusMode:'dynamic',depthOfField:true,motionBlur:false,reducedMotion:false})
    let aimedPoint=null
    const roughAim=()=>{
      player.yaw=Math.atan2(target.x-player.x,player.z-target.z)
      player.pitch=Math.atan2(g.field.height(target.x,target.z)+(target.beast?.55:1.1)-g.eye(player),Math.hypot(target.x-player.x,target.z-player.z))
      g.view.reset();v.follow.reset()
    }
    const aim=()=>{
      // Refresh a real resident rig, then aim explicitly at its largest
      // opaque posed mesh's actual bounding center. Previously the fixture
      // reticle was above the now-crouching beast (see prior native PNG).
      roughAim();v.draw(1/60,null)
      const slot=v.cast.pool.get(target)
      if(!slot?.group.parent)throw Error('Native target rig not resident')
      let best=null
      slot.group.traverse(mesh=>{
        if(!mesh.isMesh||!mesh.visible)return
        const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material
        if(!material?.visible||material.transparent&&material.opacity<.65)return
        if(mesh.isSkinnedMesh)mesh.computeBoundingBox()
        else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox()
        const box=mesh.isSkinnedMesh?mesh.boundingBox:mesh.geometry.boundingBox
        if(!box)return
        const center=box.getCenter(camera.position.clone()).applyMatrix4(mesh.matrixWorld)
        const dims=box.getSize(camera.position.clone()),scale=mesh.getWorldScale(camera.position.clone())
        const volume=Math.abs(dims.x*dims.y*dims.z*scale.x*scale.y*scale.z)
        if(volume>0&&(!best||volume>best.volume))best={center,volume,mesh,height:Math.abs(dims.y*scale.y)}
      })
      if(!best)throw Error('Native hostile has no opaque body geometry')
      // A crouched animal's bounding-box center can be empty between
      // limbs. Pick a real front-facing upper-body triangle centroid
      // from its current posed/skinned mesh instead.
      const mesh=best.mesh,geometry=mesh.geometry,index=geometry.index
      const count=Math.floor((index?.count??geometry.attributes.position.count)/3)
      const a=camera.position.clone(),b=a.clone(),c=a.clone(),normal=a.clone(),edge=a.clone(),toward=a.clone(),centroid=a.clone()
      let surface=null,score=Infinity
      for(let face=0;face<count;face+=Math.max(1,Math.floor(count/1024))){
        const vertex=(j,out)=>mesh.getVertexPosition(index?index.getX(face*3+j):face*3+j,out).applyMatrix4(mesh.matrixWorld)
        vertex(0,a);vertex(1,b);vertex(2,c)
        centroid.copy(a).add(b).add(c).multiplyScalar(1/3)
        normal.copy(b).sub(a).cross(edge.copy(c).sub(a))
        toward.copy(camera.position).sub(centroid)
        if(normal.dot(toward)<=0||centroid.y<best.center.y+best.height*.08)continue
        const cost=Math.abs(centroid.x-best.center.x)*2.5+Math.abs(centroid.y-(best.center.y+best.height*.30))*1.8+toward.length()*.12
        if(cost<score){score=cost;surface=centroid.clone()}
      }
      if(!surface)throw Error('No actual visible upper-body triangle')
      const center=surface
      player.yaw=Math.atan2(center.x-camera.position.x,camera.position.z-center.z)
      player.pitch=Math.atan2(center.y-camera.position.y,Math.hypot(center.x-camera.position.x,center.z-camera.position.z))
      g.view.reset();v.follow.reset()
      aimedPoint=center.toArray()
      return {mesh:best.mesh.name,point:aimedPoint}
    }
    const poseFacts=()=>JSON.stringify([g.time,player.x,player.z,player.yaw,player.pitch,player.hp,player.mana,target.hp,target.x,target.z,g.data.spells])
    const look=(label,cut=false)=>{
      const before=poseFacts()
      if(cut)reset()
      observedPasses.length=0
      v.draw(1/60,null)
      const projection=aimedPoint?camera.position.clone().fromArray(aimedPoint).project(camera).toArray():null
      capture(label,{passes:observedPasses.slice(),cpu:null,calls:gl.info.render.calls,triangles:gl.info.render.triangles,projection,aimedPoint})
      if(before!==poseFacts())throw Error('Optical target modified gameplay or aim')
    }
    aim();look('hostile-near',true)
    // Real host pose moves away, and gaze remains explicitly player-owned.
    target.z=baseZ-5;aim();look('hostile-moving')
    const targetUntil=performance.now()+650
    while(performance.now()<targetUntil){await new Promise(r=>setTimeout(r,30));v.draw(1/60,null)}
    look('hostile-tracked')
    player.yaw+=.42;g.view.reset();v.follow.reset();look('hostile-look-away')
    const awayUntil=performance.now()+500
    while(performance.now()<awayUntil){await new Promise(r=>setTimeout(r,30));v.draw(1/60,null)}
    look('hostile-released')
    // Actual native scenery occlusion, no invented wall or fake depth.
    const blockers=g.obstacles.filter(o=>o.r>.4&&o.h>1.1&&Math.abs(o.z)<35&&Math.abs(o.x)<20)
    let blocked=false
    for(const o of blockers){
      Object.assign(player,{x:o.x,z:o.z+o.r+1.4})
      Object.assign(target,{x:o.x,z:o.z-o.r-1.4})
      if(!g.character?.clearSegment({x:player.x,y:g.eye(player),z:player.z},{x:target.x,y:g.field.height(target.x,target.z)+.55,z:target.z})){
        try{aim();look('hostile-occluded',true);blocked=true;break}catch(error){console.log('occlusion fixture',String(error))}
      }
    }
    if(!blocked)throw Error('No real native occluded hostile fixture')
    target.hp=0;look('hostile-dead',true)
    return {unchanged,frames,finishComparisons,noNewTargets:d.post.history.length===2,settings:{quality:d.quality,hdr:d.postprocessing},glError:ctx.getError()}
  },{hostileOnly:process.env.OPTICS_HOSTILE_ONLY==='1'})
  for(const f of result.frames){writeFileSync(out+'/'+f.label+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
  writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2))
  console.log(JSON.stringify(result))
  assert.ok(result.unchanged&&result.noNewTargets&&result.settings.hdr)
  assert.equal(result.glError,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  assert.ok(result.frames.every(f=>f.glError===0))
  const by=Object.fromEntries(result.frames.map(f=>[f.label,f]))
  if(process.env.OPTICS_HOSTILE_ONLY!=='1'){
  assert.equal(by['near-on'].focus,null,'Terrain must not activate optics');assert.equal(by['far-on'].focus,null,'Unregistered distant scenery must not activate optics')
  for(const label of ['near','far']){
    assert.deepEqual(by[label+'-on'].passes,by[label+'-off'].passes)
    assert.deepEqual(by[label+'-on'].passes,['obscurance','meter','highlight','blur','blur','temporal','finish'].map(n=>'Travessia · '+n))
    assert.equal(by[label+'-off'].optics[0],0)
  }
  for(const name of ['focus-transition-start','focus-transition-first','focus-transition-settled'])assert.equal(by[name].focus,null,'Unregistered terrain must stay neutral')
  assert.deepEqual(by['motion-on'].passes,by['motion-off'].passes)
  for(const [label,proof] of Object.entries(result.finishComparisons)){
    assert.ok(proof.hands>50&&proof.world>1000,label+' missing real overlay/world depth')
    assert.equal(proof.changedHands,0,label+' altered first-person overlay')
    if(label==='motion')assert.ok(proof.changedWorld>100,'no actual camera motion blur');else assert.equal(proof.changedWorld,0,'unfocused world changed')
    assert.equal(proof.timings.length,6)
  }
  assert.equal(by.intent.optics[0],3);assert.equal(by.reduced.optics[0],0);assert.equal(by.reduced.optics[2],0);assert.ok(Math.abs(by['intent-release'].optics[0]-.30)<1e-5,'Narrative override did not release')
  assert.equal(by['motion-paused'].optics[2],0);assert.equal(by['motion-cut'].optics[2],0)
  assert.ok(by['motion-on'].optics[2]>0,'Native frame time exceeded shutter safety threshold')
  }
  assert.ok(by['hostile-near'].semantic[0]>0&&by['hostile-near'].hostile>.5,'Actual visible hostile did not activate focus')
  assert.ok(by['hostile-tracked'].semantic[0]>by['hostile-near'].semantic[0]+.5&&by['hostile-tracked'].hostile>.5,'Native moving hostile follow failed')
  assert.ok(by['hostile-released'].hostile<.15,'Hostile focus persisted after looking away')
  assert.equal(by['hostile-occluded'].hostile,0,'Occluded hostile must not focus; visible occluding object may focus')
  assert.equal(by['hostile-dead'].hostile,0,'Dead hostile must not focus')
}finally{await browser.close()}
