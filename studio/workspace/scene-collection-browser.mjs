// Ordinary Studio authoring and native offline endpoint support. This test
// deliberately never requests a multi-scene Play/export: references alone
// do not establish a traversable native transition.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {blank} from '../world.js'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=process.env.COLLECTION_PROOF_DIR??'dist/scene-collection-proof',errors=[],network=[];await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const base={...blank(),seed:42,playerSpawn:{version:1,x:0,z:7,yaw:0}},second={...blank(),seed:43,playerSpawn:{version:1,x:5,z:7,yaw:0},entities:[{id:1,kind:'block',x:12,z:12,y:0,scale:1,yaw:0,solid:true}]}
const get=async(p,id)=>p.locator('#lab-collection-'+id).evaluate(e=>e.value)
const button=(p,id)=>p.click('#lab-collection-'+id)
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0]
const save=async(p,id)=>JSON.parse(await readFile(await(await download(p,id)).path(),'utf8'))
async function load(p,data,collection=false){const selector=collection?'#lab-collection-file':'#lab-file';await p.setInputFiles(selector,{name:'prova.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});if(!collection){await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),null)}}
try{
 const p=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true});p.setDefaultTimeout(90000);await traceFramebuffers(p,'collection-authoring');p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(process.env.COLLECTION_STUDIO_HTML??'dist/studio.html').href);await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,base);await p.click('#ws-world');await p.click('#lab-collection-mount summary')
 await button(p,'add-scene');await button(p,'apply');let first=await save(p,'lab-collection-save');assert.equal(first.documents[0].world.seed,42)
 await load(p,second);await button(p,'add-scene');assert.equal(await p.locator('#lab-collection-apply').isDisabled(),true);assert.equal(await p.locator('#lab-collection-save').isDisabled(),true)
 const target=await p.locator('#lab-collection-to option').last().getAttribute('value');await p.selectOption('#lab-collection-to',target);await button(p,'add-link');await button(p,'apply');const authored=await save(p,'lab-collection-save');assert.equal(authored.scenes.length,2);assert.equal(authored.transitions.length,1);assert.equal(authored.documents[1].world.seed,43);assert.match(await get(p,'preview'),/Cena 1 → Cena 2/)
 // Observe the actual typed workspace command boundary during real native
 // async preflight. Competing Play and removal calls must be rejected at the
 // host, not merely hidden by a transient panel CSS state.
 await p.click('[data-entity="1"]');await p.click('#ws-world');if(!await p.locator('#lab-collection-preflight').isVisible())await p.click('#lab-collection-mount summary')
 await p.evaluate(()=>{const port=document.querySelector('#lab-panel').workspacePort;window.collectionInterlockProof=[];let tested=false;const stop=port.subscribe(state=>{if(state.busy&&!tested){tested=true;port.command('play');port.command('remove');const after=port.snapshot();window.collectionInterlockProof.push({phase:'busy',canEdit:state.canEdit,playing:after.playing,revision:after.revision,before:state.revision,objects:after.objects.length,count:state.objects.length,selected:state.selected})}else if(tested&&!state.busy){window.collectionInterlockProof.push({phase:'released',canEdit:state.canEdit,playing:state.playing});stop()}})})
 await button(p,'preflight');await p.waitForFunction(()=>window.collectionInterlockProof.length===2&&document.querySelector('#lab-collection-preflight-result').value.includes('Transição NÃO jogável'));const interlock=await p.evaluate(()=>window.collectionInterlockProof);assert.equal(interlock[0].canEdit,false);assert.equal(interlock[0].playing,false);assert.equal(interlock[0].revision,interlock[0].before);assert.equal(interlock[0].objects,interlock[0].count);assert.equal(interlock[0].selected,'1');assert.equal(interlock[1].canEdit,true);assert.equal(interlock[1].playing,false);const support=await get(p,'preflight-result');assert.match(support,/Origem: supported/);assert.match(support,/Destino: supported/);await p.screenshot({path:out+'/01-preflight.png'})
 await button(p,'undo');assert.deepEqual(await save(p,'lab-collection-save'),first);await button(p,'redo');assert.deepEqual(await save(p,'lab-collection-save'),authored)
 const invalid=structuredClone(authored);invalid.transitions[0].to.scene='dangling';await load(p,invalid,true);await p.waitForFunction(()=>document.querySelector('#lab-collection-error').value.length>0);assert.deepEqual(await save(p,'lab-collection-save'),authored)
 const blocked=structuredClone(authored);blocked.documents[1].world.entities.push({id:2,kind:'block',x:5,z:7,y:0,scale:1,yaw:0,solid:true});await load(p,blocked,true);await p.waitForFunction(()=>document.querySelector('#lab-collection-error').value==='');assert.deepEqual(await save(p,'lab-collection-save'),blocked);await button(p,'preflight');await p.waitForFunction(()=>document.querySelector('#lab-collection-preflight-result').value.includes('Destino: denied'));const denial=await get(p,'preflight-result');assert.match(denial,/NÃO jogável/);await p.screenshot({path:out+'/02-denied.png'})
 await load(p,authored,true);await p.waitForFunction(()=>document.querySelector('#lab-collection-error').value==='');assert.deepEqual(await save(p,'lab-collection-save'),authored)
 // Reopen a stored snapshot through the existing authoring world loader, not
 // the live player; ordinary world document save must stay legacy-shaped.
 await p.selectOption('#lab-collection-scene',authored.scenes[0].id);await button(p,'open-world');await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Cena da coleção aberta no editor.');const world=await save(p,'lab-save');assert.equal(world.seed,42);assert.equal(world.type,undefined);assert.equal(world.documents,undefined);assert.deepEqual(await save(p,'lab-collection-save'),authored)
 // Fresh browser document proves explicit collection JSON reopen, without
 // embedding a collection into the old world format or autoplaying a link.
 await p.reload();await p.waitForSelector('#ws:not([inert])');await p.click('#ws-world');await p.click('#lab-collection-mount summary');await load(p,authored,true);await p.waitForFunction(()=>document.querySelector('#lab-collection-status').value.startsWith('2 cenas'));assert.deepEqual(await save(p,'lab-collection-save'),authored);assert.equal(await p.locator('#ws').getAttribute('data-play'),null);await framebufferCheckpoint(p,'scene-collection-reopen');await p.screenshot({path:out+'/03-reopen.png'});assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(out+'/colecao-studio.json',JSON.stringify(authored,null,2));await writeFile(out+'/receipt.json',JSON.stringify({support,denial,interlock,errors,network,traversable:false},null,2));console.log('Actual Studio collection JSON author/save/reopen/history/native endpoint support + denial PASS; no multimap Play claim')
}finally{await browser.close()}
