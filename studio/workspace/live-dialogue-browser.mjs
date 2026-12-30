// Browser proof through the ordinary Studio file input, Play and standalone
// export. Only read native HUD/telemetry; all movement/choice are real keys.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {blank,validate} from '../world.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,checkCampaign} from '../campaign.js'
import {publishedSnapshot,publishedReturned} from '../../tools/studio-published-test.mjs'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {mkdir,readFile,writeFile} from 'node:fs/promises'

const initial=blank()
initial.playerSpawn={version:1,x:-8,z:2.5,yaw:0}
initial.entities=[{id:1,kind:'actor',x:-8,z:0,y:0,yaw:90,scale:1,solid:true,character:{role:'guide',life:80,strike:0,name:'Guia',line:'Siga o caminho.'}}]
initial.npcPatrols={version:1,actors:[{actorId:1,points:[{x:-8,z:0},{x:20,z:0}],speed:1.7,range:1,halfAngle:.2,memory:.4}]}
authorChapter(initial,{type:'start',title:'Viagem',id:'demo-123456',chapter:'Bosque'})
authorChapter(initial,{type:'mission',title:'Viagem',chapter:'Bosque',mission:{title:'Falar com o guia',when:'talk',actor:1,x:0,z:10,radius:1,reward:'Sinal'}})
authorChapter(initial,{type:'menu',title:'Viagem',chapter:'Bosque',subtitle:'Encontre o guia em movimento',still:false,hud:''})
validate(initial);checkCampaign(campaignData(initial))
if(process.argv.includes('--validate-only')){console.log('VALID',JSON.stringify(initial));process.exit(0)}

const out=resolve(process.env.DIALOGUE_PROOF_DIR??'dist/live-dialogue-proof')
const errors=[],requests=[],receipt={};let stage='setup',page
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(path){
 const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:720}})
 page=p;p.setDefaultTimeout(90000)
 p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'))
 p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await p.goto(pathToFileURL(resolve(path)).href)
 return p
}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
// All values are copied from visible production DOM, not injected game state.
function observe(){
 const motion=document.querySelector('#lab-player-motion')
 const hud=document.querySelector('#journey-hud')
 const perf=document.querySelector('#lab-performance')?.value??''
 const m=perf.match(/#1 · (patrol|alert) · ([0-9.]+) m\/s · X (-?[0-9.]+) \/ Z (-?[0-9.]+)/)
 if(!motion||motion.hidden||!hud||hud.hidden||!m)return null
 const player={x:+motion.dataset.x,z:+motion.dataset.z,tick:+motion.dataset.tick}
 const npc={x:+m[3],z:+m[4],speed:+m[2],mode:m[1]}
 if(![player.x,player.z,player.tick,npc.x,npc.z].every(Number.isFinite))return null
 return {player,npc,hud:hud.textContent,liveDist:Math.hypot(player.x-npc.x,player.z-npc.z),oldDist:Math.hypot(player.x+8,player.z)}
}
const read=p=>p.evaluate(observe)
// Playwright serializes this function by value; no game mutation, raf numeric polling.
const wait=async(p,phase,minTick=0)=>{
 const fn=new Function('arg','const state=('+observe.toString()+')();if(!state||state.player.tick<arg.minTick)return false;switch(arg.phase){case"departed":return state.npc.x>=-1&&state.oldDist<3&&state.liveDist>6;case"ticks":return true;case"near":return state.liveDist<3.25&&state.oldDist>5;case"accepted":return state.hud.includes("Alcance a saída");default:return false}')
 await p.waitForFunction(fn,{phase,minTick},{polling:100,timeout:180000})
 return read(p)
}
async function exercise(p,label){
 stage=label+'-departed';const r={};receipt[label]=r
 await p.focus('#lab-canvas')
 r.departed=await wait(p,'departed')
 assert.match(r.departed.hud,/Aproxime-se de Guia →/)
 assert.doesNotMatch(r.departed.hud,/Aceitar/)
 await p.screenshot({path:join(out,label+'-01-old-position.png')})
 stage=label+'-reject-old'
 await p.keyboard.press('1')
 r.rejected=await wait(p,'ticks',r.departed.player.tick+30)
 assert.ok(r.rejected.liveDist>6&&r.rejected.oldDist<3)
 assert.match(r.rejected.hud,/Aproxime-se de Guia/)
 assert.doesNotMatch(r.rejected.hud,/Alcance a saída|Aceitar/)
 stage=label+'-walk-real'
 await p.keyboard.down('KeyD')
 try{r.near=await wait(p,'near')}finally{await p.keyboard.up('KeyD')}
 assert.ok(r.near.liveDist<3.25&&r.near.oldDist>5)
 assert.match(r.near.hud,/Guia · Siga o caminho\./)
 assert.match(r.near.hud,/1  Aceitar/)
 await p.screenshot({path:join(out,label+'-02-near-live.png')})
 stage=label+'-accept-live';r.beforeAccept=await wait(p,'near');assert.match(r.beforeAccept.hud,/1  Aceitar/);await p.keyboard.press('1')
 r.accepted=await wait(p,'accepted',r.near.player.tick)
 assert.doesNotMatch(r.accepted.hud,/1  Aceitar|Conversa adiada/)
 assert.ok(r.accepted.oldDist>5)
 await p.screenshot({path:join(out,label+'-03-accepted.png')})
}
try{
 stage='editor-open';const p=await open(process.env.STUDIO_HTML??'dist/studio.html')
 await p.waitForSelector('#ws:not([inert])')
 await p.setInputFiles('#lab-file',{name:'guia-vivo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(initial))})
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')
 const authored=await save(p);assert.deepEqual(authored,{...initial,models:{}})
 stage='export';const html=join(out,'guia-vivo.html');await(await download(p,'#lab-publish')).saveAs(html)
 stage='editor-play';await p.click('#lab-play');await p.waitForSelector('#journey-hud:not([hidden])')
 await exercise(p,'editor')
 stage='editor-return';await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(p),authored)
 await p.close()
 stage='offline-open';const q=await open(html)
 await q.waitForSelector('#lab-session-action-play:not([hidden])')
 const embedded=await publishedSnapshot(q,authored)
 await q.click('#lab-session-action-play');await q.waitForSelector('#journey-hud:not([hidden])')
 await exercise(q,'offline')
 stage='offline-return';await q.keyboard.press('Escape');await publishedReturned(q);await publishedSnapshot(q,authored,embedded)
 await q.close()
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,...receipt,errors,requests},null,2)+'\n')
 console.log('Native Studio editor + exported standalone live dialogue PASS',receipt)
}catch(error){
 const ui=await page?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,hud:document.querySelector('#journey-hud')?.textContent,performance:document.querySelector('#lab-performance')?.value,motion:{...document.querySelector('#lab-player-motion')?.dataset},active:document.activeElement?.id})).catch(()=>null)
 await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),...receipt,errors,requests,ui},null,2)+'\n')
 throw error
}finally{await browser.close()}
