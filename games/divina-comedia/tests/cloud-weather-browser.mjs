// Native real Selva sky/water A/B on the same test HTML, fixed climate clock
// and camera. The query enables only the candidate cloud profile in test builds.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve('dist/cloud-weather-proof');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const all=[]
 for(const variant of ['legacy','profile']){
  const page=await newNativeAudioPage(browser,{viewport:{width:1100,height:680},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.cloudProofFrozen)fn(t)})})
  const url=pathToFileURL(resolve(process.env.CLOUD_WEATHER_HTML??'dist/test-index.html'))
  if(variant==='profile')url.searchParams.set('cloudProfile','weather')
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
   window.renderCloud=({mode,time})=>{
    g.climate.set(mode)
    const s=g.climate.state
    // Advance the existing climate in fixed increments to the same exact end
    // time, without advancing player/mission or inventing weather values.
    const n=Math.floor((time-s.time)*60+1e-7),from=s.time
    for(let i=1;i<=n;i++)g.climate.update(Math.min(time,from+i/60))
    g.climate.update(time)
    v.animateLevel(time,0,cam);d.post?.reset()
    const gl=d.gl;gl.info.autoReset=false
    for(let i=0;i<8;i++){gl.info.reset();d.render(v.scene,cam);const e=gl.getContext().getError();if(e)throw Error('Native GL '+e)}
    const colors=Object.fromEntries(['pole','horizon','glow','cloudDark','cloudLight','starDir'].map(k=>[k,u[k].value.toArray()]))
    return{mode,weather:{...s},position:cam.position.toArray(),rotation:cam.quaternion.toArray(),fov:cam.fov,
     fog:[v.scene.fog.density,...v.scene.fog.color.toArray()],colors,overcast:u.overcast.value,drift:u.drift.value,
     formation:[u.cloudCover.value,u.cloudDensityBias.value,u.cloudFormationScale.value],
     waterShared:waters.length,waterLight:u.waterLight.value,calls:gl.info.render.calls,triangles:gl.info.render.triangles,
     png:gl.domElement.toDataURL('image/png')}
   }
   return {start,seed:g.seed,chapter:g.i,hdr:d.postprocessing,crossing:g.field.crossing,actor:[g.p.x,g.p.z,g.p.hp,g.p.mana]}
  })
  assert.equal(setup.seed,234890);assert(setup.hdr)
  const frames=[]
  for(const [i,mode] of ['clear','rain','storm','fog'].entries()){
   const {png,...meta}=await page.evaluate(opts=>renderCloud(opts),{mode,time:4.5+i*3})
   await writeFile(join(out,variant+'-'+mode+'.png'),Buffer.from(png.split(',')[1],'base64'))
   console.log(variant,mode,meta.formation,meta.calls,meta.triangles)
   frames.push(meta)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  all.push({variant,setup,frames})
  await page.context().close()
 }
 const [legacy,profile]=all
 const expected=[[.78,-.045,1.12],[.95,.02,.88],[1,.045,.74],[.95,0,1]]
 for(const key of ['seed','chapter','hdr','crossing','actor'])assert.deepEqual(legacy.setup[key],profile.setup[key])
 for(let i=0;i<legacy.frames.length;i++){
  const a=legacy.frames[i],b=profile.frames[i]
  for(const key of ['mode','position','rotation','fov','fog','colors','overcast','waterLight','waterShared','calls','triangles'])assert.deepEqual(a[key],b[key],a.mode+' '+key)
  for(const key of Object.keys(a.weather))if(typeof a.weather[key]==='number')assert(Math.abs(a.weather[key]-b.weather[key])<1e-9,a.mode+' '+key)
  else assert.equal(a.weather[key],b.weather[key],a.mode+' '+key)
  assert(Math.abs(a.drift-b.drift)<1e-9)
  assert.deepEqual(a.formation,[1,0,1])
  assert(b.formation.every((v,j)=>Math.abs(v-expected[i][j])<1e-10))
 }
 await writeFile(join(out,'proof.json'),JSON.stringify(all,null,2));console.log('Native weather cloud A/B complete')
}finally{await browser.close()}
