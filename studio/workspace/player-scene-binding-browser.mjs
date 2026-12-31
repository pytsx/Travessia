// Ordinary production Studio and standalone HTML, not test hooks. A legacy
// single world uses the same actual Play/exit/reset loop and accepted E.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {blank} from '../world.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.STUDIO_BINDING_PROOF??'dist/studio-binding-proof');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[],visits=[]
const source={...blank(),models:{},entities:[{id:1,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:true}]}
async function open(file,label){const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:768}});p.setDefaultTimeout(90000);await traceFramebuffers(p,label);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href);return p}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'lab-save')).path(),'utf8'))
const read=p=>p.evaluate(()=>({motion:{...document.querySelector('#lab-player-motion').dataset},interaction:{...document.querySelector('#lab-player-interaction').dataset},focused:document.activeElement?.id}))
async function visit(p,label,standalone=false){
 if(!standalone){await p.click('#lab-play');await p.waitForSelector('#ws[data-play]')}
 await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1'&&document.querySelector('#lab-player-motion').dataset.grounded==='true');await p.focus('#lab-canvas');const start=await read(p);assert.equal(start.interaction.committed,'0');assert.ok(Math.abs(Number(start.motion.z)-7)<.03);assert.equal(start.focused,'lab-canvas')
 await p.keyboard.press('KeyE');await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.committed==='1');await p.keyboard.press('KeyE');const pushed=await read(p);assert.equal(pushed.interaction.lastTarget,'1')
 await p.keyboard.down('KeyW');try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<6.25)}finally{await p.keyboard.up('KeyW')}
 await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)<.05);await p.keyboard.press('KeyV');const beforeJump=await read(p);await p.keyboard.press('Space');await p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.grounded==='false');const airborne=await read(p);await p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.grounded==='true');await p.keyboard.press('KeyV');const end=await read(p);assert.ok(Number(end.motion.z)<6.25);assert.equal(end.interaction.committed,'1');assert.equal(airborne.motion.mode,'air');assert.ok(Number(end.motion.tick)>Number(beforeJump.motion.tick));assert.equal(end.motion.dashCount,'0');await framebufferCheckpoint(p,label);await p.screenshot({path:join(out,label+'.png')});visits.push({label,start,pushed,beforeJump,airborne,end})
 if(!standalone){await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');assert.equal(await p.locator('#lab-player-motion').isVisible(),false);assert.equal(await p.textContent('#lab-run'),'Executar');assert.deepEqual(await save(p),source)
   await p.click('#ws-world');if(!await p.locator('#lab-reset').isVisible())await p.getByText('Teste de física',{exact:true}).click();await p.click('#lab-reset');assert.deepEqual(await save(p),source)}
}
try{
 const p=await open(process.env.STUDIO_BINDING_HTML??'dist/studio.html','legacy-workspace');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await p.setInputFiles('#lab-file',{name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.');assert.deepEqual(await save(p),source)
 await visit(p,'editor-visit1');await visit(p,'editor-visit2');const html=join(out,'legacy-binding-offline.html');await(await download(p,'lab-publish')).saveAs(html);await p.close()
 const exported=await open(html,'legacy-offline');assert.deepEqual(await exported.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),source);await visit(exported,'offline-visit',true);await exported.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);console.log('Native legacy player scene binding: three visits, E/motion/view/jump, twice exit/reset, exact authored/offline world PASS')
}finally{await writeFile(join(out,'receipt.json'),JSON.stringify({visits,errors,network},null,2));await browser.close()}
