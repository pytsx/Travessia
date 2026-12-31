// Real ordinary Studio UI, saved JSON and offline exported runtime. Optional
// test-build pass additionally observes existing renderer-root identities;
// no direct body placement or synthetic simulation after initial document.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {blank} from '../world.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const out=process.env.SEGMENT_PROOF_DIR??'dist/segment-proof',test=process.env.SEGMENT_PROOF_TEST==='1',errors=[],network=[],rows=[];await mkdir(out,{recursive:true})
async function open(path){const page=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true});page.setDefaultTimeout(120000);await traceFramebuffers(page,path);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await page.goto(pathToFileURL(path).href);return page}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0],save=async p=>JSON.parse(await readFile(await(await download(p,'lab-save')).path(),'utf8'))
async function load(p,data){await p.setInputFiles('#lab-file',{name:'segments.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),null)}
const read=page=>page.evaluate(()=>{const out=document.querySelector('#lab-player-transition'),m=document.querySelector('#lab-player-motion');return {hud:out.value,position:{...m.dataset},diagnostic:out.dataset.state?JSON.parse(out.dataset.state):null,focus:document.hasFocus(),active:document.activeElement?.id}})
async function travel(page,label){await page.bringToFront();await page.focus('#lab-canvas');await page.waitForFunction(()=>document.hasFocus()&&document.activeElement?.id==='lab-canvas')
 const records=[];let identities=null
 async function gate(zone,visit,min,max){await page.waitForFunction(({zone,visit,min,max})=>{const h=document.querySelector('#lab-player-transition'),m=document.querySelector('#lab-player-motion'),x=Number(m?.dataset.x);return !h.hidden&&h.value.startsWith('Segmento '+zone+' · 1 ativos')&&h.value.includes(' · '+visit+' visitas')&&x>=min&&x<=max},{zone,visit,min,max},{polling:100});const state=await read(page);assert.equal(state.position.grounded,'true');assert.ok(Math.abs(Number(state.position.z))<.2);assert.equal(state.active,'lab-canvas');assert.ok(state.focus)
  if(test){const d=state.diagnostic;assert.ok(d);assert.equal(d.current,'segment-'+(zone-1));assert.equal(d.visited,visit);assert.deepEqual(d.active,[d.current]);const objects=d.objects;identities??=objects.map(o=>[o.id,o.identity]);assert.deepEqual(objects.map(o=>[o.id,o.identity]),identities);for(let i=1;i<=3;i++)assert.equal(objects.find(o=>o.id===i).visible,i===zone);assert.equal(objects.find(o=>o.id===5).visible,true);assert.equal(objects.find(o=>o.id===5).references,1);assert.equal(objects.find(o=>o.id===4).visible,zone!==3)}
  records.push(state)
 }
 const still=async()=>page.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.speed)<.2)
 const shot=async visit=>page.screenshot({path:out+'/'+label+'-visit'+visit+'.png'})
 await gate(1,1,-24,-15);await shot(1)
 for(const [key,zone,visit,min,max] of [['KeyW',2,2,-4,4],['KeyW',3,3,13,23],['KeyS',2,4,-4,4],['KeyS',1,5,-23,-13]]){
  await page.keyboard.down(key);try{await gate(zone,visit,min,max)}finally{await page.keyboard.up(key)}
  await still();await shot(visit)
 }
 await framebufferCheckpoint(page,label+'-return');rows.push({label,records});console.log(label,'actual three-zone roundtrip with 5 ready visits, ground & focus',records.map(r=>[r.hud,r.position.x,r.position.z]))
}
try{
 const page=await open(test?'dist/test-workspace.html':'dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 const entity=(id,kind,x,z)=>({id,kind,x,z,y:0,scale:1,yaw:0,solid:true})
 const base={...blank(),playerSpawn:{version:1,x:-20,z:0,yaw:Math.PI/2},entities:[entity(1,'block',-21,5),entity(2,'block',0,5),entity(3,'block',21,5),entity(4,'platform',-8,5),entity(5,'ball',-10,-6)]}
 await load(page,base);await page.click('#ws-world');await page.click('#lab-segment-mount summary')
 await page.selectOption('#lab-segment-axis','x');await page.click('#lab-segment-add');await page.fill('#lab-segment-cut-0','-8');await page.fill('#lab-segment-cut-1','8');await page.fill('#lab-segment-ahead','2');await page.fill('#lab-segment-behind','2')
 // Invalid production UI submission preserves the ordinary saved document.
 await page.fill('#lab-segment-cut-1','-9');await page.click('#lab-segment-apply');assert.match(await page.locator('#lab-segment-error').evaluate(e=>e.value),/4 m/);assert.equal((await save(page)).sceneSegments,undefined)
 await page.fill('#lab-segment-cut-1','8');await page.click('#lab-segment-apply');assert.equal(await page.locator('#lab-segment-error').evaluate(e=>e.value),'');const authored=await save(page);assert.deepEqual(authored.sceneSegments,{version:1,axis:'x',cuts:[-8,8],ahead:2,behind:2});assert.deepEqual(authored.entities,base.entities);assert.deepEqual(authored.playerSpawn,base.playerSpawn)
 await page.screenshot({path:out+'/00-panel.png'});await page.click('#lab-play');await page.waitForSelector('#ws[data-play]');await travel(page,'studio')
 await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(page),authored)
 if(test){const returned=await page.evaluate(()=>window.__studioTransformTest.segmentObjects());assert.ok(returned.every(o=>o.visible));assert.deepEqual(returned.map(o=>[o.id,o.identity]),rows[0].records[0].diagnostic.objects.map(o=>[o.id,o.identity]))}
 await load(page,base);assert.equal((await save(page)).sceneSegments,undefined);await load(page,authored);assert.deepEqual(await save(page),authored)
 const file=out+'/segmentos-continuos.html';await(await download(page,'lab-publish')).saveAs(file);await page.close()
 const game=await open(file);assert.deepEqual(await game.evaluate(()=>JSON.parse(document.querySelector('#travessia-world').textContent)),authored);await travel(game,'export');await game.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await writeFile(out+'/receipts.json',JSON.stringify(rows,null,2));console.log('Actual authored three-zone Studio save/reopen/Play/export PASS',test?'with existing identity diagnostics':'ordinary production')
}finally{await browser.close()}
