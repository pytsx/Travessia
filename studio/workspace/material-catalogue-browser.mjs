// Actual production Studio, native catalog and JSON/HTML round-trip, no lab hooks.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir} from 'node:fs/promises'
import {blank} from '../world.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const out='dist/material-catalogue-proof',errors=[],requests=[];await mkdir(out,{recursive:true})
async function open(file){const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});page.setDefaultTimeout(120000);await traceFramebuffers(page,file);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await page.goto(pathToFileURL(file).href);return page}
const download=async(page,id)=>(await Promise.all([page.waitForEvent('download'),page.click('#'+id)]))[0]
const save=async page=>JSON.parse(await readFile(await(await download(page,'lab-save')).path(),'utf8'))
async function load(page,doc){await page.setInputFiles('#lab-file',{name:'mundo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await page.locator('#lab-status').getAttribute('data-error'),null)}
try{const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels');assert.equal(await page.locator('#ws').count(),1)
 const all=Object.values(materialCatalogue),entries=all.filter(e=>!e.recipe.morphology),structural=all.filter(e=>e.recipe.morphology)
 assert.equal(structural.length,7)
 const entities=entries.map((e,i)=>({id:i+1,kind:'ball',solid:true,x:(i%5-2)*2.3,y:0,z:Math.floor(i/5)*2.6-1.5,yaw:0,scale:1.45}));const actorId=entries.length+1;entities.push({id:actorId,kind:'actor',solid:true,x:6.5,y:0,z:2,yaw:180,scale:1})
 const original={...blank(),entities,building:{recipe:{version:1,seed:42,elements:[{id:'wall',kind:'wall',size:[4,2,.2],at:[0,0,-6]}]},materials:{}},studioRecipes:{version:1,items:[{kind:'surface',key:'dry-loam',data:{...materialCatalogue['dry-loam'].recipe,seed:99}}],links:[]}}
 await load(page,original);await page.click('#ws-content');await page.selectOption('#ws-filter','Materiais');assert.equal(await page.locator('[data-material]').count(),18)
 for(const e of all){const tile=page.locator('[data-material="'+e.key+'"]');await tile.scrollIntoViewIfNeeded();await page.waitForFunction(key=>{const img=document.querySelector('[data-material-thumbnail="'+key+'"]');return img?.complete&&img.naturalWidth===128},e.key)}
 await page.fill('#ws-find','ambientais');assert.equal(await page.locator('[data-material]').count(),5);await page.screenshot({path:out+'/01-ambientais.png'});await page.fill('#ws-find','acabamentos');assert.equal(await page.locator('[data-material]').count(),5);await page.screenshot({path:out+'/02-acabamentos.png'});await page.fill('#ws-find','vegetais');assert.equal(await page.locator('[data-material]').count(),1);await page.screenshot({path:out+'/02b-casca.png'});await page.fill('#ws-find','latão');assert.equal(await page.locator('[data-material]').count(),1);await page.getByRole('button',{name:'Favorito · Latão polido',exact:true}).click();await page.fill('#ws-find','');await page.selectOption('#ws-filter','favorites');assert.equal(await page.locator('[data-material]').count(),1);await page.selectOption('#ws-filter','Materiais')
 // Exercise structural materials in a separate scene within the twelve-material budget.
 for(const [i,e] of structural.entries()){
   await page.click('[data-entity="'+(i+1)+'"]');await page.click('[data-material="'+e.key+'"]')
   assert.equal(Number(await page.inputValue('#recipe-depthMm')),e.recipe.morphology.depthMm)
   await page.click('#recipe-apply-surface')
 }
 const candidate=await save(page)
 for(const e of structural)assert.deepEqual(surfaceRecipe(candidate.studioRecipes.items.find(r=>r.key===e.key).data),e.recipe)
 await load(page,candidate);assert.deepEqual((await save(page)).studioRecipes,candidate.studioRecipes)
 await page.click('[data-entity="1"]');await page.click('[data-material="split-oak"]')
 if(!await page.locator('#recipe-morphology').evaluate(e=>e.open))await page.click('#recipe-morphology > summary')
 await page.fill('#recipe-depthMm','24');await page.click('#recipe-apply-surface')
 assert.equal((await save(page)).studioRecipes.items.find(r=>r.key==='split-oak').data.morphology.depthMm,24)
 await page.click('#ws-focus');await framebufferCheckpoint(page,'structure')
 await page.screenshot({path:out+'/02c-estrutura.png'})
 await load(page,original);if(!await page.isVisible('#ws-filter'))await page.click('#ws-content');await page.selectOption('#ws-filter','Materiais')
 // Unsupported entity: preview opens but deliberate apply cannot alter a rig.
 await page.click('[data-entity="'+actorId+'"]');await page.click('[data-material="dry-loam"]');assert.equal(await page.isDisabled('#recipe-apply-surface'),true);assert.equal(await page.inputValue('#recipe-material'),'dry-loam-2');assert.deepEqual((await save(page)).studioRecipes,original.studioRecipes)
 for(const [i,e] of entries.entries()){
   await page.click('[data-entity="'+(i+1)+'"]');await page.click('[data-material="'+e.key+'"]');assert.equal(await page.isDisabled('#recipe-apply-surface'),false);assert.equal(await page.inputValue('#recipe-preset'),e.recipe.preset);assert.equal(await page.inputValue('#recipe-material'),i===0?'dry-loam-2':e.key);if(e.key==='forest-bark'){assert.equal(await page.inputValue('#recipe-bark'),'1');assert.equal(await page.inputValue('#recipe-barkDensity'),'1')};await page.click('#recipe-apply-surface');console.log('aplicado',e.key);
   if(i===5){await page.click('#ws-focus');await framebufferCheckpoint(page,'brass-applied');await page.screenshot({path:out+'/03-latao-aplicado.png'})}
 }
 let saved=await save(page);console.log('salvos',saved.studioRecipes.links.length);assert.equal(saved.studioRecipes.items.length,12);assert.equal(saved.studioRecipes.links.length,11);assert.equal(saved.studioRecipes.items.find(r=>r.key==='dry-loam').data.seed,99);assert.deepEqual(saved.entities,entities)
 for(const [i,e] of entries.entries()){const link=saved.studioRecipes.links.find(l=>l.target===i+1);assert.equal(link.key,i===0?'dry-loam-2':e.key);assert.deepEqual(surfaceRecipe(saved.studioRecipes.items.find(r=>r.key===link.key).data),e.recipe)}
 await page.click('#lab-undo');assert.equal((await save(page)).studioRecipes.links.length,10);await page.click('#lab-redo');assert.deepEqual((await save(page)).studioRecipes,saved.studioRecipes)
 // Native editor explicitly authors the same bark density, and the exact
 // new recipe must survive JSON, re-open and offline publication.
 await page.click('[data-entity="'+(entries.findIndex(e=>e.key==='forest-bark')+1)+'"]')
 await page.click('[data-material="forest-bark"]')
 if(!await page.locator('#recipe-detail').evaluate(e=>e.open))await page.click('#recipe-detail > summary')
 await page.fill('#recipe-barkDensity','1.15');await page.click('#recipe-apply-surface')
 const edited=await save(page),barkItem=edited.studioRecipes.items.find(r=>r.key==='forest-bark')
 assert.equal(barkItem.data.detail.barkDensity,1.15)
 assert.equal(edited.studioRecipes.links.length,11)
 for(const link of edited.studioRecipes.links)assert.deepEqual(link,saved.studioRecipes.links.find(l=>l.target===link.target))

 // Use the existing construction finish binding: no second surface system.
 if(!await page.locator('#recipe-structure').evaluate(e=>e.open))await page.click('#recipe-structure > summary');await page.selectOption('#recipe-slot','wall');await page.selectOption('#recipe-finish','weathered-rock');await page.click('#recipe-finish-apply');saved=await save(page);assert.equal(saved.building.materials.wall,'weathered-rock');
 console.log('acabamento construção OK');await load(page,saved);assert.deepEqual(await save(page),saved);assert.equal(await page.isDisabled('#ws-unselect'),true);console.log('reabertura OK');await page.click('#ws-content');await page.click('#ws-focus');await framebufferCheckpoint(page,'reopened');await page.screenshot({path:out+'/04-cena-reaberta.png'});
 const file=out+'/mundo-material.html';await(await download(page,'lab-publish')).saveAs(file);await page.close();const play=await open(file);await play.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X'));await play.waitForFunction(()=>document.querySelector('#lab-performance')?.value.includes('11 materiais'));const embedded=await play.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent));assert.deepEqual(embedded,saved);assert.equal(await play.locator('#ws').count(),0);await framebufferCheckpoint(play,'offline-materiais');await play.screenshot({path:out+'/05-html-jogavel.png'});assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await play.close();console.log('Production catalog 11/11, search/favorites, collision-safe, all native bindings, undo/redo, construction, JSON roundtrip, offline play: PASS')
}finally{await browser.close()}
