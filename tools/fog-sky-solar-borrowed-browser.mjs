import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const out=resolve(process.env.FOG_PROOF_DIR??'dist/fog-exact-borrowed');mkdirSync(out,{recursive:true})
const bundle=await build({entryPoints:['tools/fog-sky-solar-borrowed-probe-entry.mjs'],bundle:true,write:false,format:'iife',define:{__TEST__:'true'}})
const html=resolve(out,'probe.html');writeFileSync(html,'<!doctype html><body><script>'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({offline:true}),errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
 await page.goto(pathToFileURL(html).href)
 await page.waitForFunction(()=>window.probe)
 const r=await page.evaluate(()=>window.probe)
 assert.equal(r.gl,0);assert.deepEqual(errors,[]);assert.ok(r.packedIndependent&&r.materials===4)
 const exact=r.programs.find(p=>p.names?.includes('fogSkyMap')&&p.names?.includes('terrainDepositNormal'))
 assert.ok(exact&&exact.fragment<=16&&exact.vertex<=16&&exact.names.length<=32)
 assert.ok(exact.names.includes('terrainMoistureGrid')&&exact.names.includes('solarMist')&&exact.names.includes('solarDepth'))
 assert.ok(!exact.names.some(n=>n==='terrainDepositRoughness'||n==='terrainTrailRoughness'||n==='roughnessMap'))
 writeFileSync(resolve(out,'borrowed.png'),Buffer.from(r.png.split(',')[1],'base64'));delete r.png
 writeFileSync(resolve(out,'receipt.json'),JSON.stringify(r,null,2));console.log('borrowed exact native PASS',exact)
}finally{await browser.close()}
