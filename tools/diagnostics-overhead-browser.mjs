// Native offline F9 export and fixed-scene instrumentation A/B.
// CPU submission observations are not hardware FPS nor a GPU benchmark.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../games/divina-comedia/src/memoria.js'

const out=resolve(process.env.DIAGNOSTICS_OUT??'dist/diagnostics-native');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:1000,height:640},offline:true,acceptDownloads:true}),issues=[],network=[]
 page.setDefaultTimeout(120000)
 page.on('pageerror',e=>issues.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))issues.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.diagFrozen)fn(t)})})
 const url=pathToFileURL(resolve('dist/test-index.html'));url.searchParams.set('fps','1')
 await page.goto(url.href,{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>window.lab?.monitor)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Diagnóstico offline',true),seeds:{0:234890}})
 await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 await page.waitForFunction(()=>lab.monitor.stats.frames>=8)
 const before=await page.evaluate(()=>({third:lab.settings.third,post:lab.view.display.postprocessing,frames:lab.monitor.stats.frames}))
 await page.keyboard.press('v');await page.waitForFunction(v=>lab.settings.third!==v,before.third)
 await page.keyboard.press('b');await page.waitForFunction(v=>lab.view.display.postprocessing!==v,before.post)
 const afterToggle=await page.evaluate(()=>lab.monitor.stats.frames)
 await page.waitForFunction(n=>lab.monitor.stats.frames>=n+8,afterToggle)
 const download=page.waitForEvent('download');await page.keyboard.press('F9');const file=await download
 const report=JSON.parse(await readFile(await file.path(),'utf8'))
 assert.equal(report.game,'divina-comedia');assert.equal(report.version,2);assert.equal(report.revision,4);assert.deepEqual(report.gpuPasses,{});assert.equal(report.detailed,true)
 assert.ok(report.frames>=16);assert.equal(report.renderGroups.reduce((n,g)=>n+g.frames,0),report.frames)
 assert.equal(report.renderGroups.reduce((n,g)=>n+g.missed,0),report.missed)
 assert.equal(report.budget.denominator,report.frames);assert.equal(report.budget.targets[1].above,report.missed)
 assert.ok(report.renderGroups.some(g=>g.context.post===true)&&report.renderGroups.some(g=>g.context.post===false))
 assert.ok(report.renderGroups.some(g=>g.context.camera==='1p')&&report.renderGroups.some(g=>g.context.camera==='3p'))
 assert.ok(report.renderGroups.filter(g=>!g.context.overflow).every(g=>g.context.width>0&&g.context.internalWidth>0))
 assert.ok(report.resources.samples.some(s=>s.estimate?.rendererCounts?.geometries>=0))
 assert.ok(report.resources.samples.length<=16&&report.stalls.length<=report.stallCapacity)
 assert.ok(report.p50FrameMs<=report.p95FrameMs&&report.p95FrameMs<=report.p99FrameMs)
 assert.ok(report.gpu.count===0?report.gpu.mean===null:report.gpu.mean>=0)
 assert.ok(!JSON.stringify(report).includes('containerSrc'))
 await writeFile(join(out,'f9-synthetic-session.json'),JSON.stringify(report,null,2))
 console.log('Native actual F9',JSON.stringify({frames:report.frames,groups:report.renderGroups.map(g=>({context:g.context,frames:g.frames,missed:g.missed})),gpu:report.gpu,memory:report.memory,resources:report.resources.count}))
 // Separate controlled A/B: same native world and actual camera, no game
 // ticks, no settings changes within paired submissions. Exclude real F9.
 const setup=await page.evaluate(()=>{
  window.diagFrozen=true
  const g=lab.game,v=lab.view,d=v.display,m=lab.monitor,cam=v.cam
  d.adapt=()=>1;d.scale=1;d.setPostprocessing(true);d.resize(1)
  d.setOpticalPreferences?.({depthOfField:false,motionBlur:false})
  const state=()=>JSON.stringify({seed:g.seed,time:g.time,actor:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],camera:cam.position.toArray(),rotation:cam.quaternion.toArray(),climate:g.climate.state,fog:[v.scene.fog.density,...v.scene.fog.color.toArray()]})
  // Warm the re-enabled HDR target/programs before measured A/B.
  m.setEnabled(false)
  for(let i=0;i<3;i++)d.render(v.scene,cam)
  const initial=state()
  window.diagBatch=enabled=>{
   m.setEnabled(enabled);m.reset('divina-comedia');d.post.reset()
   const values=[]
   for(let i=0;i<8;i++){
    const start=performance.now()
    m.begin(start,true,start,{mode:'fixed-diagnostic',map:g.i,camera:'1p',quality:1,post:true})
    d.render(v.scene,cam);m.end()
    const ms=performance.now()-start
    if(d.gl.getContext().getError())throw Error('Native GL error')
    values.push(ms)
   }
   const end=performance.now();m.begin(end,false,end)
   if(state()!==initial)throw Error('Frozen source changed')
   const r=m.report()
   return {enabled,values,mean:values.reduce((a,b)=>a+b,0)/values.length,recorded:r.frames,resources:r.resources.count,gpu:r.gpu.count,heap:r.heapBytes}
  }
  return JSON.parse(initial)
 })
 const batches=[]
 for(const enabled of [false,true,true,false]){
  const result=await page.evaluate(enabled=>diagBatch(enabled),enabled);batches.push(result);console.log('Native submission batch',JSON.stringify(result))
 }
 assert.deepEqual(batches.map(b=>b.recorded),[0,8,8,0])
 assert.deepEqual(batches.filter(b=>!b.enabled).map(b=>b.resources),[0,0])
 assert.ok(batches.filter(b=>b.enabled).every(b=>b.resources>0))
 assert.deepEqual(issues,[]);assert.deepEqual(network,[])
 await writeFile(join(out,'overhead-proof.json'),JSON.stringify({setup,batches,issues,network,notes:'Native software-rendered CPU wall submission observations; not an isolated driver or hardware FPS measurement.'},null,2))
 console.log('Native diagnostics A/B and F9 complete')
}finally{await browser.close()}
