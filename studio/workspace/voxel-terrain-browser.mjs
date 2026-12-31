// Production Studio workspace + published offline HTML; same renderer and
// same public voxel core. No injected world, native state mutation or test hook.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {blank} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.VOXEL_STUDIO_PROOF??'dist/voxel-studio-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function open(file,label){
 const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:800}})
 page.setDefaultTimeout(150000)
 await traceFramebuffers(page,label)
 page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',e.message)})
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text())){errors.push(m.text());console.error('NATIVE ERROR',m.text())}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.goto(pathToFileURL(resolve(file)).href)
 return page
}
async function load(page,doc){
 const revision=await page.evaluate(()=>document.getElementById('lab-panel').workspacePort.snapshot().revision)
 await page.setInputFiles('#lab-file',{name:'voxel.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await page.waitForFunction(rev=>document.querySelector('#lab-status')?.hasAttribute('data-error')||document.getElementById('lab-panel').workspacePort.snapshot().revision>rev,revision)
 assert.equal(await page.locator('#lab-status').getAttribute('data-error'),null,await page.textContent('#lab-status'))
}
async function download(page,button){
 const [file]=await Promise.all([page.waitForEvent('download'),page.click(button)]);assert.equal(await file.failure(),null);return file
}
const save=async page=>JSON.parse(await readFile(await(await download(page,'#lab-save')).path(),'utf8'))
const position=async page=>{const s=await page.locator('#lab-player-position').evaluate(el=>el.value),m=s.match(/X (-?\d+(?:\.\d+)?) · Altura (-?\d+(?:\.\d+)?) · Z (-?\d+(?:\.\d+)?)/);assert.ok(m,s);return m.slice(1).map(Number)}
async function move(page){
 const before=await position(page)
 await page.bringToFront();await page.focus('#lab-canvas')
 await page.waitForFunction(()=>document.hasFocus()&&document.activeElement?.id==='lab-canvas',{},{timeout:10000})
 await page.keyboard.down('KeyD')
 try{await page.waitForFunction(x=>{const m=document.querySelector('#lab-player-position')?.value.match(/X (-?\d+(?:\.\d+)?)/);return m&&Math.abs(Number(m[1])-x)>.55},before[0],{timeout:20000})}
 catch(error){
  const state=await page.evaluate(()=>({position:document.querySelector('#lab-player-position')?.value,motion:{...document.querySelector('#lab-player-motion')?.dataset},focus:document.hasFocus(),active:document.activeElement?.id,status:document.querySelector('#lab-status')?.textContent,workspace:document.getElementById('lab-panel')?.workspacePort?.snapshot()}))
  console.error('MOVE FAILED',JSON.stringify({before,state,errors,network}));await writeFile(out+'/move-failure.json',JSON.stringify({before,state,errors,network},null,2));throw error
 }finally{await page.keyboard.up('KeyD')}
 const after=await position(page);assert.ok(after[1]>4&&Math.abs(after[0]-before[0])>.5,JSON.stringify({before,after}))
 return {before,after}
}
try{
 const p=await open(process.env.STUDIO_VOXEL_HTML??'dist/studio.html','voxel-studio')
 await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 const baseline={...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain',hdr:true}}
 await load(p,baseline)
 await p.click('#ws-world');await p.click('#lab-voxel-terrain summary')
 await p.locator('#lab-voxel-terrain [data-field=seed]').fill('318726')
 await p.getByRole('button',{name:'Aplicar terreno volumétrico',exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#lab-voxel-terrain-state')?.value.includes('registros nativos'))
 assert.match(await p.locator('#lab-voxel-terrain-state').evaluate(el=>el.value),/4 chunks visuais, 7128 triângulos, 4\/4 registros nativos/)
 const authored=await save(p);assert.equal(authored.voxelTerrain.recipe.seed,318726);assert.equal(authored.voxelTerrain.snapshot,undefined)
 await framebufferCheckpoint(p,'voxel-authored');await p.screenshot({path:out+'/01-editor.png'})
 const brush=p.locator('#lab-voxel-brush')
 await brush.locator('[data-field=brush-x]').fill('4');await brush.locator('[data-field=brush-y]').fill('6');await brush.locator('[data-field=brush-z]').fill('4')
 await brush.locator('[data-field=brush-workBudget]').fill('0')
 await p.click('#lab-voxel-brush-apply');assert.match(await p.locator('#lab-voxel-brush-state').evaluate(el=>el.value),/^denied/);assert.deepEqual(await save(p),authored)
 await brush.locator('[data-field=brush-workBudget]').fill('1000000000')
 await p.click('#lab-voxel-brush-apply');await p.waitForFunction(()=>document.querySelector('#lab-voxel-brush-state')?.value.startsWith('committed · revisão 1'))
 const dug=await save(p);assert.equal(dug.voxelTerrain.snapshot.revision,1);assert.ok(dug.voxelTerrain.snapshot.deltas.length)
 await framebufferCheckpoint(p,'voxel-dig');await p.screenshot({path:out+'/02-dug.png'})
 await p.selectOption('#lab-voxel-brush-mode','fill');await p.click('#lab-voxel-brush-apply');await p.waitForFunction(()=>document.querySelector('#lab-voxel-brush-state')?.value.startsWith('committed · revisão 2'))
 const filled=await save(p);assert.equal(filled.voxelTerrain.snapshot.revision,2)
 await p.click('#lab-undo');assert.deepEqual(await save(p),dug);await p.click('#lab-redo');assert.deepEqual(await save(p),filled)
 await load(p,baseline);assert.equal((await save(p)).voxelTerrain,undefined)
 await load(p,filled);assert.deepEqual(await save(p),filled);assert.equal(await p.isDisabled('#lab-play'),false)
 await p.click('#lab-play');await p.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X '))
 const live=await move(p);assert.match(await p.textContent('#lab-controls'),/primeira pessoa/)
 await framebufferCheckpoint(p,'voxel-play');await p.screenshot({path:out+'/03-play.png'})
 await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('#ws').hasAttribute('data-play'));assert.deepEqual(await save(p),filled)
 const exportPath=out+'/Travessia-Studio-Voxel-Mundo.html';await (await download(p,'#lab-publish')).saveAs(exportPath)
 await p.close()
 const exported=await open(exportPath,'voxel-export');await exported.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X '))
 assert.deepEqual(await exported.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent)),filled)
 const offline=await move(exported)
 await framebufferCheckpoint(exported,'voxel-export');await exported.screenshot({path:out+'/04-export.png'})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(out+'/receipt.json',JSON.stringify({live,offline,recipe:filled.voxelTerrain.recipe,snapshot:filled.voxelTerrain.snapshot,errors,network},null,2))
 console.log('Native production Studio typed author/dig/fill/history/legacy reopen/Play/offline PASS',JSON.stringify({live,offline}))
 await exported.close()
}finally{await browser.close()}
