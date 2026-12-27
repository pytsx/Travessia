// Build a self-contained, texture-free native proof and (optionally) capture
// real WebGL frames at fixed presentation ticks. No game simulation or audio.
import {build} from 'esbuild'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const out=resolve(process.env.VFX_CONTENT_OUT??'dist/vfx-content-preview')
await mkdir(out,{recursive:true})
const result=await build({entryPoints:['tools/vfx-content-preview.js'],bundle:true,write:false,minify:true,target:'es2022',format:'iife'})
const licence=await readFile('node_modules/three/LICENSE','utf8')
const bundle=result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const page=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Travessia · quatro receitas de VFX</title>
<style>*{box-sizing:border-box} body{margin:0;background:#111821;color:#e9eef4;font:16px system-ui,sans-serif}main{max-width:920px;margin:auto}header{display:flex;align-items:center;gap:12px;padding:12px 10px;justify-content:space-between}header strong{font-size:18px}select,button{color:inherit;background:#263543;border:1px solid #435565;border-radius:6px;padding:7px 10px;font:inherit}canvas{display:block;width:100%;height:auto}footer{padding:12px}h2{margin:0 0 5px;font-size:20px}p{margin:0 0 5px;color:#c4d0dc}output{font-size:13px;color:#91a9ba}</style>
<main><header><strong>Travessia · VFX nativo</strong><span><select id="recipe" aria-label="Receita"></select> <button id="repeat">Repetir</button></span></header>
<canvas width="920" height="560"></canvas><footer><h2 id="title"></h2><p id="note"></p><output id="status"></output></footer>
<details><summary>Licença Three.js</summary><pre>${licence.replaceAll('&','&amp;').replaceAll('<','&lt;')}</pre></details></main><script>${bundle}</script></html>`
const html=join(out,'preview.html');await writeFile(html,page)
console.log('Offline native content preview',html,Buffer.byteLength(page))
if(!process.argv.includes('--capture'))process.exit(0)
const {chromium}=await import('playwright-core')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[],receipts=[]
try{
 const tab=await browser.newPage({viewport:{width:920,height:716},offline:true,deviceScaleFactor:1})
 tab.on('pageerror',e=>errors.push(e.message));tab.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 tab.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await tab.goto(pathToFileURL(html).href)
 await tab.waitForFunction(()=>window.vfxContentProof)
 await tab.evaluate(()=>vfxContentProof.manual())
 const cases={'stone-impact':[7,15,27],'metal-contact':[3,8,17],'water-splash':[7,16,31],'steam-vent':[25,57,102]}
 for(const [id,frames] of Object.entries(cases)){
  await tab.evaluate(id=>vfxContentProof.start(id),id)
  let previous=0
  for(const frame of frames){
   const stats=await tab.evaluate(n=>{vfxContentProof.step(n);return vfxContentProof.stats()},frame-previous)
   previous=frame
   assert.equal(stats.glError,0);assert.ok(stats.drawCalls>0,id+' must render actual VFX')
   assert.ok(Object.entries(stats).filter(([k])=>k.startsWith('dropped')).every(([,n])=>n===0))
   await tab.screenshot({path:join(out,id+'-'+frame+'.png')})
   receipts.push({id,frame,...stats})
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(join(out,'proof.json'),JSON.stringify({frames:receipts,errors,network},null,2))
 console.log('Native content WebGL proof PASS',receipts.length,'frames')
 await tab.close()
}finally{await browser.close()}
