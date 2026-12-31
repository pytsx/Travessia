// Native Studio -> standalone export, the actual physical bridge, carried
// ecological stone, one live regional clock, save/reopen on the other bank.
// EXPECT_FAILURE=1 runs the old #495 witness: checkpoint must be preserved.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {blank,validate,makeWorld} from '../world.js'
import {territory} from '@travessia/engine/living-environment'
import {authorChapter} from '../authoring/chapters.js'
import {landscape} from '../authoring/landscape.js'
import {campaignData,sceneDoc} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const out=resolve(process.env.BRIDGE_ECO_DIR??'dist/bridge-ecology'),old=process.env.EXPECT_FAILURE==='1';await mkdir(out,{recursive:true})
const d=blank(),m={when:'reach',title:'Cruzar',x:0,z:1,radius:1.5,reward:'Ponte'},edit=(type,extra={})=>authorChapter(d,{type,id:'bridge-eco-native',title:'Vale vivo',chapter:'Vale',mission:m,...extra});
landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6});d.environment.surface='procedural';d.environment.weather='rain';d.ecology={...territory(42),strokes:[{kind:'stone',points:[[0,7],[12,7],[12,-14]],radius:9,strength:1,softness:.4,erase:false}]};
d.entities.push({id:1,kind:'ball',x:5,z:6,y:0,solid:true,scale:1,yaw:0});edit('start');edit('mission');const from=d.campaign.active;edit('append',{chapter:'Margem',location:'bridge'});const to=d.campaign.active;edit('mission',{chapter:'Margem',mission:{...m,z:-24,reward:'Margem'}});edit('open',{scene:from});edit('menu',{subtitle:'Uma região viva, duas margens',hud:'',still:false});validate(d)
const data=campaignData(d),world=sceneDoc(data.document,from).world,c=world.bridgeCourse
const near=makeWorld(world,null,null,{collection:data.document}).field.ecology.points.filter(o=>o.kind==='boulder'&&Math.hypot(o.x-world.playerSpawn.x,o.z-world.playerSpawn.z)<3.2);assert.ok(near.length)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={fixture:{seed:d.ecology.seed,near:near.map(o=>o.id),from,to,course:c}};let p,stage='setup'
async function open(file){p=await browser.newPage({offline:true,viewport:{width:1280,height:800},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href)}
const shot=name=>p.screenshot({path:join(out,name+'.png'),timeout:120000}),click=s=>p.locator(s).click()
const hud=t=>p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),t),chapter=id=>p.waitForFunction(id=>document.querySelector('#journey-hud')?.dataset.chapter===id,id)
const motion=()=>p.evaluate(()=>{const n=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');return n&&!n.hidden?{tick:+n.dataset.tick,x:+n.dataset.x,z:+n.dataset.z,grounded:n.dataset.grounded==='true',speed:+n.dataset.speed,carried:+n.dataset.carried,scene:h?.dataset.chapter,hud:h?.textContent}:null})
const saves=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).map(k=>[k,localStorage.getItem(k)]))
async function start(){await click('#lab-session-action-play');await p.waitForSelector('#lab-player-motion:not([hidden])',{state:'attached'});await p.focus('#lab-canvas')}
async function save(){await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.grounded==='true'&&+document.querySelector('#lab-player-motion').dataset.speed<.05);await click('#journey-save');await hud('Partida salva');const raw=await saves();assert.equal(raw.length,1);return JSON.parse(raw[0][1]).payload}
try{
 stage='author';await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await click('#ws-panels');await p.setInputFiles('#lab-file',{name:'bridge-ecology.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...d,models:{}}))});await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.');
 const [df]=await Promise.all([p.waitForEvent('download'),click('#lab-save')]);await df.saveAs(join(out,'projeto.json'));const authored=JSON.parse(await readFile(join(out,'projeto.json'),'utf8'));const [f]=await Promise.all([p.waitForEvent('download'),click('#lab-publish')]);const file=join(out,'jogo.html');await f.saveAs(file);await p.close()
 stage='collect';await open(file);const embedded=await publishedSnapshot(p,authored);await start();await chapter(from);await p.keyboard.press('h');await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1');await shot('01-pedra-origem');const first=await save();receipt.first=first;assert.equal(first.scene,from);assert.equal(first.runtime.ecology.removed.length,1);assert.equal(first.runtime.sky.base.mode,'rain');assert.ok(first.runtime.objects['1'])
 stage='cross';const samples=[];let deck,arrived;await p.focus('#lab-canvas');await p.keyboard.down('w');try{
  for(const deadline=Date.now()+240000;Date.now()<deadline;){const row=await motion();if(row&&row.tick!==samples.at(-1)?.tick)samples.push(row);if(row?.grounded&&!deck&&Math.abs(row.z-c.center)<1.5){deck=row;await shot('02-tabuleiro')};if(row?.scene===to){arrived=row;break};await new Promise(r=>setTimeout(r,100))}
 }finally{await p.keyboard.up('w')};assert.ok(deck&&arrived,JSON.stringify({deck,arrived,last:samples.at(-1)}));assert.ok(arrived.tick>deck.tick&&samples.every((r,i)=>!i||r.tick>=samples[i-1].tick));assert.ok(arrived.grounded&&c.sign*(arrived.z-c.center)>=8);assert.equal(arrived.carried,1);const second=await save();receipt.cross={deck,arrived,samples};receipt.second=second;assert.equal(second.scene,to);assert.deepEqual(second.inventory,['Ponte']);assert.deepEqual(second.runtime.ecology.removed,first.runtime.ecology.removed);assert.equal(second.runtime.ecology.identity,first.runtime.ecology.identity);assert.ok(second.runtime.time>first.runtime.time&&second.runtime.sky.base.time>first.runtime.sky.base.time&&second.runtime.elapsed>first.runtime.elapsed);await shot('03-margem-salva');const saved=await saves()
 stage='reopen';await p.reload();await p.waitForSelector('#lab-session-action-play:visible');if(old){
  await click('#lab-session-action-play');await p.waitForFunction(()=>document.querySelector('#lab-status[data-error]')?.textContent.includes('Memória ecológica incompatível com este território.'));assert.deepEqual(await saves(),saved);assert.ok(!(await motion()));await shot('04-baseline-falha');receipt.expectedFailureObserved=true;receipt.passed=true;console.log('EXPECTED FAIL: old #495 cannot restore ecological checkpoint on destination bank; save preserved')
 }else{
  await start();await hud('Partida retomada');await chapter(to);await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1');const row=await motion();assert.ok(Math.hypot(row.x-second.runtime.player.x,row.z-second.runtime.player.z)<.25);assert.deepEqual(await saves(),saved);await shot('04-reabertura');const third=await save();receipt.third=third;assert.equal(third.runtime.ecology.identity,second.runtime.ecology.identity);assert.deepEqual(third.runtime.ecology.removed,second.runtime.ecology.removed);assert.ok(third.runtime.sky.base.time>=second.runtime.sky.base.time);assert.ok(third.runtime.elapsed>=second.runtime.elapsed);assert.deepEqual(third.inventory,['Ponte']);await publishedSnapshot(p,authored,embedded);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);receipt.passed=true;console.log('PASS: actual bridge carries one ecological stone; shared regional clock and identity persist, destination checkpoint reopens offline')
 }
}catch(e){receipt.passed=false;receipt.stage=stage;receipt.error=String(e);receipt.motion=await motion().catch(()=>null);await shot('failure').catch(()=>{});throw e}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await browser.close()}
