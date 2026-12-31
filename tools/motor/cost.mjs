// Instrument only the benchmark bundle. Clocks never enter shipped inference.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs'
const dir=process.env.OUT??'dist/final'
mkdirSync(dir,{recursive:true})
const profile={name:'motor-profile',setup(b){
  b.onLoad({filter:/motor-policy\.js$/},({path})=>{
    const contents=readFileSync(path,'utf8')
      .replace('const action=motorOutput(policy.weights,x)',`
        const begin=performance.now(), action=motorOutput(policy.weights,x)
        meter.network+=performance.now()-begin;meter.axes++`)
      .replace('return {prepare,apply,status:',`
        function watch(fn,k){return function(...a){
          const t=performance.now(),out=fn(...a)
          meter[k]+=performance.now()-t
          if(fn===prepare&&active)meter.active++
          return out
        }}
        return {prepare:watch(prepare,'prepare'),apply:watch(apply,'apply'),status:`)
    if(!contents.includes('meter.active'))throw Error('Missing measurement hook')
    return {contents,loader:'js'}
  })
}}
const {outputFiles}=await build({entryPoints:['tools/body-campaign/scaling.mjs'],bundle:true,format:'esm',
  define:{__TEST__:'false',__REAR_SIDE__:'true'},write:false,minify:true,plugins:[profile,actorMeshes],
  loader:{'.gz':'binary','.webp':'dataurl'}})
const file=dir+'/cost.html'
writeFileSync(file,'<!doctype html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
const native=process.argv.includes('--native')
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-precise-memory-info','--use-gl=angle',
  ...(native?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'])]})
try{
  const p=await b.newPage({offline:true})
  p.on('pageerror',e=>console.error(e.message))
  await p.goto(pathToFileURL(file).href)
  await p.waitForFunction(()=>!!window.run,undefined,{timeout:90000})
  const renderer=await p.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  if(native&&(!/Direct3D11/i.test(renderer)||/SwiftShader|Microsoft Basic|WARP/i.test(renderer)))throw Error(renderer)
  const c=await p.context().newCDPSession(p)
  await c.send('Performance.enable',{timeDomain:'threadTicks'})
  const time=async()=>(await c.send('Performance.getMetrics')).metrics.find(x=>x.name==='ThreadTime').value
  const results=[]
  async function test(n,key,sample=false){
    const m=key?JSON.parse(readFileSync('docs/articulated/neural/'+key+'.json')):null
    const start=await time()
    const r=await p.evaluate(async({n,m,sample})=>{
      window.meter={network:0,prepare:0,apply:0,axes:0,active:0}
      const result=await window.run(n,'integrated',false,sample,m,540)
      return {...result,meter}
    },{n,m,sample})
    r.threadMs=((await time())-start)*1000
    if(!r.release||r.active+r.idle!==n||!r.hipRecovery)throw Error('Invalid acquisition')
    return {...r,key:key??'base'}
  }
  await test(1,'candidate')
  for(let pass=0;pass<3;pass++)for(const n of [1,8,32]){
    const keys=process.env.RESPONSIVE?[null,'responsive']:[null,'candidate','late','plateau']
    for(let i=0;i<keys.length;i++){
      const r=await test(n,keys[(i+pass)%keys.length],pass===2)
      results.push({...r,pass})
      console.log(pass,n,r.key,r.ms,r.threadMs/r.duration,r.meter.axes)
      writeFileSync(dir+'/cost.json',JSON.stringify({browser:b.version(),renderer,results}))
    }
  }
}finally{await b.close()}
