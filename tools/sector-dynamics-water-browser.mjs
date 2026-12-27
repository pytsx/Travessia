import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {actorMeshes} from './optimize-actors.mjs'
const output=resolve('dist/sector-dynamics-water-proof');await mkdir(output,{recursive:true})
const dir=await mkdtemp(join(tmpdir(),'sector-dynamics-water-'));let browser
try{
 const {outputFiles}=await build({entryPoints:['tests/fixtures/sector-dynamics-water.js'],bundle:true,format:'esm',platform:'browser',target:'es2022',define:{__TEST__:'false'},loader:{'.gz':'binary','.webp':'dataurl'},plugins:[actorMeshes],write:false,minify:true})
 const file=join(dir,'index.html')
 await writeFile(file,'<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#172733;color:white;font:14px Arial}canvas{width:100vw;height:100vh;display:block}output{position:absolute;top:12px;left:12px;background:#14212de0;padding:9px;border-radius:5px}</style><canvas></canvas><output>Preparando setores…</output><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
 const p=await browser.newPage({offline:true,viewport:{width:800,height:480}}),errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
 const capture=async(name,tick)=>{await p.waitForFunction(t=>window.__sectorDynamicProof?.snapshot().ticks===t,tick,{timeout:90000});const s=await p.evaluate(()=>__sectorDynamicProof.snapshot());assert.equal(s.gl,0);assert.equal(s.resident.render,s.rigidTerrain);assert.equal(s.resident.render,s.capsuleTerrain);assert.ok(s.resident.render>0&&s.resident.render<=9);await p.screenshot({path:join(output,name+'.png')});return s}
 const first=await capture('01-active-water',40);assert.equal(first.active,true)
 await p.evaluate(()=>__sectorDynamicProof.advanceTo(105));const suspended=await capture('02-suspended',105);assert.equal(suspended.active,false);assert.equal(suspended.suspended,true)
 await p.evaluate(()=>__sectorDynamicProof.advanceTo(120));const waiting=await capture('03-still-suspended',120);assert.equal(waiting.active,false);assert.deepEqual(waiting.body,suspended.body)
 await p.evaluate(()=>__sectorDynamicProof.advanceTo(135));const resumed=await capture('04-restored',135);assert.equal(resumed.active,true);assert.equal(resumed.restored,true)
 await p.evaluate(()=>__sectorDynamicProof.advanceTo(195));const final=await capture('05-seam-crossed',195)
 assert.ok(final.actor[0]>64&&final.everRigidCross&&final.grounded);assert.ok(final.maxDepth>.15&&final.maxStep<.1)
 assert.ok(final.mirrorFrames>0&&final.mirrorSize[0]>1&&final.mirrorSize[1]>1&&final.pulseFrames>0,'actual native water reflection and ripples must render')
 const disposed=await p.evaluate(()=>__sectorDynamicProof.dispose());assert.equal(disposed.resident.render,0);assert.equal(disposed.rigidTerrain,0);assert.equal(disposed.ledger.active,0)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(join(output,'proof.json'),JSON.stringify({first,suspended,waiting,resumed,final,disposed,errors,network,acceleratedFixture:true,stagedCapture:true},null,2))
 console.log('Native sector dynamics + water WebGL/physics fixture PASS',JSON.stringify(final))
}finally{await browser?.close();await rm(dir,{recursive:true,force:true})}
