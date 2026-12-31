import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {relative} from 'node:path'
const native=process.argv.includes('--native')
const base=process.argv.find(a=>a.startsWith('--base='))?.slice(7)
if(base&&!/^[a-f0-9]{7,40}$/.test(base))throw Error('Expected a commit ID')
const previous=!!base||process.argv.includes('--compare-396')
const source=base??'4fdf92b11d61567e7ad503de7a47d60dc832884c'
const baseline={name:'prior-actuation',setup(build){
  build.onLoad({filter:base?/[\\/]engine[\\/]src[\\/](articulated-contacts|rigid-bodies|articulation[\\/](dynamics|controller|response|intent))\.js$/:/[\\/]articulation[\\/](arm-reach|dynamics|response)\.js$/},({path})=>({
    contents:execFileSync('git',['show',source+':'+relative(process.cwd(),path).replaceAll('\\','/')],{encoding:'utf8'}),loader:'js'
  }))
}}
const dir='dist/body-campaign'
mkdirSync(dir,{recursive:true})
for(const baselineMode of previous?[true,false]:[false]){
  const {outputFiles}=await build({entryPoints:['tools/body-campaign/scaling.mjs'],bundle:true,format:'esm',
    define:{__TEST__:'false',__REAR_SIDE__:String(previous)},write:false,minify:true,plugins:baselineMode?[baseline,actorMeshes]:[actorMeshes],loader:{'.gz':'binary','.webp':'dataurl'}})
  writeFileSync(dir+(baselineMode?'/prior.html':'/cost.html'),'<!doctype html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
}
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:150000,
  args:['--enable-precise-memory-info','--use-gl=angle',...(native?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--disable-audio-output']})
const draw=process.argv.includes('--draw')
const sample=process.argv.includes('--sample-render')
if(sample&&draw)throw Error('Use one rendering mode')
try{
  async function open(file){
    const page=await b.newPage({offline:true})
    page.on('pageerror',e=>console.error(e.message))
    await page.goto(pathToFileURL(dir+'/'+file+'.html').href)
    await page.waitForFunction(()=>!!window.run,undefined,{timeout:60000})
    return page
  }
  const page=await open('cost'),prior=previous?await open('prior'):page
  // Warm the JIT and the solver on disposable leases. In a measured
  // acquisition the impulse must precede the first Rapier step.
  if(previous)for(const tab of [prior,page])await tab.evaluate(render=>run(1,'integrated',render),draw)
  const renderer=await page.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)})
  if(native&&(!/Direct3D11/i.test(renderer)||/SwiftShader|Microsoft Basic|WARP/i.test(renderer)))throw Error(renderer)
  // CPU time on the renderer main thread excludes waiting for a core.
  // Keep wall-clock distributions independently, including any stalls.
  const sessions=new Map()
  if(process.argv.includes('--thread'))for(const tab of new Set([prior,page])){
    const c=await tab.context().newCDPSession(tab)
    await c.send('Performance.enable',{timeDomain:'threadTicks'})
    sessions.set(tab,async()=>{
      const data=await c.send('Performance.getMetrics')
      return data.metrics.find(x=>x.name==='ThreadTime').value
    })
  }
  const results=[]
  for(let pass=0;pass<3;pass++)for(const n of [1,8,32])
  for(const mode of (pass+(n===8?1:0))%2?['integrated','plain']:['plain','integrated']){
    const old=mode==='plain'
    const tab=old?prior:page,timer=sessions.get(tab),start=await timer?.()
    const r=await tab.evaluate(list=>run(...list),[n,previous?'integrated':mode,draw,sample])
    if(timer)r.threadMs=((await timer())-start)*1000
    if(previous&&(r.actorsRecruited!==r.active||r.active+r.idle!==n||!r.hipRecovery))throw Error('Inactive benchmark')
    results.push({...r,pass,revision:old?(previous?source:'plain'):'candidate'})
    console.log(previous?(old?source:'candidate'):mode,n,r.ms,r.submit,r.actorsRecruited,r.hipRecovery)
    writeFileSync(dir+'/'+(previous?'paired-':'')+(sessions.size?'thread-':'')+(sample?'sample-render':draw?(process.argv.includes('--repeat')?'render-repeat':'render'):'physics')+'.json',JSON.stringify({browser:b.version(),renderer,results}))
  }
}finally{await b.close()}
