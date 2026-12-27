// Native real Selva sky/water A/B on the same test HTML, fixed climate clock
// and camera. Test-only variants reproduce the previous shown profile and
// isolate the storm palette from density/ambient changes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve('dist/cloud-storm-proof');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const all=[]
 for(const variant of ['shown','palette','profile']){
  const page=await newNativeAudioPage(browser,{viewport:{width:1100,height:680},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.cloudProofFrozen)fn(t)})})
  const url=pathToFileURL(resolve(process.env.CLOUD_WEATHER_HTML??'dist/test-index.html'))
  if(variant!=='profile')url.searchParams.set('cloudProfile',variant)
  await page.goto(url.href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Diagnóstico de clima',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const setup=await page.evaluate(()=>{
   window.cloudProofFrozen=true
   const g=lab.game,v=lab.view,d=v.display,cam=v.cam
   d.adapt=()=>1;d.scale=1;d.resize(1)
   const u=v.scene.getObjectByName('Firmamento').material.uniforms
   const waters=[]
   v.scene.traverse(o=>{if(o.material?.uniforms?.clouds===u.clouds&&o.material.uniforms!==u)waters.push(o.material.uniforms)})
   if(!waters.length||waters.some(w=>w.cloudCover!==u.cloudCover||w.cloudDensityBias!==u.cloudDensityBias||w.cloudFormationScale!==u.cloudFormationScale))throw Error('No actual shared water sky uniforms')
   const x=0,z=g.field.crossing,eye=g.field.height(x,z)+1.67
   cam.position.set(x,eye,z);cam.lookAt(25,eye+7,z+.4);cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld()
   g.climate.advance();g.climate.advance()
   const start=g.climate.state.time
   window.renderCloud=({mode,time,draw,capture})=>{
    g.climate.set(mode)
    const s=g.climate.state
    // Advance the existing climate in fixed increments to the same exact end
    // time, without advancing player/mission or inventing weather values.
    const n=Math.floor((time-s.time)*60+1e-7),from=s.time
    for(let i=1;i<=n;i++)g.climate.update(Math.min(time,from+i/60))
    g.climate.update(time)
    if(!draw)return null
    v.animateLevel(time,0,cam);d.post?.reset()
    const gl=d.gl;gl.info.autoReset=false
    for(let i=0;i<8;i++){gl.info.reset();d.render(v.scene,cam);const e=gl.getContext().getError();if(e)throw Error('Native GL '+e)}
    const output=gl.getRenderTarget(),meter=d.post.meters[1-d.post.index],pixel=new Float32Array(4)
    try{gl.setRenderTarget(meter);gl.getContext().readPixels(0,0,1,1,gl.getContext().RGBA,gl.getContext().FLOAT,pixel)}
    finally{gl.setRenderTarget(output)}
    if(gl.getContext().getError()||!Number.isFinite(pixel[0]))throw Error('Native exposure read failed')
    const colors=Object.fromEntries(['pole','horizon','glow','cloudDark','cloudLight','starDir'].map(k=>[k,u[k].value.toArray()]))
    return{mode,weather:{...s},position:cam.position.toArray(),rotation:cam.quaternion.toArray(),fov:cam.fov,
     fog:[v.scene.fog.density,...v.scene.fog.color.toArray()],colors,overcast:u.overcast.value,drift:u.drift.value,
     formation:[u.cloudCover.value,u.cloudDensityBias.value,u.cloudFormationScale.value],
     waterShared:waters.length,waterLight:u.waterLight.value,exposure:pixel[0],postPasses:Object.keys(d.post.passes),calls:gl.info.render.calls,triangles:gl.info.render.triangles,
     png:capture?gl.domElement.toDataURL('image/png'):null}
   }
   return {start,seed:g.seed,chapter:g.i,hdr:d.postprocessing,crossing:g.field.crossing,actor:[g.p.x,g.p.z,g.p.hp,g.p.mana]}
  })
  assert.equal(setup.seed,234890);assert(setup.hdr)
  const frames=[]
  for(const [i,mode] of ['clear','rain','storm','fog'].entries()){
   // Keep exactly the same preceding world/shadow raster history for the
   // palette-only storm; avoiding earlier draws changed cached geometry.
   const draw=variant!=='palette'||mode!=='fog',capture=variant!=='palette'||mode==='storm'
   const frame=await page.evaluate(opts=>renderCloud(opts),{mode,time:4.5+i*3,draw,capture})
   if(!capture)continue
   const {png,...meta}=frame
   await writeFile(join(out,variant+'-'+mode+'.png'),Buffer.from(png.split(',')[1],'base64'))
   console.log(variant,mode,meta.formation,meta.calls,meta.triangles)
   frames.push(meta)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  all.push({variant,setup,frames})
  await writeFile(join(out,variant+'-proof.json'),JSON.stringify({variant,setup,frames},null,2))
  await page.context().close()
 }
 const [shown,palette,profile]=all
 const expected=[[.78,-.045,1.12],[1,.045,.74],[1,.045,.74],[.95,0,1]]
 const close=(a,b)=>Math.abs(a-b)<1e-9
 for(const v of [palette,profile])for(const key of ['seed','chapter','hdr','crossing','actor'])assert.deepEqual(shown.setup[key],v.setup[key])
 function samePhysical(a,b){
  for(const key of ['mode','position','rotation','fov','waterLight','waterShared','postPasses'])assert.deepEqual(a[key],b[key],a.mode+' '+key)
  for(const key of Object.keys(a.weather))if(typeof a.weather[key]==='number')assert(close(a.weather[key],b.weather[key]),a.mode+' '+key)
  else assert.equal(a.weather[key],b.weather[key],a.mode+' '+key)
  assert(close(a.drift,b.drift))
 }
 for(let i=0;i<shown.frames.length;i++){
  const a=shown.frames[i],b=profile.frames[i]
  samePhysical(a,b)
  assert(b.formation.every((v,j)=>close(v,expected[i][j])))
  if(a.mode==='clear'||a.mode==='fog'){
   for(const key of ['fog','colors','formation','overcast','calls','triangles'])assert.deepEqual(a[key],b[key],a.mode+' '+key)
  }
  if(a.mode==='rain'){
   assert(close(b.fog[0]/a.fog[0],.83));assert.deepEqual(a.fog.slice(1),b.fog.slice(1));assert.equal(b.overcast,1)
   assert.deepEqual(b.formation,shown.frames[2].formation)
   assert.notDeepEqual(a.colors.cloudDark,b.colors.cloudDark)
   console.log('Native rain optical density and visibility',{fog:[a.fog,b.fog],draws:[a.calls,b.calls],triangles:[a.triangles,b.triangles]})
  }
  if(a.mode==='storm'){
   assert.equal(a.weather.flash,0,'Must compare storm without lightning transient')
   const p=palette.frames[0];samePhysical(a,p)
   assert.deepEqual(a.formation,b.formation)
   assert(close(b.fog[0]/a.fog[0],.82))
   for(let j=1;j<4;j++)assert(close(b.fog[j]/a.fog[j],.46))
   assert.equal(p.fog[0],a.fog[0]);assert.deepEqual(p.fog.slice(1),b.fog.slice(1))
   assert.deepEqual(p.colors,b.colors)
   assert.equal(a.calls,p.calls);assert.equal(a.triangles,p.triangles)
   console.log('Native storm causal comparison',{shown:a.exposure,palette:p.exposure,full:b.exposure,triangles:[a.triangles,p.triangles,b.triangles],fog:[a.fog,b.fog]})
  }
 }
 await writeFile(join(out,'proof.json'),JSON.stringify(all,null,2));console.log('Native weather cloud A/B complete')
}finally{await browser.close()}
