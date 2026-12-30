// Full production flow. Only visible controls, files, downloads and input
// devices can change the project and the visit. Sample native KCC telemetry.
import {chromium} from 'playwright-core'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const out=process.env.BRIDGE_DIR??'dist/bridge-proof'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const context=await browser.newContext({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
const trace=[],errors=[],requests=[],events=[],stages=[],frames=[]
const integrated=process.env.BRIDGE_SIMPLE!=='1'
let p,stage=''
async function open(file){
 p=await context.newPage()
 p.setDefaultTimeout(120000)
 p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 p.on('console',e=>{if(e.type()==='error'||/GL_INVALID|CONTEXT_LOST_WEBGL/.test(e.text()))errors.push(e.text())})
 await p.goto(pathToFileURL(file).href)
}
const mark=name=>{stage=name;stages.push({stage,at:Date.now()});console.log(new Date().toISOString(),name)}
const action=(type,target,detail={})=>events.push({stage,at:Date.now(),type,target,...detail})
const visible=s=>p.waitForSelector(s)
const shot=s=>p.screenshot({path:out+'/'+s+'.png'})
async function click(s,position){
 const el=p.locator(s)
 await el.scrollIntoViewIfNeeded()
 const box=await el.boundingBox()
 action('click',s,{cursor:{x:box.x+(position?.x??box.width/2),y:box.y+(position?.y??box.height/2)}})
 await el.click({position})
}
async function type(s,v){
 await click(s)
 await p.keyboard.press('Control+a')
 action('type',s,{value:String(v)})
 await p.keyboard.insertText(String(v))
 await p.keyboard.press('Tab')
}
async function choose(s,value){
 const el=p.locator(s)
 const opts=await el.locator('option').evaluateAll(os=>os.filter(o=>!o.disabled).map(o=>o.value))
 const index=opts.indexOf(String(value))
 assert.ok(index>=0,s+' sem '+value)
 await click(s);await p.keyboard.press('Escape')
 await el.focus();await p.keyboard.press('Home')
 for(let i=0;i<index;i++)await p.keyboard.press('ArrowDown')
 await p.keyboard.press('Enter')
 action('keyboard',s,{value})
 assert.equal(await el.inputValue(),String(value))
}
async function check(){
 const e=await p.locator('#story-error,#story-bridge-error,#cast-error,#land-error,#lab-status[data-error]').allTextContents()
 assert.deepEqual(e.filter(Boolean),[])
}
async function save(btn,name){
 const [d]=await Promise.all([p.waitForEvent('download'),click(btn)])
 await d.saveAs(out+'/'+name);return readFile(out+'/'+name,'utf8')
}
async function cast(kind,name,x,z){
 mark(kind==='guide'?'Guia e diálogo':'Vigia e perseguição')
 await click('#ws-content')
 await click('[data-insert='+kind+']')
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
 const box=await p.locator('#lab-canvas').boundingBox()
 await click('#lab-canvas',{x:Math.round(box.width*(x ? .58 : .46)),y:Math.round(box.height*.7)})
 await visible('#cast-person')
 await type('#lab-x',x);await type('#lab-z',z)
 await type('#cast-name',name)
 if(kind==='guide')await type('#cast-line','A sentinela guarda o caminho. Use Brasa e leve este ramo ao outro lado.')
 else await choose('#cast-response','chase')
 await type('#cast-sight',10)
 await click('#cast-actor');await check()
 await p.locator('#cast-person').scrollIntoViewIfNeeded()
 await shot('01-'+kind)
 await click('#ws-unselect')
}
async function reopen(file){
 await click('#ws-file')
 const [dialog]=await Promise.all([p.waitForEvent('filechooser'),click('#lab-open')])
 action('file','Abrir projeto')
 await dialog.setFiles(file)
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
 await check()
}
async function project(){
 await open('dist/studio.html')
 await visible('#ws:not([inert])')
 if(process.env.BRIDGE_DOCUMENT){
   mark('Projeto reaberto')
   await reopen(process.env.BRIDGE_DOCUMENT)
   return publish()
 }
 mark('Novo projeto')
 await click('#ws-file');await click('#ws-new');await visible('#ws:not([inert])')
 await shot('00-inicio')
 mark('Vale e rio')
 await click('[data-land=terrain]')
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Mundo editado'))
 await click('[data-land=river]')
 await p.waitForFunction(()=>document.querySelector('#lab-river-crossing-runtime').dataset.active==='true')
 await check();await shot('01-vale')
 if(integrated){
   mark('Bosque procedural')
   await type('#land-count','16');await type('#land-radius','18')
   await click('[data-land=grove]');await p.waitForFunction(()=>document.querySelectorAll('[data-entity]').length===16)
   await cast('guide','Virgílio',2,5)
   await cast('enemy','Sentinela',0,3)
   mark('Feitiço e custo')
   await type('#cast-spell','Brasa')
   await click('#cast-apply');await check();await shot('01-brasa')
 }
 mark('Missão da primeira margem')
 await click('#ws-story')
 await type('#story-title','Entre duas margens');await type('#story-chapter','Selva Escura');await click('#story-start')
 if(integrated){
   await choose('#story-when','talk')
   await choose('#story-opponent',await p.locator('#story-opponent option').last().getAttribute('value'))
 }
 await type('#story-quest',integrated?'Peça passagem':'Atravesse a ponte');await type('#story-reward','Ramo')
 await click('#story-save');await check()
 mark('Conectar a outra margem')
 await type('#story-next','Aqueronte')
 await choose('#story-location','bridge')
 await type('#story-ahead',20)
 await shot('02-ponte')
 await click('#story-append')
 await p.waitForFunction(()=>document.querySelector('#story-chapter').value==='Aqueronte'||document.querySelector('#story-bridge-error').value)
 await check()
 await type('#story-quest','Alcance a clareira');await type('#story-reward','Óbolo')
 await click('#story-save');await check()
 await click('#story-menu');await click('#story-check');await check()
 await click('#lab-chapters button:first-child')
 await shot('03-projeto')
 return publish()
}
async function publish(){
 const source=await save('#lab-save','Margens.json'),doc=JSON.parse(source)
 assert.equal(doc.campaign.collection.transitions[0].mode,'continuous')
 assert.equal(doc.bridgeCourse.ahead,20)
 mark('Exportar HTML')
 const game=await save('#lab-publish','Margens.html')
 assert.equal(game.includes('id="ws"'),false)
 assert.deepEqual(JSON.parse(game.split('id="travessia-world">')[1].split('</script>')[0]).campaign,doc.campaign)
 await p.close()
 return doc
}
const waitHud=s=>p.waitForFunction(v=>document.querySelector('#journey-hud')?.textContent.includes(v),s)
async function walk(key,goal,dir){
 action('key','Shift + '+key.toUpperCase())
 await p.keyboard.down('Shift');await p.keyboard.down(key)
 try{
  const rows=await p.evaluate(async({goal,dir})=>{
    const list=[],start=performance.now()
    for(;;){
      await new Promise(requestAnimationFrame)
      const data=document.querySelector('#lab-player-motion').dataset,hud=document.querySelector('#journey-hud')
      list.push({tick:+data.tick,x:+data.x,z:+data.z,feet:+data.feetHeight,support:+data.groundHeight,grounded:data.grounded==='true',
        water:+data.waterDepth,chapter:hud.dataset.chapter,region:hud.dataset.region})
      if(dir*(+data.z-goal)>=0||performance.now()-start>145000)return list
    }
  },{goal,dir})
  trace.push(...rows)
  console.log(key,rows.length,rows.at(-1))
  assert.ok(dir*(rows.at(-1).z-goal)>=0,'trajeto bloqueado')
 }finally{await p.keyboard.up(key);await p.keyboard.up('Shift')}
}
async function continueGame(tag,doc,stage,expectedMana){
 mark('Salvar e retomar · '+tag)
 await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('recarga 0'))
 await click('#journey-save')
 await p.waitForFunction(()=>/Partida salva|Falha|Não foi possível/.test(document.querySelector('#journey-hud').textContent))
 const row=await p.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('campaign-')))))
 assert.equal(row.version,2)
 const state=row.payload,r=state.runtime,guard=doc.mission.opponent
 console.log('Gravado',tag,state.objective.current,r.player,r.time)
 assert.equal(state.project,doc.campaign.id)
 assert.equal(state.objective.current,stage)
 assert.ok(r.patrol[guard].body.z>3)
 assert.equal(r.observers[doc.mission.actor].actor,'actor-'+doc.mission.actor)
 assert.ok(r.combat.authority.tick>0)
 const life=await p.innerText('#journey-hud').then(v=>v.match(/Vida ([\d.]+)/)[1])
 await writeFile(out+'/'+tag+'.json',JSON.stringify(row,null,2))
 await p.close()
 await open(out+'/Margens.html')
 await click('#lab-session-action-play')
 await waitHud('Partida retomada')
 await waitHud('Mana '+expectedMana)
 await p.waitForFunction(time=>Number(document.querySelector('#lab-player-motion').dataset.tick)>Math.round(time*60),r.time)
 const after=await p.evaluate(()=>({...document.querySelector('#lab-player-motion').dataset}))
 console.log('Retomado',tag,after.x,after.z,await p.innerText('#journey-hud'))
 assert.ok(Math.hypot(after.x-r.player.x,after.z-r.player.z)<.09)
 assert.equal(await p.getAttribute('#journey-hud','data-region'),state.region)
 if(stage==='exit')await waitHud('Vida '+life)
 await shot('retomada-'+tag)
 await p.focus('#lab-canvas')
}
async function play(doc){
 const c=doc.bridgeCourse
 await open(out+'/Margens.html')
 mark('Jogar sem rede')
 await click('#lab-session-action-play');await waitHud('Selva Escura');await p.focus('#lab-canvas')
 if(integrated){
   mark('A conversa e o duelo')
   await waitHud('1  Aceitar');await shot('03-conversa')
   action('key','1');await p.keyboard.press('1')
   await waitHud('90 PV')
   for(const [mana,life] of [[88,54],[76,18],[64,0]]){
     await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('recarga 0'))
     action('key','Q')
     await p.keyboard.down('q')
     try{await waitHud('Mana '+mana)}finally{await p.keyboard.up('q')}
     await waitHud(life+' PV')
     console.log(await p.innerText('#journey-hud'),await p.locator('#lab-performance').textContent())
     await shot('03-impacto-'+life)
     if(life===54){
       await continueGame('duelo',doc,'duel',mana)
       await waitHud('54 PV')
     }
   }
   await waitHud('Alcance a saída')
 }
 mark('Ida pela ponte')
 await walk('w',c.center-10,-1);await waitHud('Aqueronte');await shot('04-ida')
 if(integrated)await continueGame('margem',doc,'exit',64)
 mark('Retorno à Selva')
 await walk('s',c.center+9,1);await waitHud('retorno');await shot('05-volta')
 mark('De volta ao Aqueronte')
 await walk('w',c.center-10,-1);await shot('06-retorno')
 assert.equal(await p.locator('#journey-hud').getAttribute('data-region'),c.to)
 assert.equal((await p.innerText('#journey-hud')).match(/Ramo/g)?.length,1)
 const middle=trace.filter(t=>Math.abs(t.z-c.center)<1)
 assert.ok(middle.length>=3&&middle.every(t=>t.grounded&&t.water===0))
 for(const [i,r] of trace.entries())if(i){
   const prev=trace[i-1],dt=r.tick-prev.tick
   assert.ok(dt>=0&&Math.hypot(r.x-prev.x,r.z-prev.z)<=dt*8/60+.06,'salto de posição ou do relógio')
 }
 mark('Concluir o Aqueronte')
 await walk('w',c.center-19,-1)
 await waitHud('Campanha concluída');await waitHud('Óbolo')
 await shot('07-fim')
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 console.log('PASS · continuidade, apoio seco, retorno, progresso único')
}
try{await play(await project())}
catch(e){
 console.error(stage,await p.locator('#journey-hud,#lab-status,#story-bridge-error,#story-error,#lab-player-navigation,#lab-performance').allTextContents().catch(()=>[]))
 await shot('falha').catch(()=>{});throw e
}finally{
 await writeFile(out+'/events.json',JSON.stringify({events,stages,trace,errors,requests,frames},null,2))
 await browser.close()
}
