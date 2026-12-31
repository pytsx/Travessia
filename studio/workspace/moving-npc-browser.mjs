// Actual normal Studio and exported offline file; no test hooks or movement injection.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {blank,validate} from '../world.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {publishedSnapshot,publishedReturned} from '../../tools/studio-published-test.mjs'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
const initial=validate({...blank(),entities:[
 {id:1,kind:'actor',x:-3,z:0,y:0,yaw:90,scale:1,solid:true},
 {id:2,kind:'block',x:0,z:0,y:0,yaw:0,scale:3,solid:true},
],npcPatrols:{version:1,actors:[{actorId:1,points:[{x:-3,z:0},{x:3,z:0}],speed:1.7,range:3.5,halfAngle:Math.PI,memory:.6}]}})
if(process.argv.includes('--validate-only')){console.log('VALID',JSON.stringify(initial.npcPatrols));process.exit(0)}
const out=resolve(process.env.PROOF_DIR??'dist/moving-npc-proof'),errors=[],requests=[],receipt={};let page,stage='setup'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(file,label){
 const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}})
 page=p;p.setDefaultTimeout(30000);await traceFramebuffers(p,label)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await p.goto(pathToFileURL(resolve(file)).href)
 return p
}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
const injectDoc=(p,doc)=>p.setInputFiles('#lab-file',{name:'patrol-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
async function load(p,doc){await injectDoc(p,doc);await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')}
async function selectPatrolActor(p){
 // Native outliner selection first; the shell may still have a previously
 // collapsed actor subsection. Open that subsection by its actual summary,
 // never force hidden state or issue an internal selection command.
 await p.click('#ws-inspector')
 const row=p.locator('#ws-list [data-entity="1"]')
 await row.click()
 await p.waitForSelector('#ws-list [data-entity="1"][aria-current="true"]')
 await p.waitForSelector('#lab-actor-fields:not([hidden])')
 const actorGroup=p.locator('#lab-actor-fields > details')
 await actorGroup.waitFor({state:'attached'})
 if(!await actorGroup.evaluate(e=>e.open))await actorGroup.locator(':scope > summary').click()
 const panel=p.locator('#lab-npc-patrol')
 await panel.waitFor({state:'attached'})
 await panel.locator(':scope > summary').waitFor({state:'visible'})
 if(!await panel.evaluate(e=>e.open))await panel.locator(':scope > summary').click()
 await p.waitForSelector('#lab-npc-patrol:not([hidden])[open]')
}
async function authorTyped(p){
 const source=structuredClone(initial);delete source.npcPatrols
 stage='typed-unsupported-actor';const unsupported=structuredClone(source);unsupported.entities[0].scale=2
 await load(p,unsupported);await selectPatrolActor(p)
 assert.equal(await p.locator('#lab-npc-patrol-enable').isDisabled(),true)
 assert.match(await p.locator('#lab-npc-patrol-status').textContent(),/escala 1/)
 stage='typed-enable';await load(p,source);await selectPatrolActor(p)
 assert.equal((await save(p)).npcPatrols,undefined)
 await p.click('#lab-npc-patrol-enable');const enabled=await save(p)
 assert.equal(enabled.npcPatrols.actors[0].actorId,1)
 assert.equal(enabled.npcPatrols.actors[0].points.length,2)
 const fill=(id,v)=>p.fill('#lab-npc-patrol-'+id,String(v))
 stage='typed-draft-invalid'
 await fill('point-1-x',3);await fill('speed',2.1);await fill('range',3.5);await fill('halfAngle',180);await fill('memory',.6)
 await p.click('#lab-npc-patrol-add');await p.waitForSelector('#lab-npc-patrol-point-2-z')
 await p.click('#lab-npc-patrol-point-2-remove')
 assert.deepEqual(await save(p),enabled)
 await p.click('#lab-npc-patrol-apply');await p.waitForFunction(()=>document.querySelector('#lab-npc-patrol-error').value.includes('Patrulha inválida'))
 assert.deepEqual(await save(p),enabled)
 stage='typed-apply';await fill('speed',1.7);await p.click('#lab-npc-patrol-apply')
 const authored=await save(p);assert.deepEqual(authored.npcPatrols,initial.npcPatrols)
 await p.screenshot({path:join(out,'typed-patrol-inspector.png')})
 await p.click('#lab-undo');assert.deepEqual(await save(p),enabled)
 await p.click('#lab-redo');assert.deepEqual(await save(p),authored)
 stage='typed-remove';await selectPatrolActor(p);await p.click('#lab-npc-patrol-remove')
 assert.equal((await save(p)).npcPatrols,undefined)
 await p.click('#lab-undo');assert.deepEqual(await save(p),authored)
 await load(p,authored);await selectPatrolActor(p)
 assert.equal(await p.locator('#lab-npc-patrol-speed').inputValue(),'1.7')
 assert.equal(await p.locator('#lab-npc-patrol-point-1-x').inputValue(),'3')
 receipt.typed={enabled:enabled.npcPatrols,authored:authored.npcPatrols,invalidAtomic:true,undoRedo:true,removeUndo:true,reopened:true,unsupportedVisible:true}
 return authored
}
const read=async p=>p.locator('#lab-performance').evaluate(n=>n.value)
async function waitPose(p,kind,x,z,speed){
 await p.waitForFunction(({kind,x,z,speed})=>{
  const s=document.querySelector('#lab-performance')
  const m=s?.value.match(/#1 · (patrol|alert) · ([0-9.]+) m\/s · X (-?[0-9.]+) \/ Z (-?[0-9.]+)/)
  return !!m&&m[1]===kind&&+m[2]>=speed[0]&&+m[2]<=speed[1]&&+m[3]>=x[0]&&+m[3]<=x[1]&&+m[4]>=z[0]&&+m[4]<=z[1]&&!s.hidden
 },{kind,x,z,speed})
 return read(p)
}
async function exercise(p,label,editor){
 const info={};receipt[label]=info;stage=label+'-moving'
 info.detour=await waitPose(p,'patrol',[-1,1],[1.85,3],[1.5,1.8])
 await framebufferCheckpoint(p,stage);await p.screenshot({path:join(out,label+'-native-detour.png')})
 stage=label+'-player-alert'
 await p.focus('#lab-canvas');await p.keyboard.down('KeyW')
 try{info.alert=await waitPose(p,'alert',[-3,3],[-.3,3],[0,.01])}finally{await p.keyboard.up('KeyW')}
 info.player=await p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
 assert.ok(+info.player.z<6.5,'trusted movement should enter sensing range')
 await framebufferCheckpoint(p,stage);await p.screenshot({path:join(out,label+'-native-alert.png')})
 if(editor){
  stage=label+'-paused-inspector'
  await p.click('#ws-pause');await p.waitForFunction(()=>!document.querySelector('#ws-behavior-trace').disabled)
  await p.click('#ws-behavior-trace');await p.waitForSelector('#ws-console-page:not([hidden])')
  if(!await p.locator('#lab-behavior-trace').evaluate(e=>e.open))await p.locator('#lab-behavior-trace summary').click()
  await p.selectOption('#lab-behavior-trace-actor','1');await p.click('#lab-behavior-trace-capture')
  info.trace=await p.locator('#lab-behavior-trace-rows').textContent()
  info.traceStatus=await p.locator('#lab-behavior-trace-status').textContent()
  assert.match(info.trace,/patrol → alert/);assert.match(info.trace,/Memória · vision \/ player/)
  await p.click('#lab-behavior-trace-capture');assert.equal(await p.locator('#lab-behavior-trace-rows').textContent(),info.trace)
  await p.screenshot({path:join(out,label+'-native-inspector.png')})
  await p.click('#ws-pause');await p.focus('#lab-canvas')
 }
 stage=label+'-return'
 await p.keyboard.down('KeyS')
 try{info.resumed=await waitPose(p,'patrol',[-3,3],[-.3,3],[1.5,1.8])}finally{await p.keyboard.up('KeyS')}
 return info
}
try{
 const p=await open(process.env.STUDIO_HTML??'dist/studio.html','editor');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 stage='author-import';const typed=process.argv.includes('--typed-authoring');if(!typed)await load(p,initial);const authored=typed?await authorTyped(p):await save(p);assert.deepEqual(authored.npcPatrols,initial.npcPatrols)
 stage='invalid-import';const bad=structuredClone(authored);bad.npcPatrols.actors[0].actorId=2
 await injectDoc(p,bad);await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Patrulha inválida'));assert.deepEqual(await save(p),authored)
 stage='legacy-replacement';await load(p,blank());assert.equal((await save(p)).npcPatrols,undefined)
 await load(p,authored);assert.deepEqual(await save(p),authored)
 stage='export';const html=join(out,'moving-npc-world.html');await(await download(p,'#lab-publish')).saveAs(html)
 stage='play';await p.click('#ws-timeline');await p.waitForSelector('#ws-timeline-page:not([hidden])');await p.click('#lab-play');await p.waitForSelector('#ws[data-play]')
 await exercise(p,'editor',true)
 stage='stop-reset';await p.click('#ws-stop');await p.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(p),authored)
 await p.close()
 const offline=await open(html,'offline');await offline.waitForSelector('#lab-player-position:not([hidden])')
 assert.equal(await offline.locator('#ws,#lab-behavior-trace,#lab-npc-patrol').count(),0)
 const embedded=await publishedSnapshot(offline,authored)
 await exercise(offline,'offline',false)
 stage='offline-replay';await offline.keyboard.press('Escape');await publishedReturned(offline)
 await publishedSnapshot(offline,authored,embedded)
 await offline.click('#lab-session-action-play');await offline.waitForSelector('#lab-player-position:not([hidden])')
 assert.equal(await offline.locator('#lab-npc-patrol').count(),0)
 await exercise(offline,'offline-replay',false)
 await publishedSnapshot(offline,authored,embedded);await offline.close()
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Native Studio patrol, accepted sight/memory, stop/reset and offline PASS',receipt)
}catch(error){
 const ui=await page?.evaluate(()=>{
  const describe=n=>{if(!n)return null;const r=n.getBoundingClientRect(),style=getComputedStyle(n);return {id:n.id,tag:n.tagName,hidden:n.hidden,open:n.tagName==='DETAILS'?n.open:undefined,display:style.display,visibility:style.visibility,width:r.width,height:r.height}}
  const patrol=document.querySelector('#lab-npc-patrol'),chain=[]
  for(let n=patrol;n&&chain.length<14;n=n.parentElement)chain.push(describe(n))
  return {selected:document.querySelector('#ws-list [aria-current]')?.dataset.entity,selection:document.querySelector('#lab-selection')?.value,actor:describe(document.querySelector('#lab-actor-fields')),inspector:describe(document.querySelector('#ws-inspector-page')),group:describe(document.querySelector('#lab-actor-fields > details')),patrol:describe(patrol),chain,status:document.querySelector('#lab-status')?.textContent,active:document.activeElement?.id}
 }).catch(()=>null)
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n')
 throw error
}finally{await browser.close()}
