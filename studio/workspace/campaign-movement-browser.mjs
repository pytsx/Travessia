import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,sceneDoc} from '../campaign.js'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'

const initial=blank(),edit=(type,extra={})=>authorChapter(initial,{type,id:'profile-proof',title:'Caminho',chapter:'Selva',...extra})
edit('start');edit('mission',{mission:{when:'reach',title:'Chegar ao Aqueronte',x:0,z:-10,radius:1,reward:'A'}});validate(initial)
const out=resolve(process.env.CAMPAIGN_MOVEMENT_DIR??'dist/campaign-movement-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const errors=[],requests=[],receipt={};let page,stage='setup'
async function open(file){
 const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true});page=p;p.setDefaultTimeout(90000)
 p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await p.goto(pathToFileURL(resolve(file)).href);return p
}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async(p,name)=>{const file=join(out,name);await(await download(p,'#lab-save')).saveAs(file);return JSON.parse(await readFile(file,'utf8'))}
async function load(p,doc){
 await p.setInputFiles('#lab-file',{name:'campanha.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')
}
async function profile(p){
 await p.click('#ws-world');if(!await p.locator('#lab-movement-profile').isVisible())await p.locator('#ws-world-page summary').filter({hasText:/^Jogador$/}).click()
 await p.waitForSelector('#lab-movement-profile:visible')
}
const read=()=>{const m=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud');return m&&!m.hidden&&h&&!h.hidden?{chapter:h.dataset.chapter,tick:+m.dataset.tick,z:+m.dataset.z,speed:+m.dataset.speed,dashes:+m.dataset.dashCount,grounded:m.dataset.grounded==='true',complete:h.dataset.complete==='true',hud:h.textContent}:null}
async function walk(p,id,target,label){
 stage='walk-'+label;await p.focus('#lab-canvas');await p.keyboard.down('KeyW')
 const trace=[]
 try{
  const deadline=Date.now()+180000
  while(Date.now()<deadline){
   const row=await p.evaluate(read)
   if(row){
    if(!trace.length||row.tick!==trace.at(-1).tick||row.chapter!==trace.at(-1).chapter)trace.push(row)
    if(target?row.chapter===target:row.complete)break
   }
   await new Promise(r=>setTimeout(r,100))
  }
 }finally{await p.keyboard.up('KeyW')}
 receipt[label]=trace
 const own=trace.filter(r=>r.chapter===id)
 assert.ok(own.length>=5&&own.some(r=>r.grounded&&Math.abs(r.speed-2.35)<.03))
 assert.ok(own.every(r=>r.speed<=2.36&&r.dashes===0),'unexpected acceleration or dash')
 assert.ok(target?trace.at(-1).chapter===target:trace.at(-1).complete)
 await p.screenshot({path:join(out,label+'.png')})
}
try{
 stage='open';const p=await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels');await load(p,initial)
 stage='choose-exploration';await profile(p);await p.selectOption('#lab-movement-profile','explore');const chosen=await save(p,'01-explore.json');assert.equal(chosen.movementProfile,'explore')
 await p.click('#ws-story');await p.waitForSelector('#lab-story:not([hidden])')
 stage='append';await p.fill('#story-next','Aqueronte');await p.selectOption('#story-location','');await p.click('#story-append');await p.waitForFunction(()=>document.querySelector('#story-chapter').value==='Aqueronte')
 await p.fill('#story-quest','Encontre a saída');await p.fill('#story-x','0');await p.fill('#story-z','-10');await p.fill('#story-reward','B');await p.click('#story-save');assert.equal(await p.locator('#story-error').evaluate(n=>n.value),'')
 const inherited=await save(p,'02-inherited.json');assert.equal(inherited.movementProfile,'explore')
 const [a,b]=campaignData(inherited).collection.order
 stage='independent-edit';await profile(p);assert.equal(await p.inputValue('#lab-movement-profile'),'explore');await p.selectOption('#lab-movement-profile','action')
 const overridden=await save(p,'03-overridden.json');assert.equal(overridden.movementProfile,'action');assert.equal(sceneDoc(campaignData(overridden).document,a).world.movementProfile,'explore')
 await p.screenshot({path:join(out,'override-action.png')})
 await p.click('#lab-undo');assert.deepEqual(await save(p,'04-undo.json'),inherited)
 await p.click('#lab-redo');assert.deepEqual(await save(p,'05-redo.json'),overridden)
 await p.click('#lab-undo');await p.click('#lab-chapters button:first-child');await p.waitForSelector('#story-menu:visible');await p.click('#story-menu');await p.click('#lab-chapters button:first-child')
 const authored=await save(p,'06-final.json');assert.equal(authored.movementProfile,'explore');assert.equal(sceneDoc(campaignData(authored).document,b).world.movementProfile,'explore')
 stage='reopen';await load(p,authored);assert.deepEqual(await save(p,'07-reopen.json'),authored)
 stage='export';const html=join(out,'caminho.html');await(await download(p,'#lab-publish')).saveAs(html);await p.close()
 stage='offline';const q=await open(html);await q.waitForSelector('#lab-session-action-play:not([hidden])');const snap=await publishedSnapshot(q,authored);await q.click('#lab-session-action-play');await q.waitForSelector('#journey-hud:not([hidden])')
 await walk(q,a,b,'08-selva');await walk(q,b,null,'09-aqueronte')
 assert.match(await q.locator('#journey-hud').textContent(),/Inventário · A · B/);await publishedSnapshot(q,authored,snap)
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n');console.log('Studio authoring inherited movement, per-scene override and real standalone walking PASS')
}catch(error){
 const ui=await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,storyError:document.querySelector('#story-error')?.value,profile:document.querySelector('#lab-movement-profile')?.value,hud:document.querySelector('#journey-hud')?.textContent,motion:{...document.querySelector('#lab-player-motion')?.dataset}})).catch(()=>null)
 await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n');throw error
}finally{await browser.close()}
