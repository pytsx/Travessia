// Run against two independently built --test HTML files. This harness never
// adds a renderer, a release switch, a test climate or a replacement forest.
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'

const [base,candidate,out='output/playwright/oaks']=process.argv.slice(2)
assert(base&&candidate,'Expected baseline and candidate HTML paths')
const seed=234890,age=100000,warmups=12,count=60
await mkdir(out,{recursive:true})
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
// Optional Windows telemetry on the isolated browser processes. Resident
// working sets can double-count shared pages. GPU usage is process-wide.
async function memory(browser){
  if(process.platform!=='win32')return null
  const cdp=await browser.newBrowserCDPSession()
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo')
  const ids=processInfo.map(p=>p.id).filter(Number.isSafeInteger)
  try{
    const script=`
      $ids=@(${ids.join(',')})
      $processes=Get-Process -Id $ids -ErrorAction SilentlyContinue
      $gpu=Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory |
        Where-Object { $_.Name -match '^pid_([0-9]+)_' -and $ids -contains [int]$Matches[1] }
      [pscustomobject]@{
        workingSetBytes=($processes|Measure-Object WorkingSet64 -Sum).Sum
        gpuSharedBytes=($gpu|Measure-Object SharedUsage -Sum).Sum
        gpuDedicatedBytes=($gpu|Measure-Object DedicatedUsage -Sum).Sum
      } | ConvertTo-Json`
    return JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command',script],
      {windowsHide:true,timeout:30000,encoding:'utf8'}))
  }catch{return null}
}
const summarize=values=>{
  const a=values.slice().sort((a,b)=>a-b)
  return {mean:a.reduce((s,v)=>s+v,0)/a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.ceil(a.length*.95)-1]}
}
async function measure(name,path){
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--enable-precise-memory-info','--enable-gpu','--enable-webgl','--ignore-gpu-blocklist']})
  try{
    const page=await browser.newPage({offline:true,viewport:{width:960,height:540}})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,500))})
    page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,300))}})
    page.setDefaultTimeout(300000)
    await page.addInitScript(()=>{
      let state=131
      Math.random=()=>(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296
      const raf=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=fn=>raf(t=>{
        if(window.ready)return
        fn(t)
        if(window.lab?.view?.scene&&lab.game?.forestVisit&&document.querySelector('#loading')?.hidden)
          window.ready=performance.now()
      })
      Element.prototype.requestPointerLock=undefined
    })
    await page.goto(pathToFileURL(path).href)
    await page.getByText('Campanha',{exact:true}).first().click()
    await page.evaluate(data=>{
      Object.assign(lab.settings,{quality:1,cloudDetail:0,postprocessing:false,third:false,
        vol:0,music:0,voices:false,depthOfField:false,motionBlur:false})
      window.start=performance.now()
      void lab.begin(data)
    },{...fresh('Bosque'),origin:'fire',seeds:{0:seed,1:(seed+0x9e3779b9)>>>0},
      genesis:1,oakProfileVersion:1,genesisWindSeed:seed,genesisAge:age})
    await page.waitForFunction(()=>window.ready,undefined,{polling:200})
    const result=await page.evaluate(async({warmups,count})=>{
      const g=lab.game,v=lab.view,d=v.display,r=d.gl,cam=v.cam,gl=r.getContext()
      const debug=gl.getExtension('WEBGL_debug_renderer_info')
      const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null
      const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      const trees=g.forestVisit.manifest.trees
      const owners=trees.map(({source:s,variant,leaf})=>[s.x,s.y,s.z,s.r,s.h,s.spin,variant,leaf])
      const wind=6
      d.adapt=()=>1
      d.scale=1;d.resize()
      g.climate.set('clear')
      const phase=((12-(g.field.spec.hour??9)+24)%24)*(g.field.spec.daySeconds??360)/24
      const weather=g.climate.update(phase)
      weather.windTravel=wind
      cam.fov=59;cam.updateProjectionMatrix()
      cam.position.set(0,19,32)
      cam.lookAt(-19,12,8);cam.updateMatrixWorld(true)
      v.age=wind
      r.info.autoReset=false
      const pixel=new Uint8Array(4),times=[],triangles=[],calls=[],queries=[]
      for(let i=-warmups;i<count;i++){
        const query=timer&&i>=0?gl.createQuery():null
        if(query)gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
        r.info.reset()
        const t=performance.now()
        v.animateLevel(wind,0,cam)
        if(i===-warmups)v.animateLevel.daylight.invalidate()
        d.render(v.scene,cam)
        if(query)gl.endQuery(timer.TIME_ELAPSED_EXT)
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        if(i>=0){
          times.push(performance.now()-t)
          triangles.push(r.info.render.triangles)
          calls.push(r.info.render.calls)
          if(query)queries.push(query)
        }
      }
      const image=r.domElement.toDataURL('image/png'),camera=[...cam.position,...cam.quaternion,cam.fov]
      const views=[]
      for(const [eye,target] of [
        [[0,25,3],[-35,8,7]],[[3,14,24],[30,11,15]]
      ]){
        cam.position.set(...eye);cam.lookAt(...target);cam.updateMatrixWorld(true)
        v.animateLevel(wind,0,cam);v.animateLevel.daylight.invalidate()
        d.render(v.scene,cam)
        views.push(r.domElement.toDataURL('image/jpeg',.9))
      }
      await new Promise(resolve=>setTimeout(resolve,80))
      const gpuMs=timer&&!gl.getParameter(timer.GPU_DISJOINT_EXT)?
        queries.filter(q=>gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
          .map(q=>gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6):[]
      for(const q of queries)gl.deleteQuery(q)
      return {camera,views,hour:weather.hour,wind,
        width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,age:g.field.genesis.year,seed:g.seed,
        trees:owners.length,profiles:trees.filter(t=>t.source.oak).length,owners,
        loadMs:window.ready-window.start,heapBytes:performance.memory?.usedJSHeapSize,
        resources:{...r.info.memory},gpu,gpuMs,times,triangles,calls,image,error:gl.getError()}
    },{warmups,count})
    const {image,views,times,gpuMs,owners,triangles,calls,...data}=result
    for(const [i,view] of views.entries())
      await writeFile(out+'/'+name+'-'+i+'.jpg',Buffer.from(view.split(',')[1],'base64'))
    assert.deepEqual(errors,[])
    assert.equal(data.error,0)
    assert.equal(data.seed,seed)
    assert.equal(data.age,age)
    const png=Buffer.from(image.split(',')[1],'base64')
    await writeFile(out+'/'+name+'.png',png)
    const stats={...data,memory:await memory(browser),chrome:browser.version(),html:digest(await readFile(path)),image:digest(png),
      owners:digest(JSON.stringify(owners)),frameMs:summarize(times),fps:1000/summarize(times).mean,
      gpuMs:gpuMs.length===count?summarize(gpuMs):null,triangles:summarize(triangles),calls:summarize(calls)}
    console.log(name,stats)
    await writeFile(out+'/'+name+'.json',JSON.stringify({...stats,times,gpuMs,triangles,calls},null,2))
    return stats
  }finally{await browser.close()}
}
const reverse=process.env.REVERSE==='1'
const [a,b]=reverse
  ?[await measure('candidate',candidate),await measure('main',base)].reverse()
  :[await measure('main',base),await measure('candidate',candidate)]
for(const k of ['camera','hour','wind','age','seed','width','height','trees','owners','chrome','gpu'])
  assert.deepEqual(a[k],b[k],k)
assert(a.profiles===0&&b.profiles>0&&a.image!==b.image)
assert(a.width===960&&a.height===540&&a.triangles.mean>0)
const report={warmups,count,weather:'clear',reverse,main:a,candidate:b}
await writeFile(out+'/ab.json',JSON.stringify(report,null,2)+'\n')
if(process.env.REQUIRE_30==='1'){
  assert(b.gpu&&!/swiftshader|llvmpipe|software/i.test(b.gpu))
  assert(b.fps>=30&&b.frameMs.p95<=1000/30+.2,'Outside reference frame budget')
}
