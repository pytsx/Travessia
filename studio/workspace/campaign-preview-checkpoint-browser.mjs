import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,checkCampaign} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'

const segmented=()=>({...blank(),models:{},sceneSegments:{version:1,axis:'z',cuts:[0],ahead:6,behind:6}})
const single=segmented(),campaign=segmented()
const edit=(type,extra={})=>authorChapter(campaign,{type,id:'preview-separation',title:'Caminho',chapter:'Selva',...extra})
const mission=(z,reward)=>({when:'reach',title:'Alcance a saída',x:0,z,radius:1,reward})
edit('start');edit('mission',{mission:mission(-12,'A')});edit('append',{chapter:'Aqueronte'})
campaign.sceneSegments=structuredClone(single.sceneSegments)
edit('mission',{chapter:'Aqueronte',mission:mission(-24,'B')});edit('menu',{title:'Caminho',subtitle:'Duas cenas segmentadas',hud:'',still:false})
const [a,b]=campaignData(campaign).collection.order
edit('open',{scene:a});validate(campaign);checkCampaign(campaignData(campaign))
if(process.argv.includes('--validate-only')){console.log('VALID');process.exit(0)}
const out=resolve(process.env.PREVIEW_CHECKPOINT_DIR??'dist/campaign-preview-checkpoint-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let stage='setup',page
async function open(file){
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true});page=p;p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href);return p
}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await(await download(p,'#lab-save')).path(),'utf8'))
const snapshot=(p,label)=>p.screenshot({path:join(out,label+'.png')})
async function load(p,doc){
 await p.setInputFiles('#lab-file',{name:'project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')
}
async function checkpointControl(p){
 await p.click('#ws-world')
 if(!await p.locator('#lab-transition-checkpoint').isVisible())await p.locator('#ws-world-page summary').filter({hasText:/^Jogador$/}).click()
 await p.waitForSelector('#lab-transition-checkpoint:visible')
 return p.locator('#lab-transition-checkpoint')
}
const state=()=>{const m=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');return m&&!m.hidden?{x:+m.dataset.x,z:+m.dataset.z,tick:+m.dataset.tick,grounded:m.dataset.grounded==='true',speed:+m.dataset.speed,chapter:h&&!h.hidden?h.dataset.chapter:null,hud:h&&!h.hidden?h.textContent:null}:null}
const sessions=p=>p.evaluate(()=>Object.keys(sessionStorage).sort().filter(k=>k.includes('continuous-preview')).map(k=>[k,JSON.parse(sessionStorage.getItem(k))]))
const read=p=>p.evaluate(state)
async function start(p,published=false){
 await p.click(published?'#lab-session-action-play':'#lab-play');// Clean publication hides diagnostics by CSS, but retains live native motion data.
 await p.waitForSelector('#lab-player-motion:not([hidden])',{state:published?'attached':'visible'});await p.focus('#lab-canvas')
 const observed=await p.locator('#lab-player-motion').evaluate(n=>n.dataset.tick)
 await p.waitForFunction(t=>Number(document.querySelector('#lab-player-motion').dataset.tick)>0&&document.querySelector('#lab-player-motion').dataset.tick!==t,observed,{polling:100})
 return read(p)
}
async function leave(p){await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play]):not([inert])');assert.equal(await p.locator('#lab-player-motion').isVisible(),false)}
async function walk(p,{goal,chapter}){
 await p.focus('#lab-canvas');await p.keyboard.down('KeyW')
 let row
 try{
  const deadline=Date.now()+180000
  while(Date.now()<deadline){
   row=await read(p)
   if(row&&(chapter?row.chapter===chapter:row.z<=goal))break
   await new Promise(r=>setTimeout(r,100))
  }
  assert.ok(row&&(chapter?row.chapter===chapter:row.z<=goal),'walk did not reach requested native position/chapter')
 }finally{await p.keyboard.up('KeyW')}
 await p.waitForFunction(()=>{const m=document.querySelector('#lab-player-motion');return m&&!m.hidden&&+m.dataset.speed<.05&&m.dataset.grounded==='true'},{},{polling:100})
 return read(p)
}
const nearSpawn=(row,chapter)=>{assert.ok(row&&Math.hypot(row.x,row.z-7)<.7,JSON.stringify(row));if(chapter){assert.equal(row.chapter,chapter);assert.equal((row.hud.match(/Inventário/g)||[]).length,chapter===a?0:1)}}
try{
 stage='standalone-open';const p=await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,single)
 stage='standalone-enable';let control=await checkpointControl(p);assert.equal(await control.isDisabled(),false);await control.check()
 receipt.standaloneStart=await start(p);nearSpawn(receipt.standaloneStart)
 receipt.standaloneWalk=await walk(p,{goal:-5});assert.ok(receipt.standaloneWalk.z<-4.9)
 await leave(p);const marked=await sessions(p);receipt.standaloneSaved=marked
 assert.equal(marked.length,1);assert.ok(marked[0][1].payload.z<0)
 stage='standalone-resume';receipt.standaloneResume=await start(p);assert.ok(Math.abs(receipt.standaloneResume.z-marked[0][1].payload.z)<.15)
 await leave(p);assert.deepEqual(await save(p),single)
 const standaloneSessions=await sessions(p)
 stage='load-campaign';await load(p,campaign);control=await checkpointControl(p);assert.equal(await control.isDisabled(),true);assert.equal(await control.isChecked(),true,'retain the independent scene preference')
 assert.match(await control.locator('..').getAttribute('title'),/nova visita/)
 await snapshot(p,'01-campaign-checkpoint-disabled')
 const authored=await save(p);assert.deepEqual(authored,{...campaign,models:{}})
 for(let i=0;i<2;i++){
  stage='campaign-editor-'+i
  const first=await start(p);nearSpawn(first,a)
  const second=await walk(p,{chapter:b});nearSpawn(second,b);assert.match(second.hud,/Inventário · A/)
  const moved=await walk(p,{goal:-5});assert.equal(moved.chapter,b)
  receipt['editor-'+i]={first,second,moved}
  await snapshot(p,'02-editor-second-valley-'+i);await leave(p)
  assert.deepEqual(await sessions(p),standaloneSessions,'campaign must not read/write or erase the sandbox checkpoint')
  assert.deepEqual(await save(p),authored)
 }
 stage='export';const html=join(out,'caminho.html');await(await download(p,'#lab-publish')).saveAs(html);await p.close()
 stage='published-fresh';const q=await open(html);await q.waitForSelector('#lab-session-action-play:visible');const embedded=await publishedSnapshot(q,authored)
 const first=await start(q,true);nearSpawn(first,a)
 const second=await walk(q,{chapter:b});nearSpawn(second,b);assert.match(second.hud,/Inventário · A/)
 const moved=await walk(q,{goal:-5})
 stage='published-save';await q.click('#journey-save');await q.waitForFunction(()=>document.querySelector('#journey-hud').textContent.includes('Partida salva'))
 const saved=await q.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('campaign-')))))
 assert.equal(saved.payload.scene,b);assert.deepEqual(saved.payload.inventory,['A']);assert.ok(Math.abs(saved.payload.runtime.player.z-moved.z)<.15)
 await snapshot(q,'03-published-full-save')
 stage='published-resume';await q.reload();await q.waitForSelector('#lab-session-action-play:visible')
 const resumed=await start(q,true);assert.equal(resumed.chapter,b);assert.match(resumed.hud,/Partida retomada/);assert.match(resumed.hud,/Inventário · A/)
 assert.ok(Math.hypot(resumed.x-saved.payload.runtime.player.x,resumed.z-saved.payload.runtime.player.z)<.15)
 await publishedSnapshot(q,authored,embedded);await snapshot(q,'04-published-resumed')
 receipt.published={first,second,moved,saved,resumed};assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Standalone sandbox resumes, campaign editor starts fresh across cuts, published full save resumes PASS')
}catch(error){
 const ui=await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,hud:document.querySelector('#journey-hud')?.textContent,motion:{...document.querySelector('#lab-player-motion')?.dataset},checkpoint:document.querySelector('#lab-transition-checkpoint')?.checked})).catch(()=>null)
 await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n');throw error
}finally{await browser.close()}
