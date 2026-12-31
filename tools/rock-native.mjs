// Offline inspection on the expedition's real game scene. Use a fixed clock
// so paired draws agree even when a software rasterizer takes seconds.
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'

const [type='shale',folder='temp/rocks',html='dist/test-index.html',frames='16']=process.argv.slice(2)
const n=Number(frames)
assert.ok(Number.isInteger(n)&&n>=0&&n<=512&&['reference','shale','tuff'].includes(type))
const history=process.env.ROCK_PROJECT?JSON.parse(readFileSync(process.env.ROCK_PROJECT)):undefined
const moss=!process.argv.includes('--bare'),erosion=!process.argv.includes('--intact')
const out=resolve(folder,type)
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
 args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--enable-precise-memory-info']})
try{
 const errors=[],rows=[]
 const page=await newNativeAudioPage(browser,{viewport:{width:800,height:500},offline:true})
 page.setDefaultTimeout(420000)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,900))})
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/.test(m.text())){
   errors.push(m.text());console.error(m.text().slice(-1700))}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(()=>{
     if(window.still)return
     fn(0)
     if(window.arm&&!lab.film&&lab.game?.mode==='play'&&document.querySelector('#loading').hidden)window.still=true
   })
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
 })
 const url=pathToFileURL(resolve(html))
 url.searchParams.set('matter','2')
 url.searchParams.set('relations','1')
 const start=performance.now()
 await page.goto(url.href)
 await page.getByRole('button',{name:'Campanha',exact:true}).click()
 await page.evaluate(data=>{
    Object.assign(lab.settings,{quality:2,third:false,postprocessing:true,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false})
    window.arm=true
    void lab.begin(data)
 },{...fresh('Expedição'),seeds:{0:234890},rockStudy:{type,chapter:0,weather:'clear',history,moss,erosion}})
 console.log('Opening',type)
 await page.waitForFunction(()=>window.still||window.failed,null,{polling:100})
 const loadMs=performance.now()-start
 const meta=await page.evaluate(()=>{
  const g=lab.game,v=lab.view,d=v.display,r=d.gl,cam=v.cam,scene=v.scene,o=g.inspection
  const gl=r.getContext(),pixel=new Uint8Array(4)
  d.adapt=()=>1;d.scale=1;d.resize(1)
  d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  g.climate.set('clear')
  const phase=3
  const weather=g.climate.update(phase)
  weather.windTravel=6;v.age=6
  g.environment.update(60,0)
  r.info.autoReset=false
  const backend=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  const limits=[gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),gl.getParameter(gl.MAX_VERTEX_ATTRIBS)]
  window.programs=()=>r.info.programs.map(({program:p})=>{
   if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Shader failed')
   let samplers=0,slots=0
   const names=[]
   for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const u=gl.getActiveUniform(p,i)
    if([gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_CUBE_SHADOW,gl.INT_SAMPLER_2D,gl.UNSIGNED_INT_SAMPLER_2D].includes(u.type)){
     samplers+=u.size;names.push(u.name)
    }
   }
   for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);i++){
    const a=gl.getActiveAttrib(p,i)
    if(gl.getAttribLocation(p,a.name)>=0)slots+=a.size*(a.type===gl.FLOAT_MAT4?4:a.type===gl.FLOAT_MAT3?3:1)
   }
   return {slots,samplers,names}
  })
  const passes=[],draw=r.render
  let depth=0
  r.render=function(s,c){
   const target=r.getRenderTarget(),calls=r.info.render.calls,tris=r.info.render.triangles,t0=performance.now()
   const pass={depth:depth++,kind:s===scene?(c===cam?'world':c.isOrthographicCamera?'shadow':'reflection'):'post',width:target?.width??gl.drawingBufferWidth,height:target?.height??gl.drawingBufferHeight}
   passes.push(pass)
   try{return draw.call(this,s,c)}
   finally{
    depth--
    Object.assign(pass,{submitMs:performance.now()-t0,calls:r.info.render.calls-calls,triangles:r.info.render.triangles-tris})
   }
  }
  const record=g.outcrops?.rocks.get(o)
  window.frameAt=async({index,distance,label,warm})=>{
   const wet=label==='wet',shade=label==='shade'
   if(wet){
    g.climate.set('rain')
    for(let i=1;i<=32;i++){
     g.climate.update(phase+i)
     g.materialState.step()
     g.environment.update(1,g.climate.state.rain)
    }
    g.climate.set('clear')
    g.climate.update(phase+36)
   }
   if(shade)g.climate.update(phase+(g.field.spec.daySeconds??360)*.21)
   cam.fov=58
   cam.updateProjectionMatrix()
   const h=o.y+.55*o.h
   const a=-1.09
   if(label==='horizon'){
    cam.position.set(-38,34,-10)
    cam.lookAt(-71,28,-14)
   }else if(label==='sun'){
    const q=g.scenery.find(b=>b.kind==='rock'&&Math.abs(b.x-38.01)<.02&&b.z< -57)
    cam.position.set(q.x+1.72,q.y+.55*q.h+1.09,q.z-1.97)
    cam.lookAt(q.x,q.y+.55*q.h,q.z)
   }else{
    // Fixed origin and bearing across lithologies. 1.23 m horizontal
    // is the outermost centre-ray contact of the two test formations.
    const radius=1.23+distance/Math.hypot(1,.32)
    cam.position.set(o.x+Math.cos(a)*radius,h+.32*radius,o.z+Math.sin(a)*radius)
    cam.lookAt(o.x,h,o.z)
   }
   cam.updateMatrixWorld(true)
   const stamp=wet?7:shade?8:6
   const before=performance.now()
   if(warm)for(let j=0;j<10;j++){
      v.animateLevel(stamp,0,cam,false)
      await Promise.resolve()
      await Promise.resolve()
   }
   v.animateLevel(stamp,1/30,cam,false)
   if(warm)v.animateLevel.daylight.invalidate()
   d.post.reset()
   const prepareMs=performance.now()-before
   passes.length=0
   r.info.reset()
   const start=performance.now()
   d.render(scene,cam)
   const submitMs=performance.now()-start
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
   const ms=performance.now()-start
   if(gl.getError()!==gl.NO_ERROR)throw Error('GL invalid')
   return {index,label,distance,ms,submitMs,prepareMs,passes,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
    camera:[...cam.position,...cam.quaternion,cam.fov],...r.info.render,...r.info.memory,
    sun:v.animateLevel.daylight.sun.intensity,wet:g.environment.moistureAt(o),rain:g.materialRegion.port.rainAt(o),hour:g.climate.state.hour,heap:performance.memory?.usedJSHeapSize,
    shot:r.domElement.toDataURL('image/png')}
  }
  return {backend,limits,seed:g.seed,quality:lab.settings.quality,weather:[weather.hour,weather.rain,weather.wind,weather.cloud],
   player:[g.p.x,g.p.y,g.p.z],o,history:record?.formation.history,stats:g.outcrops?.stats}
 })
 console.log('Ready',loadMs,meta)
 assert.deepEqual(errors,[])
 meta.moss=moss;meta.erosion=erosion;meta.revision=history?.revision
 const shots=[['horizon',33.78],['sun',1.4],['wide',6],['face',1.85],['inspect',1],['close',.35]]
 if(n>1)for(let i=0;i<n;i++)shots.push(['run',.35+6*(1-i/(n-1))])
 if(n!==0)shots.push(['wet',1],['shade',1])
 for(const [index,[label,distance]] of shots.entries()){
  const {shot,...row}=await page.evaluate(frame=>frameAt(frame),{index,distance,label,warm:label!=='run'||index===6})
  rows.push(row)
  const name=label==='run'?String(index-6).padStart(3,'0'):label
  writeFileSync(join(out,name+'.png'),Buffer.from(shot.split(',')[1],'base64'))
  console.log(type,name,row.ms,row.calls,row.triangles,row.wet)
  assert.deepEqual(errors,[])
 }
 const programs=await page.evaluate(()=>programs())
 writeFileSync(join(out,'proof.json'),JSON.stringify({type,loadMs,meta,rows,programs,errors},null,2))
 assert.ok(programs.some(p=>p.names.includes('stoneMap'))===(type!=='reference'))
}finally{await browser.close()}
