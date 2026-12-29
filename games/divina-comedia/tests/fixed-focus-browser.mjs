// Native normal campaign (no query) and identical existing HDR finish
// inputs, with depth-binned pixel comparison. No alternate shader/scene.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR??'dist/fixed-focus-proof');mkdirSync(out,{recursive:true})
const data={...fresh('Foco fixo real'),seeds:{0:234890}}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true});p.setDefaultTimeout(120000)
const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
try{
 await p.addInitScript(({data,k})=>{
  if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,motionBlur:false}))}
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.opticsFixtureFrozen)fn(t)})
  document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
 },{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
 assert.equal(new URL(p.url()).search,'')
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden)
 await p.keyboard.press('Space')
 await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 // Change the real pause menu controls. The same live Display must receive
 // all three configurations without rebuilding the scene or touching physics.
 await p.evaluate(()=>{window.focusDisplay=lab.view.display;window.focusScene=lab.view.scene})
 const mode=p.getByRole('combobox',{name:'Profundidade de campo (HDR)'}),
       distance=p.getByRole('slider',{name:'Distância nítida'}),
       intensity=p.getByRole('combobox',{name:'Intensidade do desfoque'})
 const waitProfile=async(values)=>p.waitForFunction(([d,strength,cap,enabled])=>{
   const display=lab.view.display,u=display.post.u,f=u.fixedFarFocus.value,o=u.optics.value
   return display===window.focusDisplay&&lab.view.scene===window.focusScene&&
     Math.abs(f.x-d)<.001&&(!enabled||Math.abs(f.y-strength)<.001&&Math.abs(o.y-cap)<.001)&&
     (o.x>0)===enabled
 },values,{timeout:30000,polling:100})
 // A paused campaign does not render. Check the profile on actual resumed
 // frames, not stale uniforms while its menu intentionally suspends drawing.
 const change=async(action,values)=>{
   await p.keyboard.press('Escape');await p.getByRole('button',{name:'Opções',exact:true}).click()
   await action()
   await p.getByRole('button',{name:'Voltar',exact:true}).and(p.locator('button.btn')).click()
   await p.getByRole('button',{name:'Continuar',exact:true}).click()
   await waitProfile(values)
   console.log('Live campaign optics:',values)
 }
 await waitProfile([18,1.65,2.5,true])
 await change(async()=>{await distance.fill('24');await intensity.selectOption('0')},[24,1.2,2.5,true])
 await change(async()=>{await distance.fill('18');await intensity.selectOption('2')},[18,2,5,true])
 await change(async()=>{await mode.selectOption('off');assert.equal(await distance.isVisible(),false);assert.equal(await intensity.isVisible(),false)},[0,0,0,false])
 await change(async()=>{await mode.selectOption('fixed');assert.equal(await distance.inputValue(),'18');assert.equal(await intensity.inputValue(),'2')},[18,2,5,true])
 await change(async()=>{await intensity.selectOption('1')},[18,1.65,2.5,true])
 await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 const result=await p.evaluate(()=>{
  window.opticsFixtureFrozen=true
  const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext(),post=d.post
  if(!d.postprocessing||!lab.settings.depthOfField||lab.settings.focusMode!=='fixed'||g.data.free)throw Error('Authored normal campaign optics are not active')
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({reducedMotion:false,paused:false,motionBlur:false})
  g.climate.set('clear');v.draw(1/60,null)
  const hands=v.cast.hero.run.viewmodel
  if(!hands?.active)throw Error('Native first-person hands not active')
  const x=g.field.path(30),z=30,h=g.field.height(x,z)+1.72
  const facts=()=>JSON.stringify([g.time,g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.spells,g.mobs.map(m=>[m.id,m.hp,m.x,m.z])])
  const before=facts(),frames=[],passes=[],originalRender=gl.render
  gl.render=function(root,eye){if(root===post.triangle)passes.push(root.material.name);return originalRender.call(this,root,eye)}
  const pose=(pitch,yaw=0)=>{cam.position.set(x,h,z);cam.lookAt(x+Math.sin(yaw)*12,h+Math.sin(pitch)*12,z-Math.cos(yaw)*12);cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam)}
  const render=()=>{passes.length=0;d.present(v.scene,hands.scene,hands.camera,cam);return passes.slice()}
  const measure=()=>{
   const old=gl.getRenderTarget(),history=post.history[1-post.index],w=history.width,h=history.height,raw=new Float32Array(w*h*4),a=new Uint8Array(w*h*4),b=new Uint8Array(w*h*4)
   const config=post.u.optics.value.clone(),fixed=post.u.fixedFarFocus.value.clone(),sync=new Uint8Array(4),timings=[]
   const draw=(mode,buffer)=>{
    post.u.optics.value.copy(config);post.u.fixedFarFocus.value.copy(fixed)
    if(mode==='off'){post.u.optics.value.x=0;post.u.optics.value.z=0;post.u.fixedFarFocus.value.set(0,0)}
    if(mode==='dynamic')post.u.fixedFarFocus.value.set(0,0)
    gl.setRenderTarget(null);ctx.finish();const t=performance.now();originalRender.call(gl,post.triangle,cam);ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,sync);const dt=performance.now()-t
    if(buffer)ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.UNSIGNED_BYTE,buffer)
    return {dt,png:buffer?gl.domElement.toDataURL('image/png'):null}
   }
   try{
    gl.setRenderTarget(history);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,raw)
    const off=draw('off',a),fixedFrame=draw('fixed',b)
    for(let i=0;i<6;i++){const first=i%2===0,u=draw(first?'off':'fixed'),q=draw(first?'fixed':'off');timings.push(first?[u.dt,q.dt]:[q.dt,u.dt])}
    const bins={hands:{n:0,changed:0},near:{n:0,changed:0},m12:{n:0,changed:0},m24:{n:0,changed:0},m36:{n:0,changed:0},m60:{n:0,changed:0},far:{n:0,changed:0}}
    for(let i=0;i<raw.length;i+=4){const depth=raw[i+3],names=depth<0?['hands']:depth>0&&depth<=18?['near']:depth>18?['far']:[]
     for(const [name,lo,hi] of [['m12',10,14],['m24',22,24],['m36',34,38],['m60',54,66]])if(depth>=lo&&depth<=hi)names.push(name)
     const changed=a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]
     for(const name of names){bins[name].n++;if(changed)bins[name].changed++}
    }
    draw('dynamic',new Uint8Array(w*h*4));const dynamic=gl.domElement.toDataURL('image/png')
    return {bins,timings,fixed:fixed.toArray(),off:off.png,on:fixedFrame.png,dynamic,glError:ctx.getError()}
   }finally{post.u.optics.value.copy(config);post.u.fixedFarFocus.value.copy(fixed);gl.setRenderTarget(old)}
  }
  for(const [label,pitch,yaw] of [['forward',0,0],['side',-.08,.42]]){
   pose(pitch,yaw);post.reset()
   let sequence;for(let i=0;i<3;i++)sequence=render()
   frames.push({label,sequence,...measure()})
   d.setOpticalPreferences({focusMode:'dynamic'});const dynamicPasses=render(),dynamicUniform=post.u.fixedFarFocus.value.toArray()
   d.setOpticalPreferences({focusMode:'fixed'});const fixedPasses=render()
   frames.at(-1).dynamicUniform=dynamicUniform;frames.at(-1).dynamicPasses=dynamicPasses;frames.at(-1).fixedPasses=fixedPasses
  }
  return {frames,unchanged:before===facts(),chapter:g.i,free:g.data.free,hud:!document.querySelector('#hud').hidden}
 })
 assert.equal(result.chapter,0);assert.equal(result.free,false);assert.ok(result.unchanged);assert.ok(result.hud)
 for(const f of result.frames){
  assert.deepEqual(f.fixed,[18,1.65]);assert.equal(f.dynamicUniform[0],0);assert.equal(f.glError,0)
  assert.deepEqual(f.dynamicPasses,f.fixedPasses)
  assert.ok(f.bins.hands.n>0&&f.bins.hands.changed===0)
  assert.ok(f.bins.near.n>0&&f.bins.near.changed===0)
  for(const name of ['off','on','dynamic']){writeFileSync(join(out,f.label+'-'+name+'.png'),Buffer.from(f[name].split(',')[1],'base64'));delete f[name]}
 }
 assert.ok(result.frames.some(f=>f.bins.far.changed>50),'Actual distant pixels must be softened')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(join(out,'native.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result))
}finally{await browser.close()}
