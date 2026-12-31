// Actual exported A/B. Native A generates the save with one carried stone;
// B consumes those exact bytes (no synthetic gameplay state) and migrates
// them before the same mouse-free legal lane is exercised with keyboard.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blank,validate} from '../world.js'
import {territory} from '@travessia/engine/living-environment'
import {authorChapter} from '../authoring/chapters.js'
import {landscape} from '../authoring/landscape.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const arm=process.env.ARM??'B',out=resolve(process.env.CORRIDOR_DIR??'dist/corridor-'+arm);assert.ok(['A','B'].includes(arm));await mkdir(out,{recursive:true})
const doc=blank(),m={when:'reach',title:'Cruzar',x:0,z:1,radius:1.5,reward:'Ponte'},edit=(type,extra={})=>authorChapter(doc,{type,id:'bridge-eco-native',title:'Vale vivo',chapter:'Vale',mission:m,...extra});
landscape(doc,'river',{width:6,biome:'dark-forest',amplitude:6});doc.environment.surface='procedural';doc.environment.weather='rain';doc.movementProfile='explore';doc.ecology={...territory(42),strokes:[{kind:'stone',points:[[0,7],[12,7],[12,-14]],radius:9,strength:1,softness:.4,erase:false}]};
doc.entities.push({id:1,kind:'ball',x:5,z:6,y:0,solid:true,scale:1,yaw:0});edit('start');edit('mission');const from=doc.campaign.active;edit('append',{chapter:'Margem',location:'bridge'});const to=doc.campaign.active;edit('mission',{chapter:'Margem',mission:{...m,z:-24,reward:'Margem'}});edit('open',{scene:from});edit('menu',{subtitle:'Uma região viva, duas margens',hud:'',still:false});validate(doc)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={arm,from,to};let p,stage='setup'
async function open(file){p=await browser.newPage({offline:true,viewport:{width:1280,height:800},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href)}
const shot=name=>p.screenshot({path:join(out,name+'.png'),timeout:120000}),click=s=>p.locator(s).click(),hud=t=>p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),t),chapter=id=>p.waitForFunction(id=>document.querySelector('#journey-hud')?.dataset.chapter===id,id)
const motion=()=>p.evaluate(()=>{const n=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');return n&&!n.hidden?{tick:+n.dataset.tick,x:+n.dataset.x,z:+n.dataset.z,grounded:n.dataset.grounded==='true',speed:+n.dataset.speed,carried:+n.dataset.carried,scene:h?.dataset.chapter,hud:h?.textContent}:null})
const saves=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).map(k=>[k,localStorage.getItem(k)]))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function start(){await click('#lab-session-action-play');await p.waitForSelector('#lab-player-motion:not([hidden])',{state:'attached'});await p.focus('#lab-canvas')}
const settle=()=>p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.grounded==='true'&&+document.querySelector('#lab-player-motion').dataset.speed<.05)
async function save(){await settle();await click('#journey-save');await hud('Partida salva');const raw=await saves();assert.equal(raw.length,1);return JSON.parse(raw[0][1]).payload}
async function adjust(axis,target){
 for(let tries=0;tries<8;tries++){
  const row=await motion(),delta=target-row[axis];if(Math.abs(delta)<=.12)return row;const key=axis==='x'?(delta>0?'d':'a'):(delta>0?'s':'w'),sign=Math.sign(delta)
  await p.focus('#lab-canvas');await p.keyboard.down(key);try{const limit=Date.now()+45000;while(Date.now()<limit){const r=await motion();if(r&&(target-r[axis])*sign<=.17)break;await wait(80)}}finally{await p.keyboard.up(key)};await settle()
 }throw Error('Não foi possível alinhar a faixa real: '+JSON.stringify(await motion()))
}
try{
 stage='author-export';await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await click('#ws-panels');await p.setInputFiles('#lab-file',{name:'corridor.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...doc,models:{}}))});await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.');
 const [df]=await Promise.all([p.waitForEvent('download'),click('#lab-save')]);await df.saveAs(join(out,'projeto.json'));const authored=JSON.parse(await readFile(join(out,'projeto.json'),'utf8'));const [f]=await Promise.all([p.waitForEvent('download'),click('#lab-publish')]);const file=join(out,'jogo.html');await f.saveAs(file);await p.close()
 stage='native-start';await open(file);const embedded=await publishedSnapshot(p,authored)
 if(arm==='A'){
  await start();await p.keyboard.press('h');await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1');const first=await save();receipt.origin=first;assert.deepEqual(first.runtime.ecology.removed,[1001172]);await writeFile(join(out,'legacy-native-save.json'),JSON.stringify(await saves()));await shot('01-pedra-origem')
 }else{
  const a=JSON.parse(await readFile(resolve(process.env.A_DIR,'receipt.json'),'utf8')),legacy=JSON.parse(await readFile(resolve(process.env.A_DIR,'legacy-native-save.json'),'utf8'));assert.ok(a.passed||(a.arm==='A'&&a.stage==='lane-walk'&&a.lane?.progress<2&&a.lane?.last?.speed<.05&&a.errors?.length===0&&a.requests?.length===0&&a.error?.includes('baseline should obstruct or visibly deflect')),'verified real native A blockage despite harness false negative');assert.deepEqual(authored,JSON.parse(await readFile(resolve(process.env.A_DIR,'projeto.json'),'utf8')))
  await p.evaluate(rows=>rows.forEach(([k,v])=>localStorage.setItem(k,v)),legacy);await p.reload();await start();await hud('Partida retomada');await chapter(from);await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1');receipt.legacy=a.origin;const first=await save();receipt.origin=first;assert.notEqual(first.runtime.ecology.identity,a.origin.runtime.ecology.identity);assert.deepEqual(first.runtime.ecology.removed,a.origin.runtime.ecology.removed);assert.ok(first.runtime.sky.base.time>=a.origin.runtime.sky.base.time);await shot('01-pedra-migrada')
 }
 stage='lane-align';await adjust('x',1.38);await adjust('z',4.7);await shot('02-faixa-entrada');const first=await motion();assert.ok(Math.abs(first.x-1.38)<=.15&&Math.abs(first.z-4.7)<=.15&&first.carried===1)
 stage='lane-walk';await p.focus('#lab-canvas');const rows=[];let last;await p.keyboard.down('w');try{const limit=Date.now()+180000;while(Date.now()<limit){const r=await motion();if(r&&r.tick!==rows.at(-1)?.tick)rows.push(r);if(r&&r.tick-first.tick>=180){last=r;break};await wait(80)}}finally{await p.keyboard.up('w')};assert.ok(last);await settle();const end=await motion();receipt.lane={first,last,end,rows,progress:first.z-last.z};await shot('03-faixa-resultado')
 if(arm==='A'){assert.ok(receipt.lane.progress<2||(receipt.lane.progress<5.9&&Math.abs(last.x-first.x)>.45),'baseline should obstruct or visibly deflect the selected legal lane');receipt.expectedObstruction=true}
 else{
  assert.ok(receipt.lane.progress>5.5&&Math.abs(last.x-first.x)<.12,'reserved deck must allow the same lane');assert.ok(last.grounded);assert.equal(last.carried,1)
  stage='cross';await p.focus('#lab-canvas');await p.keyboard.down('w');try{await chapter(to)}finally{await p.keyboard.up('w')};await hud('Inventário · Ponte');const second=await save();receipt.second=second;assert.equal(second.scene,to);assert.deepEqual(second.runtime.ecology.removed,receipt.origin.runtime.ecology.removed);assert.equal(second.runtime.ecology.identity,receipt.origin.runtime.ecology.identity);assert.ok(second.runtime.sky.base.time>receipt.origin.runtime.sky.base.time);assert.ok(second.runtime.objects['1']);await shot('04-margem-salva')
  stage='reopen';const saved=await saves();await p.reload();await start();await hud('Partida retomada');await chapter(to);await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.carried==='1');const at=await motion();assert.ok(Math.hypot(at.x-second.runtime.player.x,at.z-second.runtime.player.z)<.25);assert.deepEqual(await saves(),saved);await shot('05-reabertura');const third=await save();receipt.third=third;assert.equal(third.runtime.ecology.identity,second.runtime.ecology.identity);assert.deepEqual(third.runtime.ecology.removed,second.runtime.ecology.removed);await publishedSnapshot(p,authored,embedded)
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);receipt.passed=true;console.log(`${arm} PASS: actual native KCC lane progress ${receipt.lane.progress.toFixed(3)} m`)
}catch(e){receipt.passed=false;receipt.stage=stage;receipt.error=String(e);receipt.motion=await motion().catch(()=>null);await shot('failure').catch(()=>{});throw e}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await browser.close()}
