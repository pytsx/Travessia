// The only test fault is a checksum-valid checkpoint whose player position is
// occupied by an authored solid. All route, reward, save and retry actions are
// native player UI/keyboard. Restore the original checkpoint only in the test
// after proving the application preserved the invalid one byte-for-byte.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const out=resolve(process.env.FIRST_FAILURE_DIR??'dist/published-first-failure')
await mkdir(out,{recursive:true})
const doc=blank(),edit=(type,extra={})=>authorChapter(doc,{type,id:'retry-graph-123',title:'A chave e a folha',chapter:'Encruzilhada',...extra})
const guide=name=>({id:1,kind:'actor',x:2,y:0,z:5,solid:true,scale:1,yaw:0,character:{role:'guide',life:80,strike:0,name,line:'Bem-vindo ao destino.'}})
const block={id:2,kind:'block',x:-6,z:-4,y:0,scale:1,yaw:0,solid:true}
const mission={title:'Escolha',when:'talk',actor:1,x:0,z:1,radius:1,reward:'Chave solar',reply:{first:'Caminho do sol',second:'Caminho da lua',reward:'Folha lunar'}}
doc.entities.push(guide('Lia'));edit('start');edit('mission',{mission});edit('fork',{first:'Jardim solar',second:'Rio lunar'})
const authored=campaignData(doc),a=authored.active,routes=doc.mission.routes,link=routes.second,b=authored.collection.transition(link).to.scene
for(const [choice,title,item,reward] of [['first','Jardim solar','Chave solar','Fim solar'],['second','Rio lunar','Folha lunar','Fim lunar']]){
 const id=authored.collection.transition(routes[choice]).to.scene
 edit('open',{scene:id});doc.entities.push(guide('Guardião'),block)
 edit('mission',{chapter:title,mission:{title:'Fale com o guardião',when:'talk',actor:1,x:0,z:1,radius:1,reward,echo:{item,line:'Recebeu '+item}}})
}
edit('open',{scene:a});edit('menu',{title:'Travessia em continuidade',subtitle:'Falha de retomada',hud:'',still:false})
validate(doc)
const source={...doc,models:{}}
const bws=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let p,stage='setup'
async function open(file){p=await bws.newPage({offline:true,viewport:{width:1440,height:900},acceptDownloads:true});p.setDefaultTimeout(90000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href);return p}
const hud=text=>p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),text)
const motion=()=>p.locator('#lab-player-motion').evaluate(n=>({hidden:n.hidden,...n.dataset}))
const shot=name=>p.screenshot({path:join(out,name+'.png')})
async function start(){await p.locator('#lab-session-action-play').click();await p.waitForSelector('#lab-player-motion:not([hidden])',{state:'attached'});await p.focus('#lab-canvas')}
async function walk(text){await p.focus('#lab-canvas');await p.keyboard.down('w');try{await hud(text)}finally{await p.keyboard.up('w')}}
const saveEntries=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).map(k=>[k,localStorage.getItem(k)]))
const setSave=([key,raw])=>p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raw])
try{
 stage='author-import';await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 await p.setInputFiles('#lab-file',{name:'projeto.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))})
 await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.')
 const [saved]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);await saved.saveAs(join(out,'projeto.json'))
 const canonical=JSON.parse(await readFile(join(out,'projeto.json'),'utf8'));assert.deepEqual(canonical,source)
 const [html]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const file=join(out,'jogo.html');await html.saveAs(file);await p.close()
 stage='published-real-route';await open(file);const embedded=await publishedSnapshot(p,canonical)
 await start();await hud('Caminho da lua');await p.keyboard.press('2');await hud('Alcance a saída');await walk('Rio lunar');await hud('Recebeu Folha lunar');await hud('Inventário · Folha lunar')
 assert.equal(await p.locator('#journey-hud').getAttribute('data-chapter'),b)
 await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&+m.dataset.speed<.05&&m.dataset.grounded==='true'})
 await p.click('#journey-save');await hud('Partida salva')
 const stores=await saveEntries();assert.equal(stores.length,1);const [key,validRaw]=stores[0],valid=JSON.parse(validRaw)
 assert.equal(valid.payload.scene,b);assert.deepEqual(valid.payload.path,[{scene:a,choice:'second',link}]);assert.deepEqual(valid.payload.inventory,['Folha lunar'])
 assert.equal(valid.payload.objective.current,'event');assert.ok(valid.payload.runtime)
 receipt.valid=valid;await shot('01-valid-branch')
 // Canonical envelope remains accepted by the save codec, but its position
 // cannot be admitted by the actual native collision system. No game command
 // or authored asset is altered. The app must not overwrite this checkpoint.
 const {checksum,...corrupt}=structuredClone(valid)
 Object.assign(corrupt.payload.runtime.player,{x:block.x,z:block.z,y:0})
 const invalidRaw=checkpointJSON({...corrupt,checksum:checkpointChecksum(checkpointJSON(corrupt))})
 await setSave([key,invalidRaw]);await p.reload();await p.waitForSelector('#lab-session-action-play:visible')
 for(let i=1;i<=2;i++){
  stage='failed-start-'+i;await p.click('#lab-session-action-play')
  await p.waitForFunction(()=>{const n=document.querySelector('#lab-authored-session-menu');return n?.getAttribute('aria-busy')==='false'},null,{timeout:90000})
  const observed={menu:await p.locator('#lab-session-action-play').isVisible(),feedback:await p.locator('#lab-session-menu-feedback').textContent(),motion:await motion(),hud:await p.evaluate(()=>document.querySelector('#journey-hud')?.textContent??null),saveUnchanged:JSON.stringify(await saveEntries())===JSON.stringify([[key,invalidRaw]])}
  receipt['failure-'+i]=observed
  assert.equal(observed.menu,true,'failed retry must remain in menu, not detached map')
  assert.match(observed.feedback,/Ponto inicial bloqueado por objeto físico/)
  assert.equal(observed.motion.hidden,true);assert.equal(observed.saveUnchanged,true)
  await publishedSnapshot(p,canonical,embedded);await shot('0'+(i+1)+'-failure-preserved')
 }
 // Explicit test recovery with the exact prior valid save, not an app-side
 // fallback that erases progress. The same page must still own the complete
 // authored campaign and its route/inventory after two failed attempts.
 stage='valid-retry';await setSave([key,validRaw]);await start();await hud('Partida retomada');await hud('Recebeu Folha lunar');await hud('Inventário · Folha lunar')
 assert.equal(await p.locator('#journey-hud').getAttribute('data-chapter'),b)
 const current=await motion();assert.ok(Math.hypot(+current.x-valid.payload.runtime.player.x,+current.z-valid.payload.runtime.player.z)<.25)
 assert.deepEqual(await saveEntries(),[[key,validRaw]]);await publishedSnapshot(p,canonical,embedded);await shot('04-valid-retry')
 stage='branch-finish';await p.keyboard.press('1');await hud('Alcance a saída');await walk('Campanha concluída');await hud('Fim lunar')
 assert.match(await p.locator('#journey-hud').textContent(),/Inventário · Folha lunar · Fim lunar/);assert.deepEqual(await saveEntries(),[])
 await publishedSnapshot(p,canonical,embedded);await shot('05-final');assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 receipt.passed=true;receipt.document=embedded.sha256;console.log('PASS: two physical restore failures preserve checkpoint; valid retry preserves graph, route, inventory and authoring; final reward once')
}catch(error){receipt.passed=false;receipt.stage=stage;receipt.error=String(error);await shot('failure').catch(()=>{});throw error}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await bws.close()}
