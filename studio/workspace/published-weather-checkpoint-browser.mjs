// A real exported game reopens a deterministic 160s checkpoint. The test
// installs a valid checkpoint built by the native campaign+weather authorities
// (setup only); gameplay, saving, reload, chapter transition use actual UI.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blank,makeWorld} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,campaignVisit,campaignWorld} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const dt=1/60,out=resolve(process.env.WEATHER_PROOF_DIR??'dist/weather-proof');await mkdir(out,{recursive:true})
const doc=blank(),mission={title:'Cruzar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0}
const edit=(type,extra={})=>authorChapter(doc,{type,id:'weather-proof-123',title:'Clima persistente',chapter:'Vale',mission,...extra})
doc.environment={...environmentDefaults,mode:'outdoor',weather:'auto',hour:15};edit('start');edit('mission');edit('append',{chapter:'Bosque'});
const second=doc.campaign.active;doc.environment={...environmentDefaults,mode:'outdoor',weather:'storm',hour:4};edit('mission',{chapter:'Bosque'});const first=campaignData(doc).document.entry
edit('open',{scene:first});edit('menu',{subtitle:'Uma viagem de climas',hud:'',still:false});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let p,stage='setup'
async function open(path){p=await browser.newPage({offline:true,viewport:{width:1280,height:800},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(path)).href)}
const shot=name=>p.screenshot({path:join(out,name+'.png'),timeout:120000})
const click=s=>p.locator(s).click()
const hud=t=>p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),t)
const chapter=id=>p.waitForFunction(id=>document.querySelector('#journey-hud')?.dataset.chapter===id,id)
const motion=()=>p.evaluate(()=>Object.fromEntries(Object.entries(document.querySelector('#lab-player-motion').dataset).map(([k,v])=>[k,Number.isFinite(+v)?+v:v])))
const saves=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).map(k=>[k,localStorage.getItem(k)]))
async function start(){await click('#lab-session-action-play');await p.waitForSelector('#lab-player-motion:not([hidden])',{state:'attached'});await p.focus('#lab-canvas')}
async function save(){await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.grounded==='true'&&+document.querySelector('#lab-player-motion').dataset.speed<.05);await click('#journey-save');await hud('Partida salva');const raw=await saves();assert.equal(raw.length,1);return JSON.parse(raw[0][1]).payload}
const expectedSky=(world,prior,to)=>{
 const clock=makeWorld(world,null,prior).climate
 let t=prior?.time??0;const steps=Math.round((to-t)/dt)
 assert.ok(steps>=0&&steps<10000)
 for(let i=0;i<steps;i++){t+=dt;clock.advance(t)}
 assert.ok(Math.abs(t-to)<1e-8);return clock.checkpoint()
}
function nearSky(actual,expected){assert.equal(actual.mode,expected.mode);for(const k of ['time','windTravel','from','to'])assert.ok(Math.abs(actual[k]-expected[k])<1e-8,`${k} ${actual[k]} != ${expected[k]}`);assert.deepEqual(actual.source,expected.source);assert.equal(actual.transition,expected.transition);assert.equal(actual.skip,expected.skip)}
try{
 stage='author-export';await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await click('#ws-panels');await p.setInputFiles('#lab-file',{name:'weather.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...doc,models:{}}))});await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.');
 const [d]=await Promise.all([p.waitForEvent('download'),click('#lab-save')]);await d.saveAs(join(out,'projeto.json'));const authored=JSON.parse(await readFile(join(out,'projeto.json'),'utf8'))
 const [f]=await Promise.all([p.waitForEvent('download'),click('#lab-publish')]);const file=join(out,'jogo.html');await f.saveAs(file);await p.close()
 const data=campaignData(authored),world=campaignWorld(data,first),clock=makeWorld(world).climate
 let time=0;for(let i=0;i<9600;i++){time+=dt;clock.advance(time)}
 assert.ok(clock.state.rain>.5)
 const initial={time,sky:clock.checkpoint(),player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:{},observers:{},patrol:{}}
 function seed(runtime){const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};assert.ok(campaignVisit(data,{storage}).save(runtime));return [...map]}
 stage='native-resume';await open(file);const embedded=await publishedSnapshot(p,authored);await p.evaluate(rows=>rows.forEach(([k,v])=>localStorage.setItem(k,v)),seed(initial));await p.reload();await start();await hud('Partida retomada');await chapter(first);await shot('01-chuva-retomada');
 const one=await save();receipt.first=one;assert.equal(one.scene,first);nearSky(one.runtime.sky,expectedSky(world,initial,one.runtime.time));assert.ok(one.runtime.time>=time)
 await p.reload();await start();await hud('Partida retomada');await chapter(first);await shot('02-reabertura');const two=await save();receipt.reopened=two;nearSky(two.runtime.sky,expectedSky(world,one.runtime,two.runtime.time));assert.ok(two.runtime.time>=one.runtime.time)
 stage='discrete-chapter';await p.keyboard.down('w');try{await chapter(second)}finally{await p.keyboard.up('w')};await hud('Inventário · Luz');await shot('03-nova-cena-tempestade');const three=await save();receipt.next=three;assert.equal(three.scene,second);assert.ok(three.runtime.time<time);nearSky(three.runtime.sky,expectedSky(campaignWorld(data,second),null,three.runtime.time));assert.equal(three.runtime.sky.mode,'storm');await publishedSnapshot(p,authored,embedded);await p.close()
 stage='legacy';await open(file);const {sky,...legacy}=initial;await p.evaluate(rows=>rows.forEach(([k,v])=>localStorage.setItem(k,v)),seed(legacy));await p.reload();await start();await hud('Partida retomada');await chapter(first);await shot('04-save-legado');const old=await save();receipt.legacy=old;nearSky(old.runtime.sky,expectedSky(world,initial,old.runtime.time));await publishedSnapshot(p,authored);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);receipt.passed=true;console.log('PASS: native export restores outdoor climate checkpoint, preserves accumulated wind on reload, advances new chapter clock only at discrete transition, accepts legacy')
}catch(e){receipt.passed=false;receipt.stage=stage;receipt.error=String(e);receipt.motion=await motion().catch(()=>null);await shot('failure').catch(()=>{});throw e}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await browser.close()}
