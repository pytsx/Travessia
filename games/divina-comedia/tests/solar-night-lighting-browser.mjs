// Actual Selva scene and continuous native climate clock, matched camera,
// seed, materials, HDR and local lights. Test-only original rollback.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.SOLAR_PROOF_DIR??'dist/solar-lighting-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{for(const mode of ['original','default']){
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.solarFixtureFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 const url=new URL(pathToFileURL(resolve('dist/test-index.html')));if(mode==='original')url.search='solarLighting=original';await p.goto(url.href)
 await p.getByRole('button',{name:'Modo livre',exact:true}).click();await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false});void lab.begin(data)},{...fresh('Prova solar',true),chapter:0,seeds:{0:234890}})
 await p.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 console.log('Native Selva loaded',mode)
 const frames=await p.evaluate(()=>{
  window.solarFixtureFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.post)throw Error('HDR required')
  const lights=()=>{const rows=[];s.traverse(o=>{if(o.isPointLight)rows.push({intensity:o.intensity,color:o.color.getHex(),position:o.position.toArray(),distance:o.distance})});return rows}
  const fill=s.children.filter(o=>o.isDirectionalLight).find(o=>o!==rig.sun),sky=s.children.find(o=>o.name==='Firmamento').material.uniforms
  const torch=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0]
  const camera=(torchView)=>{if(torchView){cam.position.set(torch.x-1.45,g.field.height(torch.x-1.45,torch.z+2.15)+1.55,torch.z+2.15);cam.lookAt(torch.x,g.field.height(torch.x,torch.z)+1.28,torch.z)}else{const x=0,z=17;cam.position.set(x,g.field.height(x,z)+1.65,z);cam.lookAt(x,g.field.height(x,z-8)+1.55,z-8)}cam.updateMatrixWorld(true)}
  g.climate.set('clear');const frames=[],facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts()
  const targets=new Set(),target=gl.setRenderTarget.bind(gl);gl.setRenderTarget=function(t,...args){if(t?.texture?.name)targets.add(t.texture.name);return target(t,...args)}
  // The authored clock starts at 23h, with 75 seconds per solar hour.
  for(const [hour,time,view] of [[0,75,'open'],[0,75,'torch'],[7,600,'torch'],[12,975,'torch'],[17,1350,'torch']]){
   const weather=g.climate.update(time);if(Math.abs(weather.hour-hour)>1e-8||weather.rain!==0)throw Error('Unexpected actual solar time')
   g.environment.update(60,0);camera(view==='torch');v.age=3.1;v.animateLevel(3.1,0,cam);rig.invalidate();d.post.reset();targets.clear()
   for(let i=0;i<4;i++)d.render(s,cam)
   frames.push({hour,view,altitude:weather.altitude,day:weather.day,windTravel:weather.windTravel,camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],worldUnchanged:before===facts(),dimensions:[gl.domElement.width,gl.domElement.height,d.post.world.width,d.post.world.height],hdr:true,
    direct:rig.sun.intensity,ambient:rig.hemisphere.intensity,fill:fill.intensity,moon:sky.glow.value.toArray(),dir:sky.starDir.value.toArray(),shaft:rig.uniforms.solarTint.value.toArray(),fog:s.fog.color.toArray(),density:s.fog.density,water:sky.waterLight.value,pointLights:lights(),targets:[...targets],depth:!!rig.map.depthTexture,gl:gl.getContext().getError(),png:gl.domElement.toDataURL('image/png')})
  }
  gl.setRenderTarget=target;return frames
 });for(const f of frames){writeFileSync(join(out,`${mode}-${f.hour}-${f.view}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.ok(f.worldUnchanged&&f.hdr&&f.depth);assert.equal(f.gl,0);assert.ok(f.targets.includes('Daylight depth pass'));assert.equal(f.pointLights.filter(o=>o.distance===10&&o.intensity>0).length,2)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({mode,frames});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));await p.close()
 }
 for(const [i,b] of results[1].frames.entries()){
  const a=results[0].frames[i];for(const k of ['hour','view','altitude','day','camera','dimensions','density','moon','dir','pointLights'])assert.deepEqual(b[k],a[k],k)
  if(b.hour===12)for(const k of ['direct','ambient','fill','shaft','fog','water'])assert.deepEqual(b[k],a[k],'exact noon '+k)
  else if(b.hour===0){assert.ok(b.direct>0&&b.direct<=a.direct*.26);assert.ok(b.ambient<=a.ambient*.13);assert.ok(b.fill<=a.fill*.09);assert.ok(b.water<=a.water*.21)}
  else assert.ok(b.direct<a.direct)
  console.log('Actual solar pair',b.hour,b.view,{direct:[a.direct,b.direct],ambient:[a.ambient,b.ambient],fill:[a.fill,b.fill]})
 }
 console.log('Native current Selva matched day/night lighting and independent local torches PASS')
}finally{await browser.close()}
