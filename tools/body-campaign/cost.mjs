import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {relative} from 'node:path'
const four=process.argv.includes('--four')
const previous=process.argv.includes('--compare-396')
const source='4fdf92b11d61567e7ad503de7a47d60dc832884c'
const baseline={name:'prior-actuation',setup(build){
  build.onLoad({filter:/[\\/]articulation[\\/](arm-reach|dynamics|response)\.js$/},({path})=>({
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
  args:['--enable-precise-memory-info','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const draw=process.argv.includes('--draw')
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
  const results=[]
  for(let pass=0;pass<(four?12:3);pass++)for(const n of four?[4]:[1,4,8])
  for(const mode of (pass+(n===4?1:0))%2?['integrated','plain']:['plain','integrated']){
    const old=mode==='plain'
    const r=await (old?prior:page).evaluate(list=>run(...list),[n,previous?'integrated':mode,draw])
    if(previous&&(r.actorsRecruited!==n||!r.hipRecovery))throw Error('Inactive benchmark')
    results.push({...r,pass,revision:old?(previous?source:'plain'):'candidate'})
    console.log(previous?(old?'#396':'candidate'):mode,n,r.ms,r.submit,r.actorsRecruited,r.hipRecovery)
    writeFileSync(dir+'/'+(previous?'paired-':'')+ (four?'four':draw?(process.argv.includes('--repeat')?'render-repeat':'render'):'physics')+'.json',JSON.stringify({browser:b.version(),results}))
  }
}finally{await b.close()}
