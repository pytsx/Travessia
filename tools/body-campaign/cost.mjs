import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
const {outputFiles}=await build({entryPoints:['tools/body-campaign/scaling.mjs'],bundle:true,format:'esm',
  define:{__TEST__:'false'},write:false,minify:true,plugins:[actorMeshes],loader:{'.gz':'binary','.webp':'dataurl'}})
mkdirSync('dist/body-campaign',{recursive:true})
writeFileSync('dist/body-campaign/cost.html','<!doctype html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:150000,
  args:['--enable-precise-memory-info','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const draw=process.argv.includes('--draw')
try{
  const page=await b.newPage({offline:true})
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(pathToFileURL('dist/body-campaign/cost.html').href)
  await page.waitForFunction(()=>!!window.run,undefined,{timeout:60000})
  const results=[]
  for(let pass=0;pass<3;pass++)for(const n of [1,4,8])
  for(const mode of (pass+(n===4?1:0))%2?['integrated','plain']:['plain','integrated']){
    const r=await page.evaluate(list=>run(...list),[n,mode,draw])
    results.push({...r,pass})
    console.log(mode,n,r.ms,r.submit,r.states)
    writeFileSync('dist/body-campaign/'+(draw?(process.argv.includes('--repeat')?'render-repeat':'render'):'physics')+'.json',JSON.stringify({browser:b.version(),results}))
  }
}finally{await b.close()}
