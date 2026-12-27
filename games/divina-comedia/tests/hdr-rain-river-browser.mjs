// Test-only causal diagnostic, not product configuration. Same actual Selva
// riverbank/seed/weather/camera and frame history; isolate one existing pass.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'

const out=resolve(process.env.HDR_RAIN_OUT??'dist/hdr-rain-river');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:1000,height:640},offline:true}),errors=[],network=[]
 page.setDefaultTimeout(120000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.rainProbeFrozen)fn(t)})})
 await page.goto(pathToFileURL(resolve(process.env.HDR_RAIN_HTML??'dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>window.lab)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Diagnóstico pós chuva',true),seeds:{0:234890}})
 await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 const setup=await page.evaluate(()=>{
  window.rainProbeFrozen=true
  const g=lab.game,v=lab.view,cam=v.cam,d=v.display,gl=d.gl,f=g.field
  d.adapt=()=>1;d.scale=1;d.resize(1)
  // Native riverbank with steep land + tree silhouettes, comparable to the
  // report. Choose using actual terrain and vegetation, no new objects.
  let chosen=null
  for(let x=8;x<=45;x+=3)for(const side of [-1,1]){
   const r=f.river(x),radius=f.radius(x),z=r+side*(radius+1.8),targetZ=r-side*(radius+6.5)
   const y=f.height(x,z),targetY=f.height(x,targetZ),water=f.surface(x)
   const trees=g.scenery.filter(o=>o.kind==='tree'&&Math.abs(o.x-x)<9&&Math.abs(o.z-targetZ)<9)
   if(y<water-.05||targetY<water+.5||!trees.length)continue
   const score=(Math.min(8,targetY-water))*2+Math.min(5,trees.length)
   if(!chosen||score>chosen.score)chosen={x,z,y,targetZ,targetY,water,trees:trees.length,score}
  }
  if(!chosen)throw Error('No native steep forest riverbank')
  const {x,z,y,targetZ,targetY}=chosen
  cam.position.set(x,y+1.67,z);cam.lookAt(x,targetY-0.5,targetZ)
  cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  // Same fixed climate instant, real continuous weather front. No sim or
  // camera advancement during all pass-isolation renders.
  g.climate.advance();g.climate.advance();g.climate.set('rain')
  const from=g.climate.state.time,to=from+4.5
  for(let i=1;i<=270;i++)g.climate.update(from+i/60)
  g.climate.update(to);v.animateLevel(to,0,cam)
  // Two actual prewarmed living residents at a reproducible visible bank
  // position, for the readability report. Fixture setup only, then frozen:
  // same native pose/material, HP, camera and location in every variant.
  const residents=g.mobs.filter(m=>m.hp>0&&!m.boss).slice(0,2)
  if(residents.length!==2)throw Error('Two actual resident actors required')
  const actors=residents.map((m,i)=>{
   const ax=x+(i===0?-2.2:2.2),az=targetZ
   Object.assign(m,{x:ax,z:az,y:0,grounded:true,support:0,deck:0,yaw:Math.atan2(x-ax,az-z),moving:0,swing:0,wind:0,hurt:0})
   const q=cam.position.clone().set(ax,f.height(ax,az)+.65,az).project(cam)
   return {id:m.id,kind:m.kind,x:ax,z:az,y:f.height(ax,az),hp:m.hp,screen:[q.x,q.y,q.z]}
  })
  v.cast.draw(v.age+1,cam,true,-1,0)
  for(const m of residents)if(!v.cast.slots.find(s=>s.actor===m)?.group.parent)throw Error('Native resident outside actual render: '+m.id)
  if(actors.some(a=>Math.abs(a.screen[0])>.9||Math.abs(a.screen[1])>.9))throw Error('Resident readability ROI out of frame')
  const rain=v.scene.getObjectByName('Rain')
  if(!rain?.visible||g.climate.state.rain<.5)throw Error('No active native rain')
  const check=()=>{const e=gl.getContext().getError();if(e)throw Error('Native GL '+e)}
  const state=()=>({seed:g.seed,chapter:g.i,time:g.time,age:v.age,climate:{...g.climate.state},
   fog:[v.scene.fog.density,...v.scene.fog.color.toArray()],position:cam.position.toArray(),rotation:cam.quaternion.toArray(),
   fov:cam.fov,quality:d.quality,scale:d.scale,rain:{visible:rain.visible,count:rain.geometry.drawRange.count,
   amount:rain.material.uniforms.amount.value,time:rain.material.uniforms.time.value,travel:rain.material.uniforms.travel.value},
   actor:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],residents:residents.map(m=>[m.id,m.x,m.y,m.z,m.hp]),mission:g.mission.finished})
  let initial=JSON.stringify(state());check()
  const png=()=>gl.domElement.toDataURL('image/png')
  const replace=(s,marker,next)=>{if(!s.includes(marker))throw Error('Missing exact shader isolation seam: '+marker);return s.replace(marker,next)}
  function evidence(target,lane,transform){
   const {width:w,height:h}=target,data=new Float32Array(w*h*4),old=gl.getRenderTarget(),ctx=gl.getContext()
   try{gl.setRenderTarget(target);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,data);check()}finally{gl.setRenderTarget(old)}
   const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
   const c=canvas.getContext('2d'),image=c.createImageData(w,h);let min=Infinity,max=-Infinity,sum=0
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,dest=((h-1-y)*w+x)*4,value=data[i+lane];min=Math.min(min,value);max=Math.max(max,value);sum+=value
    const q=Math.round(255*Math.max(0,Math.min(1,transform(value))))
    image.data.set([q,q,q,255],dest)
   }
   c.putImageData(image,0,0)
   return {size:[w,h],min,max,mean:sum/(w*h),png:canvas.toDataURL('image/png')}
  }
  window.rainProbe={
   setClimate(mode){
    const t=g.climate.state.time
    g.climate.set(mode);for(let i=1;i<=240;i++)g.climate.update(t+i/60)
    g.climate.update(t+4);v.animateLevel(t+4,0,cam)
    initial=JSON.stringify(state());return JSON.parse(initial)
   },
   render(variant){
    const native=variant.endsWith('-native'),hdr=!variant.startsWith('off')
    window.__rainProbeFogMix=variant==='product'?undefined:variant.startsWith('mix')
    d.setPostprocessing(false);if(hdr)d.setPostprocessing(true);d.resize(1)
    const post=d.post,mat=post?.passes.temporal,source=mat?.fragmentShader
    if(variant==='no-ao'){
     mat.fragmentShader=replace(source,'float variation=fwidth(luma(c));','shade=1.;float variation=fwidth(luma(c));');mat.needsUpdate=true
    }
    if(variant==='no-history'){
     mat.fragmentShader=replace(source,'if(historyWeight>0.){','if(false){');mat.needsUpdate=true
    }
    const hidden=variant==='off-no-rain'||variant==='on-no-rain'
    const oldRain=rain.visible,frames=[],mainStats=[]
    // Reflection cadence is native and can interleave 2 or 3 samples. Measure
    // exact main world draw separately, not aggregate scheduled reflection.
    const originalRender=gl.render
    gl.render=function(root,eye){
     const active=root===v.scene&&eye===cam&&gl.getRenderTarget()===(post?.world??null)
     const before=active?{calls:gl.info.render.calls,triangles:gl.info.render.triangles}:null
     const result=originalRender.call(this,root,eye)
     if(before)mainStats.push({calls:gl.info.render.calls-before.calls,triangles:gl.info.render.triangles-before.triangles})
     return result
    }
    try{
     if(hidden)rain.visible=false
     post?.reset();gl.info.autoReset=false
     const count=hdr?(g.climate.state.rain>.5?9:8):3
     for(let i=0;i<count;i++){
      gl.info.reset();if(native)d.presentScene(v.scene,undefined,undefined,cam);else d.render(v.scene,cam);check()
      // Last two native samples measure spatial + fixed-scene temporal noise.
      if(i>=count-2)frames.push(png())
     }
     const info={calls:gl.info.render.calls,triangles:gl.info.render.triangles,memory:{...gl.info.memory},samples:post?.samples??0,mainStats}
     const maps=variant==='on'||variant==='no-ao'||variant==='mix'||variant==='product'||variant==='on-native'||variant==='mix-native'?{
      ao:evidence(post.ao,0,x=>x),distance:evidence(post.ao,1,x=>x/45),
      confidence:evidence(post.world,3,x=>x<0?1+x:1)
     }:null
     let exposure=null
     if(post){const e=evidence(post.meters[1-post.index],0,x=>x/2);exposure=e.mean}
     return {variant,frames,info,maps,exposure,world:[gl.domElement.width,gl.domElement.height]}
    }finally{gl.render=originalRender;rain.visible=oldRain;window.__rainProbeFogMix=undefined;if(initial!==JSON.stringify(state()))throw Error('Frozen scene changed: '+variant);check()}
   },
   // Re-present the SAME final history with just one finish operation changed.
   // This is forensic only; no extra world draw or alternate renderer.
   finishVariants(){
    const post=d.post,m=post.passes.finish,source=m.fragmentShader,results=[]
    const variants={
     'no-split-tone':s=>replace(s,'c*=mix(vec3(.94,.995,1.06),vec3(1.045,1.012,.965),smoothstep(.025,.56,y));','c*=vec3(1.);'),
     'fixed-exposure':s=>replace(s,'*texelFetch(exposure,ivec2(0),0).r;',';'),
     'no-bloom':s=>replace(s,'.rgb+glow)*texelFetch','.rgb)*texelFetch'),
     'linear-finish':s=>replace(s,'c=c*(2.15*c+.19)/(c*(2.15*c+.55)+.30);','c=clamp(c,0.,1.);')
    }
    try{
     for(const [name,patch] of Object.entries(variants)){
      m.fragmentShader=patch(source);m.needsUpdate=true;gl.setRenderTarget(null);gl.render(post.triangle,cam);check()
      results.push({name,png:png()})
     }
     return results
    }finally{m.fragmentShader=source;m.needsUpdate=true;if(initial!==JSON.stringify(state()))throw Error('Finish diagnostic changed frozen world')}
   }
  }
  return {chosen,actors,initial:JSON.parse(initial),shader:d.post?.passes.temporal.name}
 })
 console.log('Native real rain bank ready',JSON.stringify(setup))
 const cases=[]
 async function capture(variant,climate='rain'){
  const {frames,maps,...meta}=await page.evaluate(v=>rainProbe.render(v),variant)
  const filePrefix=climate+'-'+variant
  for(let i=0;i<frames.length;i++)await writeFile(join(out,filePrefix+'-'+i+'.png'),Buffer.from(frames[i].split(',')[1],'base64'))
  if(maps)for(const [name,{png,...stats}] of Object.entries(maps)){
   await writeFile(join(out,filePrefix+'-'+name+'.png'),Buffer.from(png.split(',')[1],'base64'))
   ;(meta.maps??={})[name]=stats
  }
  cases.push({...meta,climate});console.log(climate,variant,JSON.stringify(meta))
 }
 const climateStates={rain:setup.initial}
 // Same exact scene: native persistent layer and ordinary unlayered mesh
 // fog oracle. Other climate captures check intentional authored optics.
 for(const climate of (process.env.HDR_MIX_CLIMATES??'rain,clear,storm').split(',')){
  if(climate!=='rain')climateStates[climate]=await page.evaluate(mode=>rainProbe.setClimate(mode),climate)
  const variants=climate==='rain'?['off','on','mix','product','off-native','on-native','mix-native']:['off','on','mix']
  for(const variant of variants)await capture(variant,climate)
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 // Save all receipts before strict assertions so a failure can be diagnosed.
 await writeFile(join(out,'proof.json'),JSON.stringify({setup,climateStates,cases,errors,network},null,2))
 for(const climate of Object.keys(climateStates))for(const suffix of climate==='rain'?['','-native']:['']){
  const on=cases.find(c=>c.climate===climate&&c.variant==='on'+suffix),mix=cases.find(c=>c.climate===climate&&c.variant==='mix'+suffix)
  assert(on&&mix)
  assert.deepEqual(on.maps.ao,mix.maps.ao,'Same raw AO with fog color composition only')
  assert.deepEqual(on.maps.distance,mix.maps.distance,'Same native depth reconstruction')
  assert.deepEqual(on.maps.confidence,mix.maps.confidence,'Same cutout confidence')
  assert.deepEqual(on.info.mainStats,mix.info.mainStats,'Same main native scene draw sequence')
  assert(on.maps.confidence.min<1,'Actual cutout metadata must be present')
 }
 const product=cases.find(c=>c.variant==='product'),mix=cases.find(c=>c.climate==='rain'&&c.variant==='mix')
 assert.deepEqual(product.maps,mix.maps,'Actual configured default identical raw facts to approved diagnostic')
 assert.deepEqual(product.info.mainStats,mix.info.mainStats)
 console.log('Native fog interpolation causal proof complete')
}finally{await browser.close()}
