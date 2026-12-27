import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {actorMeshes} from './optimize-actors.mjs'
const output=resolve(process.env.STUDIO_SECTOR_OUTPUT||'dist/studio-sector-proof')
await mkdir(output,{recursive:true})
const dir=await mkdtemp(join(tmpdir(),'travessia-sector-native-'))
let browser
try{
 const {outputFiles}=await build({entryPoints:['tests/fixtures/studio-world-sectors.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',
  define:{__TEST__:'false'},loader:{'.gz':'binary','.webp':'dataurl'},plugins:[actorMeshes],write:false,minify:true})
 const file=join(dir,'index.html')
 await writeFile(file,'<!DOCTYPE html><meta charset="UTF-8"><style>body{margin:0;background:#172733;color:white;font:14px Arial}canvas{width:100vw;height:100vh;display:block}output{position:absolute;top:12px;left:12px;background:#14212de0;padding:9px;border-radius:5px}</style><canvas></canvas><output>Preparando setores nativos…</output><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
 const p=await browser.newPage({offline:true,viewport:{width:800,height:480}})
 const errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
 const capture=async(name,threshold)=>{
  await p.waitForFunction(t=>window.__sectorProof?.snapshot().ticks>=t,threshold,{timeout:90000})
  const s=await p.evaluate(()=>__sectorProof.snapshot());assert.equal(s.gl,0);assert.equal(s.resident.render,s.resident.physics);assert.ok(s.resident.render>0&&s.resident.render<=9)
  await p.screenshot({path:resolve(output,name+'.png')});return s
 }
 const first=await capture('01-resident-start',32)
 const middle=await capture('02-resident-crossing',1500)
 await p.waitForFunction(()=>window.__sectorProof?.snapshot().finished,{timeout:120000})
 const final=await p.evaluate(()=>__sectorProof.snapshot())
 await p.screenshot({path:resolve(output,'03-resident-arrival.png')})
 assert.ok(final.finished&&final.navTiles===16&&final.visited>=4&&final.resident.peak<=9&&final.resident.released>0)
 assert.ok(Math.hypot(final.body[0]-100,final.body[2]-100)<.15&&final.largest<.14&&final.worstY<.13)
 assert.equal(final.gl,0);assert.equal(final.resident.render,final.resident.physics)
 const disposed=await p.evaluate(()=>__sectorProof.dispose())
 assert.equal(disposed.render,0);assert.equal(disposed.physics,0);assert.equal(disposed.created,disposed.released)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(output,'proof.json'),JSON.stringify({first,middle,final,disposed,errors,network,acceleratedFixture:true},null,2))
 console.log('Native actual 256m streamed terrain/physics/render and global Detour PASS',JSON.stringify(final))
}finally{await browser?.close();await rm(dir,{recursive:true,force:true})}
