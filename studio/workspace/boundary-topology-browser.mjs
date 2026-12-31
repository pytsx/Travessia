// Real ordinary Studio workspace → authored pair → Play → save/reopen →
// exported production game. All movement is actual trusted keyboard input;
// the ordinary HUD supplies the existing native capsule position/support.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {blank} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const out=process.env.BOUNDARY_PROOF_DIR??'dist/boundary-proof',errors=[],network=[],receipts=[];await mkdir(out,{recursive:true})
async function open(path){const p=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true});p.setDefaultTimeout(120000);await traceFramebuffers(p,path);await p.addInitScript(()=>{window.boundaryProofInputs=[];for(const type of ['keydown','keyup'])addEventListener(type,e=>{if(e.isTrusted&&['KeyW','KeyS'].includes(e.code))window.boundaryProofInputs.push({type,code:e.code,focus:document.hasFocus(),target:document.activeElement?.id,visible:document.visibilityState,wall:performance.now(),hud:{...document.querySelector('#lab-player-motion')?.dataset}})},true)});p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(path).href);return p}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0],save=async p=>JSON.parse(await readFile(await(await download(p,'lab-save')).path(),'utf8'))
async function load(p,data){await p.setInputFiles('#lab-file',{name:'boundary.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),null)}
async function traverse(page,label){
 await page.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X'))
 await page.bringToFront();await page.focus('#lab-canvas')
 // Real DOM focus is part of the existing player's input authority. Do not
 // inject motion or reinterpret a failure with a relaxed position threshold.
 await page.waitForFunction(()=>document.hasFocus()&&document.activeElement===document.querySelector('#lab-canvas')&&document.visibilityState==='visible')
 const diagnostic=async(stage,error)=>{
  const state=await Promise.race([page.evaluate(()=>({focus:document.hasFocus(),active:document.activeElement?.id,visibility:document.visibilityState,position:document.querySelector('#lab-player-position')?.value,motion:{...document.querySelector('#lab-player-motion')?.dataset},status:document.querySelector('#lab-status')?.textContent,play:document.querySelector('#ws')?.hasAttribute('data-play'),trusted:window.boundaryProofInputs})).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),3000))]);console.error('Studio boundary '+label+' '+stage+' failure',JSON.stringify(state));throw error
 }
 const motion=()=>page.locator('#lab-player-motion').evaluate(e=>({...e.dataset}))
 const start=await motion();assert.ok(Number(start.x)>28&&Math.abs(Number(start.z))<.25);console.log(label,'actual focus and spawn',start)
 await page.keyboard.down('KeyW')
 try{await page.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion').dataset;return Number(m.x)<0&&Number(m.x)>-30.4})}catch(error){await diagnostic('west',error)}finally{await page.keyboard.up('KeyW')}
 const west=await motion();assert.ok(Number(west.x)< -25&&Math.abs(Number(west.z)-1.5)<.2);assert.equal(west.grounded,'true')
 await page.screenshot({path:out+'/'+label+'-west.png'})
 await page.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)<.2)
 await page.keyboard.down('KeyS')
 try{await page.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion').dataset;return Number(m.x)>0&&Number(m.x)<30.4})}catch(error){await diagnostic('east',error)}finally{await page.keyboard.up('KeyS')}
 const east=await motion();assert.ok(Number(east.x)>25&&Math.abs(Number(east.z))<.2);assert.equal(east.grounded,'true')
 for(const state of [west,east])assert.ok(Math.abs(Number(state.feetHeight)-Number(state.groundHeight))<.06)
 await framebufferCheckpoint(page,label+'-resolved-pair');await page.screenshot({path:out+'/'+label+'-east.png'})
 const trusted=await page.evaluate(()=>window.boundaryProofInputs);assert.ok(trusted.every(e=>e.focus&&e.target==='lab-canvas'&&e.visible==='visible'));assert.deepEqual(trusted.map(e=>[e.type,e.code]),[['keydown','KeyW'],['keyup','KeyW'],['keydown','KeyS'],['keyup','KeyS']]);receipts.push({label,start,west,east,trusted});console.log(label,'trusted W/S both native boundary gates, real HUD support',west.x,west.z,east.x,east.z)
}
try{
 const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 const base={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'clear',hdr:false},playerSpawn:{version:1,x:29.5,z:0,yaw:Math.PI/2}}
 await load(page,base);await page.click('#ws-world');await page.click('#lab-boundary-mount summary')
 await page.fill('#lab-boundary-b-center','1.5');await page.fill('#lab-boundary-b-width','5')
 await page.locator('#lab-canvas').screenshot({path:out+'/00-editor-before.png'})
 await page.click('#lab-boundary-preview');assert.equal(await page.locator('#lab-boundary-error').evaluate(e=>e.value),'')
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 await framebufferCheckpoint(page,'both-gate-preview');await page.screenshot({path:out+'/01-authoring-preview.png'});await page.locator('#lab-canvas').screenshot({path:out+'/01-preview-canvas.png'})
 await page.click('#lab-boundary-apply');assert.equal(await page.locator('#lab-boundary-error').evaluate(e=>e.value),'')
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 await page.locator('#lab-canvas').screenshot({path:out+'/02-editor-restored.png'})
 const authored=await save(page);console.log('authored pair persisted',authored.boundaryTopology);assert.deepEqual(authored.boundaryTopology.pairs[0].b,{id:'b',axis:'x',side:-1,center:1.5,halfWidth:2.5})
 assert.deepEqual(authored.playerSpawn,base.playerSpawn);assert.equal(authored.entities.length,0)
 await page.click('#lab-play');await page.waitForSelector('#ws[data-play]');await traverse(page,'studio')
 await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(page),authored)
 await load(page,base);assert.equal((await save(page)).boundaryTopology,undefined,'opening unpaired world must clear previous pair')
 await load(page,authored);assert.deepEqual(await save(page),authored)
 const file=out+'/limites-pareados.html';await(await download(page,'lab-publish')).saveAs(file);await page.close()
 const game=await open(file);assert.deepEqual(await game.evaluate(()=>JSON.parse(document.querySelector('#travessia-world').textContent)),authored);await traverse(game,'export')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await game.close()
 await writeFile(out+'/receipts.json',JSON.stringify(receipts,null,2));console.log('Production Studio paired authoring, actual two-way play, save/reopen and offline exported gameplay PASS')
}finally{await browser.close()}
