// Native actual weather clock in the actual Selva game, one matched
// camera and scene, no replacement renderer or synthetic weather state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.RAIN_LIGHT_PROOF_DIR??'dist/rain-light-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const nightGrade=process.argv.includes("--night-grade"),results=[],magnitude=v=>Math.hypot(...v)
try{for(const mode of ['original','default']){
 const p=await newNativeAudioPage(browser,{viewport:{width:780,height:500},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.rainLightFixtureFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 const url=new URL(pathToFileURL(resolve('dist/test-index.html')))
 if(!nightGrade||mode==='original')url.searchParams.set('nightPrecipitationLighting','original')
 if(!nightGrade&&mode==='original')url.searchParams.set('precipitationLighting','original')
 await p.goto(url.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false});void lab.begin(data)},{...fresh('Luz na chuva',true),chapter:0,seeds:{0:234890}})
 await p.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 let frames
 try{frames=await p.evaluate(()=>{
  window.rainLightFixtureFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.post)throw Error('HDR required')
  const lights=()=>{const rows=[];s.traverse(o=>{if(o.isPointLight)rows.push({intensity:o.intensity,color:o.color.getHex(),position:o.position.toArray(),distance:o.distance})});return rows}
  const fill=s.children.find(o=>o.isDirectionalLight&&o!==rig.sun),sky=s.getObjectByName('Firmamento').material.uniforms
  const torch=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0]
  cam.position.set(torch.x-1.45,g.field.height(torch.x-1.45,torch.z+2.15)+1.55,torch.z+2.15);cam.lookAt(torch.x,g.field.height(torch.x,torch.z)+1.28,torch.z);cam.updateMatrixWorld(true)
  g.environment.update(60,0);v.age=3.1
  const frames=[],facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts()
  const targets=new Set(),target=gl.setRenderTarget.bind(gl);gl.setRenderTarget=function(t,...args){if(t?.texture?.name)targets.add(t.texture.name);return target(t,...args)}
  const capture=(period,label,weather)=>{
   v.animateLevel(3.1,0,cam);rig.invalidate();d.post.reset();targets.clear()
   for(let i=0;i<4;i++)d.render(s,cam)
   const rain=s.getObjectByName('Rain')
   frames.push({period,label,time:weather.time,hour:weather.hour,day:weather.day,weather:[weather.rain,weather.fog,weather.storm,weather.flash],camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],worldUnchanged:before===facts(),dimensions:[gl.domElement.width,gl.domElement.height,d.post.world.width,d.post.world.height],
    direct:rig.sun.intensity,ambient:rig.hemisphere.intensity,fill:fill.intensity,sky:sky.pole.value.toArray(),glow:sky.glow.value.toArray(),dir:sky.starDir.value.toArray(),shaft:rig.uniforms.solarTint.value.toArray(),fog:s.fog.color.toArray(),density:s.fog.density,water:sky.waterLight.value,rainVisible:rain.visible,rainVertices:rain.geometry.drawRange.count,pointLights:lights(),targets:[...targets],depth:!!rig.map.depthTexture,gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
  }
  for(const [period,time] of [['night',75],['day',975]]){
   g.climate.set('clear');capture(period,'clear',g.climate.update(time))
   g.climate.set('rain');capture(period,'drizzle',g.climate.update(time+.6));capture(period,'rain',g.climate.update(time+3))
   g.climate.set('storm');let st=g.climate.update(time+6),calm=null,flash=null
   // Actual authoritative storm pulse; no forced flash/uniform or player state.
   for(let t=time+6;t<time+26;t+=.025){st=g.climate.update(t);if(!calm&&st.flash<.001){capture(period,'storm',st);calm=true}if(calm&&st.flash>.3){capture(period,'flash',st);flash=true;break}}
   if(!calm||!flash)throw Error('Expected actual natural storm and lightning')
  }
  gl.setRenderTarget=target;return frames
 })}catch(e){writeFileSync(join(out,`failure-${mode}.json`),JSON.stringify({message:e.message,errors,network},null,2));throw e}
 for(const f of frames){writeFileSync(join(out,`${mode}-${f.period}-${f.label}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.ok(f.worldUnchanged&&f.depth&&f.gl===0);assert.ok(f.targets.includes('Daylight depth pass'));assert.equal(f.pointLights.filter(o=>o.distance===10&&o.intensity>0).length,2)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({mode,frames,errors,network});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));await p.close()
 }
 const [old,next]=results.map(r=>r.frames)
 for(const [i,b] of next.entries()){
  const a=old[i];for(const k of ['period','label','time','hour','day','weather','camera','dimensions','dir','pointLights','targets','rainVisible','rainVertices'])assert.deepEqual(a[k],b[k],k)
  if(b.label==='clear'||(nightGrade&&b.period==='day'))for(const k of ['direct','ambient','fill','sky','fog','water','density','glow','shaft'])assert.deepEqual(a[k],b[k],k)
  else if(nightGrade){
   assert.equal(a.density,b.density)
   if(b.label!=='flash'){
    for(const k of ['direct','ambient','fill','water'])assert.ok(b[k]<a[k],k)
    for(const k of ['sky','fog','shaft','glow'])assert.ok(magnitude(b[k])<magnitude(a[k]),k)
   }
  }else{
   assert.ok(b.density>a.density)
   if(b.period==='day'&&b.label!=='flash')for(const k of ['direct','ambient','fill','water'])assert.ok(b[k]<a[k],k)
   if(b.period==='day'&&b.label!=='flash')for(const k of ['sky','fog','shaft'])assert.ok(magnitude(b[k])<magnitude(a[k]),k)
   if(b.period==='night')for(const k of ['direct','ambient','fill','sky','fog','water','glow','shaft'])assert.deepEqual(a[k],b[k],k)
  }
  if(b.label==='flash')assert.ok(b.weather[3]>.3)
 }
 for(const period of ['day','night']){
  const f=next.filter(x=>x.period===period&&x.label!=='flash')
  for(let i=1;i<f.length;i++)assert.ok(f[i].density>f[i-1].density)
 }
 console.log(nightGrade?'Actual nocturnal precipitation sequence':'Actual daylight rain and fog sequence',JSON.stringify(next.map(f=>({period:f.period,label:f.label,weather:f.weather,direct:f.direct,ambient:f.ambient,density:f.density}))))
}finally{await browser.close()}
