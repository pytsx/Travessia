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
import {blank,validate,makeWorld} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,sceneDoc} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const out=resolve(process.env.ECO_RETRY_OUT??'dist/published-ecology-retry')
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
edit('open',{scene:b});edit('menu',{title:'Travessia em continuidade',subtitle:'Falha de retomada',hud:'',still:false})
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
 const imported=JSON.parse(await readFile(join(out,'projeto.json'),'utf8'));assert.deepEqual(imported,source)
 // Paint the actual destination with native mouse input and advance its climate
 // from the Studio map. No synthetic game state or authored ecology injection.
 stage='paint-destination';await p.click('#ws-ecology');await p.click('#eco-stone');
 const map=await p.locator('#eco-map').boundingBox();await p.mouse.click(map.x+(0.5-4/64)*map.width,map.y+(0.5+7/64)*map.height)
 await p.waitForFunction(()=>!document.getElementById('eco-panel').hasAttribute('aria-busy'))
 await p.selectOption('#eco-weather','rain');await p.selectOption('#eco-days','15');await p.click('#eco-advance');
 await p.waitForFunction(()=>!document.getElementById('eco-panel').hasAttribute('aria-busy'))
 await p.waitForFunction(()=>document.getElementById('eco-summary').textContent.includes('Dia 15'))
 await shot('00-painted-stone-rain');await p.click('#eco-close')
 const [paintedFile]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);const painted=JSON.parse(await readFile(await paintedFile.path(),'utf8'))
 assert.equal(painted.campaign.active,b);assert.equal(painted.ecology.strokes.length,1);assert.equal(painted.ecology.strokes[0].kind,'stone');assert.deepEqual(painted.ecology.history,[{days:15,regime:'rain'}]);
 const regional=makeWorld(painted).field.ecology;assert.equal(regional.day,15);assert.ok(regional.points.some(o=>o.kind==='boulder'&&Math.hypot(o.x,o.z-7)<3.2),'stone in native pickup reach')
 const recipe=structuredClone(painted.ecology);authorChapter(painted,{type:'open',scene:a});
 const authoredPainted=sceneDoc(campaignData(painted).document,b).world;assert.deepEqual(authoredPainted.ecology,recipe)
 await p.setInputFiles('#lab-file',{name:'mundo-pintado.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(painted))});await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.')
 const [canonicalFile]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);const canonical=JSON.parse(await readFile(await canonicalFile.path(),'utf8'));assert.deepEqual(canonical,{...painted,models:{}})
 receipt.paint={recipe,day:regional.day,identity:regional.checkpoint().identity,chapter:b}
 await writeFile(join(out,'projeto.json'),JSON.stringify(canonical,null,2))
 const [html]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const file=join(out,'jogo.html');await html.saveAs(file);await p.close()
 stage='published-real-route';await open(file);const embedded=await publishedSnapshot(p,canonical)
 await start();await hud('Caminho da lua');await p.keyboard.press('2');await hud('Alcance a saída');await walk('Rio lunar');await hud('Recebeu Folha lunar');await hud('Inventário · Folha lunar')
 assert.equal(await p.locator('#journey-hud').getAttribute('data-chapter'),b)
 await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='0')
 await p.keyboard.press('h');await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1')
 const nativeBefore=await motion();assert.equal(nativeBefore.removed,'1');assert.ok(+nativeBefore.day>=15);receipt.nativeBefore=nativeBefore
 await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&+m.dataset.speed<.05&&m.dataset.grounded==='true'})
 await p.click('#journey-save');await hud('Partida salva')
 const stores=await saveEntries();assert.equal(stores.length,1);const [key,validRaw]=stores[0],valid=JSON.parse(validRaw)
 assert.equal(valid.payload.scene,b);assert.deepEqual(valid.payload.path,[{scene:a,choice:'second',link}]);assert.deepEqual(valid.payload.inventory,['Folha lunar'])
 assert.equal(valid.payload.objective.current,'event');assert.ok(valid.payload.runtime)
 const runtime=valid.payload.runtime;assert.equal(runtime.ecology.identity,receipt.paint.identity);assert.equal(runtime.ecology.removed.length,1);assert.deepEqual(runtime.ecology.added,[]);assert.equal(runtime.sky.version,1);assert.ok(runtime.ecology.slots>=15*16);assert.ok(Number.isFinite(runtime.elapsed));assert.ok(runtime.ecology.values.length>0)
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
 await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1')
 const current=await motion();assert.ok(Math.hypot(+current.x-valid.payload.runtime.player.x,+current.z-valid.payload.runtime.player.z)<.25);assert.equal(current.removed,'1');assert.ok(+current.day>=+nativeBefore.day);receipt.nativeRestored=current
 assert.deepEqual(await saveEntries(),[[key,validRaw]]);await publishedSnapshot(p,canonical,embedded);await shot('04-valid-retry')
 // A second native save after restoring must still own the same stone and
 // weather history, not replay the authoring recipe from day zero.
 await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return +m.dataset.speed<.05&&m.dataset.grounded==='true'})
 await p.click('#journey-save');await hud('Partida salva')
 const after=JSON.parse((await saveEntries())[0][1]).payload;assert.equal(after.scene,b);assert.deepEqual(after.path,valid.payload.path);assert.deepEqual(after.inventory,valid.payload.inventory);assert.deepEqual(after.objective,valid.payload.objective)
 assert.equal(after.runtime.ecology.identity,runtime.ecology.identity);assert.deepEqual(after.runtime.ecology.removed,runtime.ecology.removed);assert.deepEqual(after.runtime.ecology.added,runtime.ecology.added);assert.ok(after.runtime.ecology.slots>=runtime.ecology.slots);assert.ok(after.runtime.elapsed>=runtime.elapsed);assert.equal(after.runtime.sky.base.mode,runtime.sky.base.mode)
 receipt.after={ecology:{identity:after.runtime.ecology.identity,removed:after.runtime.ecology.removed,slots:after.runtime.ecology.slots},elapsed:after.runtime.elapsed,sky:after.runtime.sky,objective:after.objective};

 stage='branch-finish';await p.keyboard.press('1');await hud('Alcance a saída');await walk('Campanha concluída');await hud('Fim lunar')
 assert.match(await p.locator('#journey-hud').textContent(),/Inventário · Folha lunar · Fim lunar/);assert.deepEqual(await saveEntries(),[])
 await publishedSnapshot(p,canonical,embedded);await shot('05-final');assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 receipt.passed=true;receipt.document=embedded.sha256;console.log('PASS: painted chapter preserves stone, climate, graph, route, inventory, position and objective across two physical restore failures and a valid retry; final reward once')
}catch(error){receipt.passed=false;receipt.stage=stage;receipt.error=String(error);await shot('failure').catch(()=>{});throw error}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await bws.close()}
