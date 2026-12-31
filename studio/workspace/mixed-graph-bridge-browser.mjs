// Import the authored discrete fork, create the physical pair through the
// visible Studio controls, Play through both, return/save/reopen/export.
// All actual gameplay uses keyboard and native motion/HUD observations.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {landscape} from '../authoring/landscape.js'
import {campaignData,sceneDoc} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const out=resolve(process.env.MIXED_BRIDGE_DIR??'dist/mixed-graph-bridge')
await mkdir(out,{recursive:true})
const doc=blank(),edit=(type,extra={})=>authorChapter(doc,{type,id:'mixed-bridge-browser',title:'Caminhos e rio',chapter:'Escolha',...extra})
const guide={id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Escolha a rota.'}}
const mission={title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave',reply:{first:'Rio',second:'Campo',reward:'Folha'}}
const reach=(z,reward)=>({when:'reach',title:'Cruzar',x:0,z,radius:1.5,reward})
doc.entities.push(guide);edit('start');edit('mission',{mission});edit('fork',{first:'Vale',second:'Campo'})
const initial=campaignData(doc),entry=doc.campaign.active,routes=doc.mission.routes,from=initial.collection.transition(routes.first).to.scene,other=initial.collection.transition(routes.second).to.scene
edit('open',{scene:other});edit('mission',{chapter:'Campo',mission:reach(1,'Fim campo')})
edit('open',{scene:from});landscape(doc,'river',{width:6,biome:'dark-forest',amplitude:6})
edit('mission',{chapter:'Vale',mission:reach(doc.playerSpawn.z-20,'Ponte')});validate(doc)
const bws=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let p,stage='setup'
async function open(file){p=await bws.newPage({offline:true,viewport:{width:1440,height:900},acceptDownloads:true});p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href);return p}
const shot=name=>p.screenshot({path:join(out,name+'.png')})
const click=s=>p.locator(s).click()
const set=async(s,v)=>{await p.fill(s,String(v));await p.press(s,'Tab')}
const hud=text=>p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),text)
const chapter=id=>p.waitForFunction(id=>document.querySelector('#journey-hud')?.dataset.chapter===id,id)
const state=()=>p.evaluate(()=>{const n=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');return n&&!n.hidden?{tick:+n.dataset.tick,x:+n.dataset.x,z:+n.dataset.z,speed:+n.dataset.speed,grounded:n.dataset.grounded==='true',water:+n.dataset.waterDepth,scene:h?.dataset.chapter,region:h?.dataset.region,hud:h?.textContent}:null})
const ready=()=>p.waitForFunction(()=>document.querySelector('#lab-panel')?.workspacePort?.snapshot().canEdit)
async function save(name){const [f]=await Promise.all([p.waitForEvent('download'),click('#lab-save')]);await f.saveAs(join(out,name+'.json'));return JSON.parse(await readFile(join(out,name+'.json'),'utf8'))}
async function start(published){await click(published?'#lab-session-action-play':'#lab-play');await p.waitForSelector('#lab-player-motion:not([hidden])',{state:'attached'});await p.focus('#lab-canvas')}
async function walkTo(text){await p.focus('#lab-canvas');await p.keyboard.down('w');try{await hud(text)}finally{await p.keyboard.up('w')}}
async function settle(){await p.waitForFunction(()=>{const n=document.querySelector('#lab-player-motion');return n&&!n.hidden&&+n.dataset.speed<.05&&n.dataset.grounded==='true'})}
async function physicalCross(to,course,label){
 const first=await state(),frames=[];let deck,arrived
 assert.equal(first.scene,from);await p.focus('#lab-canvas');await p.keyboard.down('w')
 try{
  const deadline=Date.now()+240000
  while(Date.now()<deadline){
   const row=await state();if(!row)continue
   if(row.tick!==frames.at(-1)?.tick)frames.push(row)
   if(!deck&&row.grounded&&Math.abs(row.z-course.center)<1.5&&Math.abs(row.x)<1.5){deck=row;await shot(label+'-deck')}
   if(row.scene===to){arrived=row;break}
   await new Promise(r=>setTimeout(r,100))
  }
 }finally{await p.keyboard.up('w')}
 assert.ok(deck&&arrived,JSON.stringify({first,deck,arrived,last:frames.at(-1)}));assert.ok(arrived.tick>deck.tick&&deck.tick>first.tick)
 assert.ok(frames.every((r,i)=>!i||r.tick>=frames[i-1].tick),'continuous path must not reset its physical clock')
 assert.ok(arrived.grounded&&course.sign*(arrived.z-course.center)>=8)
 assert.equal((arrived.hud.match(/Ponte/g)||[]).length,1);await settle();await shot(label+'-arrival')
 return {first,deck,arrived,last:await state(),frames}
}
const saves=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).map(k=>[k,localStorage.getItem(k)]))
try{
 stage='author-import';await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await click('#ws-panels')
 await p.setInputFiles('#lab-file',{name:'fork.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...doc,models:{}}))})
 await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.');await ready()
 await click('#ws-story');await p.waitForSelector('#story-location:visible')
 assert.equal(await p.locator('#story-location option[value=bridge]').isDisabled(),false)
 assert.match(await p.locator('#story-topology-note').textContent(),/única ponte contínua/)
 await set('#story-next','Outra margem');await p.selectOption('#story-location','bridge');await shot('01-bridge-option')
 await click('#story-append');await p.waitForFunction(()=>document.querySelector('#story-chapter')?.value==='Outra margem'||!!document.querySelector('#story-bridge-error')?.value)
 assert.equal(await p.locator('#story-bridge-error').textContent(),'')
 const joined=await save('ponte');const to=joined.campaign.active,course=joined.bridgeCourse,continuous=joined.campaign.collection.transitions.find(l=>l.mode==='continuous')
 assert.equal(course.from,from);assert.equal(course.to,to);assert.deepEqual([continuous.from.scene,continuous.to.scene],[from,to]);assert.equal(joined.campaign.collection.documents.filter(w=>w.world?.sharedWith).length,1)
 assert.equal(joined.campaign.collection.transitions.filter(l=>l.mode==='discrete').length,2)
 await set('#story-quest','Complete o Rio');await set('#story-reward','Fim rio');await p.selectOption('#story-when','reach');await set('#story-x',0);await set('#story-z',joined.playerSpawn.z+course.sign*10);await click('#story-save');await ready()
 await click('#lab-chapters button[data-chapter="'+from+'"]');await p.waitForFunction(()=>document.querySelector('#story-chapter')?.value==='Vale');assert.match(await p.locator('#story-topology-note').textContent(),/única saída física/)
 await click('#lab-chapters button[data-chapter="'+entry+'"]');await ready();await set('#story-subtitle','Escolha discreta, travessia contínua');await click('#story-menu');await ready()
 await click('#story-check');assert.match(await p.locator('#story-report').textContent(),/4 capítulos.*1 ponte\(s\) contínua\(s\) e 2 corte\(s\)/)
 const authored=await save('projeto');assert.equal(authored.campaign.active,entry);await shot('02-authored-four-scenes')
 // The editor visit owns no save progress and returns to the exact authored graph.
 stage='editor-play';await start(false);await hud('Campo');await p.keyboard.press('1');await hud('Alcance a saída');await walkTo('Vale');await chapter(from);await hud('Inventário · Chave')
 receipt.editor=await physicalCross(to,course,'03-editor');await p.keyboard.press('Escape');await ready();assert.deepEqual(await save('editor-return'),authored)
 await p.setInputFiles('#lab-file',join(out,'projeto.json'));await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.');await ready();assert.deepEqual(await save('reaberto'),authored)
 const [f]=await Promise.all([p.waitForEvent('download'),click('#lab-publish')]);const file=join(out,'jogo.html');await f.saveAs(file);await p.close()
 stage='offline-play';await open(file);const embedded=await publishedSnapshot(p,authored)
 await click('#lab-session-action-help');await p.waitForSelector('#lab-authored-session-menu[data-menu-state=help]');assert.match(await p.locator('#lab-published-menu-subtitle').textContent(),/1 ou 2 conforme as opções exibidas/);await click('#lab-session-action-back')
 await start(true);await hud('Campo');await p.keyboard.press('1');await hud('Alcance a saída');await walkTo('Vale');await chapter(from);await hud('Inventário · Chave')
 receipt.published=await physicalCross(to,course,'04-published');await click('#journey-save');await hud('Partida salva')
 const saved=await saves();assert.equal(saved.length,1);const checkpoint=JSON.parse(saved[0][1]);receipt.checkpoint=checkpoint
 assert.equal(checkpoint.payload.scene,to);assert.deepEqual(checkpoint.payload.inventory,['Chave','Ponte']);assert.deepEqual(checkpoint.payload.path,[{scene:entry,choice:'first',link:routes.first},{scene:from,choice:'single',link:continuous.id}]);assert.ok(Math.hypot(checkpoint.payload.runtime.player.x-receipt.published.last.x,checkpoint.payload.runtime.player.z-receipt.published.last.z)<.25);assert.ok(course.sign*(checkpoint.payload.runtime.player.z-course.center)>=8)
 stage='offline-reopen';await p.reload();await p.waitForSelector('#lab-session-action-play:visible');await start(true);await hud('Partida retomada');await chapter(to);await hud('Inventário · Chave · Ponte');await settle()
 const restored=await state(),target=checkpoint.payload.runtime.player;assert.ok(Math.hypot(restored.x-target.x,restored.z-target.z)<.25);assert.deepEqual(await saves(),saved);await publishedSnapshot(p,authored,embedded);await shot('05-offline-reopen')
 await walkTo('Campanha concluída');await hud('Fim rio');assert.match(await p.locator('#journey-hud').textContent(),/Inventário · Chave · Ponte · Fim rio/);assert.deepEqual(await saves(),[]);await shot('06-rio-final')
 stage='alternate';await p.keyboard.press('Escape');await p.waitForSelector('#lab-session-action-play:visible');await start(true);await hud('Campo');await p.keyboard.press('2');await hud('Alcance a saída');await walkTo('Inventário · Folha');await chapter(other);await walkTo('Campanha concluída');await hud('Fim campo');assert.match(await p.locator('#journey-hud').textContent(),/Inventário · Folha · Fim campo/);await publishedSnapshot(p,authored,embedded);await shot('07-campo-final')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);receipt.passed=true;console.log('PASS: author chose bridge inside graph, native continuous clock/deck, editor continuity, published saved path and restart, distinct route finals')
}catch(error){receipt.passed=false;receipt.stage=stage;receipt.error=String(error);receipt.ui=await p?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,story:document.querySelector('#story-error')?.value,bridge:document.querySelector('#story-bridge-error')?.value,hud:document.querySelector('#journey-hud')?.textContent,motion:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null);await shot('failure').catch(()=>{});throw error}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await bws.close()}
