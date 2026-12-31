import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
// Production HTML. All edits use visible controls. Port queries only read
// edit readiness, picking and scene IDs. No injected worlds or mock gameplay.
import {chromium} from 'playwright-core'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const out=process.env.RIVER_DIR??'dist/river-story',record=!!process.env.RIVER_VIDEO
const phase=process.argv[2]??'author'
assert.ok(['canvas','legacy','author','debt','weave','editor','rehearse','package'].includes(phase))
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const viewport={width:1280,height:800},errors=[],audit=[],moves=[]
let p
const log=(what,details)=>{audit.push({at:Date.now(),what,details});console.log(what)}
async function open(file='dist/studio.html'){
 p=await browser.newPage({offline:true,viewport,deviceScaleFactor:Number(process.env.RIVER_RATIO??1),acceptDownloads:true,...record?{recordVideo:{dir:out,size:viewport}}:{}})
 p.setDefaultTimeout(80000)
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.on('console',m=>{if(/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 if(record)await p.addInitScript(()=>{
   addEventListener('DOMContentLoaded',()=>{
     const dot=document.createElement('i')
     dot.style.cssText='pointer-events:none;position:fixed;z-index:99999;left:-90px;width:14px;height:14px;transform:translate(-50%,-50%);border:2px solid white;border-radius:50%;background:#ffa74dad;box-shadow:0 2px 7px #000a'
     document.body.append(dot)
     for(const name of ['mousemove','mousedown','mouseup'])addEventListener(name,e=>{
       dot.style.left=e.clientX+'px';dot.style.top=e.clientY+'px'
       if(name==='mousedown')dot.animate([{scale:1.8},{scale:1}],300)
     },true)
   })
 })
 if(phase==='canvas')await p.addInitScript(()=>{
   window.operations=[]
   addEventListener('pointerdown',e=>window.operations.push({button:e.button,element:e.target.closest('button,input,select,canvas')?.id||e.target.closest('[data-action]')?.dataset.action||'',x:e.clientX,y:e.clientY}),true)
 })
 await p.goto(pathToFileURL(file).href)
}
const ready=()=>p.waitForFunction(()=>document.querySelector('#lab-panel')?.workspacePort?.snapshot().canEdit)
const shot=async name=>{log(name);await p.waitForTimeout(220);await p.screenshot({path:out+'/'+name+'.png',scale:'css'})}
const visible=s=>p.locator(s).first().isVisible()
const click=async s=>{log(s);await p.locator(s).first().click({timeout:45000})}
const set=async(s,v)=>{log(s,v);await p.fill(s,String(v));await p.press(s,'Tab')}
const select=async(s,v)=>{log(s,v);await p.selectOption(s,v)}
const action=k=>click('#ws-director [data-action='+k+']')
const option=k=>click('#ws-popup [data-action='+k+']')
const waitChapter=name=>p.waitForFunction(n=>document.querySelector('#story-chapter').value===n,name)
const state=()=>p.evaluate(()=>document.querySelector('#lab-panel').workspacePort.snapshot())
const check=async()=>{
 await ready()
 for(const s of ['#cast-error','#story-error','#story-bridge-error','#beat-error','#lab-status[data-error]']){
   const msg=await p.locator(s).allTextContents()
   if(msg.join('').trim())throw Error(s+' '+msg)
 }
}
async function download(button,file){
 const [d]=await Promise.all([p.waitForEvent('download'),click(button)])
 await d.saveAs(out+'/'+file)
}
const json=async name=>JSON.parse(await readFile(out+'/'+name+'.json','utf8'))
const save=async name=>{await ready();await download('#lab-save',name+'.json');return json(name)}
const load=async file=>{
 await click('#ws-file')
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#lab-open')])
 await chooser.setFiles(file)
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
 await check()
}
async function right(x,z){
 const point=await p.evaluate(([x,z])=>{
   const port=document.querySelector('#lab-panel').workspacePort
   const rect=document.querySelector('#lab-canvas').getBoundingClientRect()
   let best={distance:1e4}
   for(const step of [48,9,2]){
     const cx=best.x??rect.x+rect.width/2,cy=best.y??rect.y+rect.height/2
     for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
       const sx=cx+i*step,sy=cy+j*step
       if(document.elementFromPoint(sx,sy)?.id!=='lab-canvas')continue
       const h=port.command('hit',sx,sy)
       if(h?.id||!h?.at)continue
       const distance=Math.hypot(h.at.x-x,h.at.z-z)
       if(distance<best.distance)best={x:sx,y:sy,distance}
       if(!distance)return best
     }
   }
   return best
 },[x,z])
 assert.ok(point.distance<.55,JSON.stringify(point))
 log('ponto',point);await p.mouse.click(point.x,point.y,{button:'right'})
}
const hide=async()=>{if(await visible('#ws-hide-right'))await click('#ws-hide-right')}
const clear=async()=>{if(await visible('#ws-director [data-action=clear]'))await action('clear')}
const map=async()=>{if(!await visible('#map-back'))await click('#ws-graph')}
const part=k=>click('#map-sections [data-part='+k+']')
const go=async name=>{
 const id=await p.evaluate(n=>document.querySelector('#lab-panel').workspacePort.command('outline').find(c=>c.title===n)?.id,name)
 assert.ok(id,name)
 await click('[data-node=scene][data-scene="'+id+'"]');await waitChapter(name);await ready()
}
const actor=async(name,line,x,z,enemy=false,first=false)=>{
 if(first){await right(x,z);await option('actor')}
 else{await clear();await action('actor')}
 await click('[data-insert='+(enemy?'enemy':'guide')+']')
 await p.waitForSelector('[data-action=confirm]')
 if(first)await action('confirm')
 else{
   await p.mouse.click(530,470);await ready()
   await action('actions');await option('transform')
   await set('#lab-x',x);await set('#lab-z',z)
   await hide()
 }
 await ready();await action('actions');await option('talk')
 await set('#cast-name',name);await set('#cast-line',line)
 if(enemy){await set('#cast-life',60);await set('#cast-strike',3)}
 await click('#cast-actor');await check();await hide()
}
const beat=async(kind,title,line,on,photo)=>{
 if(kind!=='visit'){
   if(!await visible('#ws-director [data-action=actions]')){
     const target=(await state()).objects.find(o=>o.role===(kind==='fight'?'enemy':'guide'))
     await p.keyboard.press('Control+f');await click('[data-entity="'+target.id+'"]');await click('#ws-hide-left')
   }
   await action('actions')
 }
 await option(kind);await set('#beat-title',title)
 if(line)await set('#beat-line',line)
 if(on)await select('#beat-on',on)
 if(photo)await shot(photo)
 await click('#beat-save');await check();assert.equal(await visible('#beat-editor'),false)
}
const mission=async(title,reward,z)=>{
 await set('#story-quest',title);await set('#story-reward',reward)
 if(z!==undefined)await set('#story-z',z)
 await click('#story-save');await check()
}
const append=async(name,location)=>{
 await part('link');await set('#story-next',name);await select('#story-location',location)
 await click('#story-append');await check();await waitChapter(name);await part('mission')
}
async function author(){
 await open();await ready()
 const resume=Number(process.env.RIVER_RESUME??0)
 if(resume)await load(out+'/step-'+resume+'.json')
 if(resume<1){
   await shot('01-inicio')
   await click('#ws-context button:has-text("Clima")');await select('#lab-env-mode','outdoor')
   await ready();await hide()
   await right(0,-3);await option('arch');await ready()
   for(const x of [-5,5]){
     await clear();await right(x,0);await option('trees');await click('[data-insert=forest_oak_young]')
     await action('larger');await action('confirm');await ready()
   }
   await clear();await actor('Nara','O rio levou o nome do meu irmão. O cobrador exige uma moeda. A tecelã pede só que você escute.',1.75,5,false,true)
   await action('actions');await option('link')
   await set('#story-title','O nome do rio');await set('#story-chapter','A barca vazia')
   await click('#story-branch');await set('#story-first','Cobrar a dívida');await set('#story-second','Ouvir a tecelã')
   await set('#story-alternative','Fita azul')
   await mission('Escolha a quem pedir o nome','Moeda de cobre',-2)
   await click('#map-back');await hide()
   await beat('say','Ouça o aviso de Nara','Ele guarda o recibo atrás das colunas. A moeda não basta.','first','02-fala')
   await beat('say','Guarde a fita','Esta fita era do tear de minha mãe. Mostre o nó à tecelã.','second')
   await shot('03-mundo')
   await click('#lab-undo');assert.equal((await save('desfeito')).mission.beats.length,1)
   await click('#lab-redo');assert.equal((await save('step-1')).mission.beats.length,2)
 }
 if(resume<2){
   await map();await part('link')
   await set('#story-first-scene','O cobrador');await set('#story-second-scene','O tear')
   await select('#story-first-location','stone');await select('#story-second-location','court')
   await shot('04-bifurcacao')
   await click('#story-fork');await check();
   await p.waitForFunction(()=>document.querySelectorAll('[data-node=scene]').length===3)
   await go('O cobrador');await click('#map-back');await hide();await clear()
   await click('#ws-context button:has-text("Feitiço")');await click('#cast-apply');await check();await hide()
   await actor('Cobrador','Ninguém cruza sem pagar.',0,3,true)
   await map();await mission('Recupere o recibo do barqueiro','Recibo rasgado',-2)
   await click('#map-back');await hide()
   await beat('fight','Derrube o cobrador com Q',null,null,'05-confronto')
   await save('step-2')
 }
 if(resume<3){
   await map();await go('O tear');await click('#map-back');await hide()
   await actor('Iara','Reconheço o nó. Ele se chamava Bento. Leve esta linha à outra margem.',-1.75,5)
   await map();await select('#story-when','talk');await mission('Escute Iara entre as colunas','Linha do tear',-4)
   await click('#map-back');await hide()
   await right(0,1);await beat('visit','Passe pelo centro do pátio',null,null,'06-passagem')
   await save('step-3')
 }
 if(resume<4){
   await map();await append('O vau','river-valley')
   await mission('Atravesse a ponte e procure o barqueiro','Pedra do rio')
   await go('O cobrador');await part('link')
   const next=await p.locator('#story-connect-scene option').evaluateAll(os=>os.find(o=>o.textContent==='O vau').value)
   await select('#story-connect-scene',next);await click('#story-connect');await check()
   await go('O vau');await part('link')
   await select('#story-location','bridge');await shot('07-ponte')
   await set('#story-next','A margem dos nomes');await click('#story-append');await check();await waitChapter('A margem dos nomes')
   await save('step-4')
 }
 if(resume<5){
   const z=(await json('step-4')).playerSpawn.z
   if(await visible('#map-back'))await click('#map-back')
   await hide();await actor('Barqueiro','O fio azul ainda vibra. Bento, filho de Rosa. A barca pode voltar.',1.75,z-1)
   await map();await select('#story-when','talk');await select('#story-item','Recibo rasgado')
   await set('#story-echo','Meu livro ainda guarda metade do nome. Com o seu recibo, posso lê-lo inteiro. Bento, filho de Rosa.')
   await set('#story-ending','Ao amanhecer, Nara chama Bento pelo nome. Pela primeira vez em anos, um remo responde.')
   await mission('Devolva o nome ao barqueiro','Nome de Bento',z-6)
   await save('step-5')
 }
 if(resume>=2){
   const old=await json('step-'+resume)
   const site=old.campaign.collection.documents.find(c=>c.title==='O cobrador')
   if((site.world??old).mission?.z===-4){
     await map();await go('O cobrador');await part('mission')
     await set('#story-z',-2);await click('#story-save');await check()
     await go('A margem dos nomes')
   }
 }
 await map();await part('style')
 await select('#story-finish','local')
 if(!await p.locator('#story-light').isChecked())await click('#story-light')
 await click('#story-style');await check()
 await set('#story-subtitle','Uma dívida, um fio de memória e duas maneiras de devolver um nome.')
 await click('#story-menu');await check();await click('#story-check');await check()
 assert.match(await p.locator('#story-report').textContent(),/5 capítulos.*1 ponte.*4 corte/)
 await shot('08-condicao');await click('#map-overview');await shot('09-rotas');await click('#map-overview')
 await go('A barca vazia');await shot('10-arvore')
 const before=await save('projeto')
 assert.equal(before.campaign.collection.scenes.length,5)
 await click('#map-back');await load(out+'/projeto.json');assert.deepEqual(await save('reaberto'),before)
 await download('#lab-publish','jogo.html');await shot('11-publicado')
}
const hud=async text=>{
 log('aguardando '+text)
 await p.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),text,{timeout:165000})
}
const move=async text=>{
 await p.focus('#lab-canvas')
 await p.keyboard.down('w')
 try{await hud(text)}finally{await p.keyboard.up('w')}
}
const motion=()=>p.evaluate(()=>{
 const n=document.querySelector('#lab-player-motion').dataset,h=document.querySelector('#journey-hud')
 return {tick:+n.tick,x:+n.x,z:+n.z,grounded:n.grounded==='true',speed:+n.speed,region:h.dataset.region,chapter:h.dataset.chapter,objective:h.dataset.objective,hud:h.textContent}
})
const settle=()=>p.waitForFunction(()=>{
 const n=document.querySelector('#lab-player-motion').dataset
 return n.grounded==='true'&&+n.speed<.08
})
async function bridge(course){
 await settle()
 const first=await motion();assert.equal(first.chapter,course.from)
 await p.focus('#lab-canvas')
 await p.keyboard.down('w')
 try{
   const start=Date.now()
   while(Date.now()-start<220000){
     const frame=await motion()
     if(frame.tick!==moves.at(-1)?.tick){
       if(frame.region!==moves.at(-1)?.region)console.log(frame.chapter,frame.region,frame.z)
       moves.push(frame)
     }
     if(frame.chapter===course.to)break
     await p.waitForTimeout(80)
   }
 }finally{await p.keyboard.up('w')}
 const deck=moves.find(m=>m.grounded&&Math.abs(m.z-course.center)<1.5&&Math.abs(m.x)<1.5)
 assert.ok(deck&&moves.at(-1).chapter===course.to,'travessia interrompida')
 assert.ok(deck.tick>first.tick&&moves.at(-1).tick>deck.tick)
 assert.ok(moves.every((m,i)=>!i||m.tick>moves[i-1].tick))
 assert.ok(moves.at(-1).grounded&&(moves.at(-1).z-course.center)*course.sign>=8)
 await settle()
 log('ponte física', {first,deck,arrival:await motion()})
}
async function play(){
 if(phase==='legacy'){
   const file=process.env.LEGACY_JSON,old=JSON.parse(await readFile(file))
   await open();await ready();await load(file)
   assert.deepEqual(await save('legacy-return'),old)
   await map();await shot('anterior');await click('#map-play');await hud('Guardar a folha')
   await p.keyboard.press('2');await move('Folha de ouro');await hud('A folha escolheu')
   await p.keyboard.press('Escape');await ready();assert.deepEqual(await save('legacy-play'),old)
   return
 }
 const doc=await json('projeto'),docs=doc.campaign.collection.documents
 const course=docs.find(d=>d.world?.bridgeCourse)?.world.bridgeCourse
 const first=phase==='debt',editor=phase==='editor'
 if(phase==='package'){
   await open(process.env.RIVER_STUDIO)
   await waitChapter('A barca vazia');await ready()
   assert.deepEqual(await save('preset'),doc)
   await map();await click('[data-node=beat]')
   await p.waitForSelector('#beat-editor')
   await shot('editar-fala');await click('#beat-locate');await ready()
   assert.ok((await state()).selected)
   await shot('localizar')
   assert.deepEqual(await save('localizado'),doc)
   await download('#lab-publish','jogo.html')
   return
 }
 if(phase==='rehearse'){
   await open();await ready();await load(out+'/projeto.json')
   await map();await go('A margem dos nomes')
   const before=await save('ultimo'),stamp=(await state()).revision
   for(let i=0;i<2;i++){
     await map();await click('#map-overview')
     assert.equal(await p.locator('#map-route option').count(),2)
     await select('#map-route',{index:i})
     await shot('ensaio-'+i)
     await click('#map-rehearse')
     await hud(i?'O fio azul':'Meu livro')
     await shot('previa-'+i)
     await p.keyboard.press('Escape');await ready()
     assert.equal((await state()).revision,stamp)
     assert.deepEqual(await save('retorno-ensaio-'+i),before)
   }
   await map();await click('#map-start-play');await hud('Ouvir a tecelã')
   await p.keyboard.press('Escape');await ready()
   assert.deepEqual(await save('retorno-inicio'),before)
   return
 }
 if(editor){await open();await ready();await load(out+'/projeto.json');await map();await click('#map-play')}
 else{
   await open(out+'/jogo.html')
   await publishedSnapshot(p,doc)
   await shot(phase+'-menu')
   await click('#lab-session-action-play')
 }
 await hud('Ouvir a tecelã');await p.focus('#lab-canvas');await shot(phase+'-escolha')
 await p.keyboard.press(first?'1':'2')
 await hud(first?'Ele guarda o recibo':'Esta fita era')
 await shot(phase+'-fala')
 if(phase==='weave'){
   await settle();await click('#journey-save');await hud('Partida salva')
   await p.reload();await click('#lab-session-action-play');await hud('Esta fita era')
   await hud('Partida retomada');await p.focus('#lab-canvas');await shot('retomada-fala')
 }
 await p.keyboard.press('1');await hud('Alcance a saída')
 await move(first?'Moeda de cobre':'Fita azul')
 await settle()
 if(first){
   await hud('Derrube o cobrador')
   await shot('duelo')
   for(let i=0;i<4;i++){
     const at=(await motion()).tick
     await p.keyboard.down('q')
     try{
       await p.waitForFunction(t=>+document.querySelector('#lab-player-motion').dataset.tick>=t+54||
         document.querySelector('#journey-hud').dataset.objective==='exit',at)
     }finally{await p.keyboard.up('q')}
     const row=await motion();log('lançamento',row);console.log(row.hud)
     if(row.objective==='exit')break
   }
   assert.equal((await motion()).objective,'exit')
   await hud('Alcance a saída')
   await shot('vitoria')
 }else{
   await hud('Reconheço o nó')
   await shot(phase+'-tear')
   await p.keyboard.press('1');await hud('Passe pelo centro')
   await move('Alcance a saída')
 }
 await move('Atravesse a ponte');await settle();await shot(phase+'-rio')
 await bridge(course)
 await hud(first?'Meu livro ainda':'O fio azul')
 await shot(phase+'-barqueiro')
 if(editor){
   await p.keyboard.press('Escape');await ready()
   assert.deepEqual(await save('retorno-play'),doc)
   await shot('retorno')
   return
 }
 if(first){
   await click('#journey-save');await hud('Partida salva')
   const before=await motion()
   await p.reload();await click('#lab-session-action-play');await hud('Meu livro ainda')
   const after=await motion()
   assert.equal(before.chapter,after.chapter)
   assert.ok(Math.hypot(before.x-after.x,before.z-after.z)<.15)
   log('retomada após ponte',{before,after})
 }
 await p.focus('#lab-canvas');await p.keyboard.press('1')
 await hud('Alcance a saída');await move('Campanha concluída');await hud('um remo responde')
 const row=await motion()
 assert.ok(row.hud.includes(first?'Moeda de cobre · Recibo rasgado · Pedra do rio · Nome de Bento':'Fita azul · Linha do tear · Pedra do rio · Nome de Bento'))
 assert.equal(await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('campaign-')).length),0)
 log('fim',row);await shot(phase+'-final')
 await publishedSnapshot(p,doc)
}
try{
 if(phase==='canvas'){
   const prior=process.env.STUDIO_BEFORE
   await open(prior||'dist/studio.html');await ready()
   await shot('01-mundo')
   if(prior){await click('#ws-panels');await click('#ws-ecology')}
   else{await right(0,-3);await option('biome')}
   await click('#eco-meadow')
   const rect=await p.locator('#eco-map').boundingBox()
   await p.mouse.move(rect.x+.35*rect.width,rect.y+.29*rect.height)
   await p.mouse.down();await p.mouse.move(rect.x+.66*rect.width,rect.y+.34*rect.height,{steps:9});await p.mouse.up()
   await ready();await shot('02-pintura');await click('#eco-close');await hide()
   await right(1.75,5);await option('actor');await click('[data-insert=guide]')
   await action('confirm');await ready();await shot('03-elenco')
   if(prior){await action('actions');await option('talk')}
   else await action('talk')
   await set('#cast-name','Nara');await set('#cast-line','O rio levou o nome do meu irmão.')
   await click('#cast-actor');await ready();await shot('04-fala')
   assert.equal((await state()).objects.find(o=>o.role==='guide').line,'O rio levou o nome do meu irmão.')
   if(!prior)await click('#ws-character header button')
   await hide()
   if(prior)await action('actions')
   if(prior)await option('link')
   else {await action('talk');await click('#cast-person [data-action=connect]')}
   await set('#story-title','Duas vozes');await set('#story-chapter','O nome do rio')
   await click('#story-branch');await set('#story-first','Cobrar a dívida');await set('#story-second','Ouvir a tecelã')
   await set('#story-alternative','Fita azul')
   await mission('Escolha a quem pedir o nome','Moeda de cobre',-2)
   await click('#map-back');await hide()
   await beat('say','Guarde o recibo','Ele escondeu o recibo junto à pedra.','first','05-acontecimento')
   await beat('say','Guarde a fita','A fita é da tecelã. Mostre o nó a ela.','second')
   await map();await shot('06-escolha')
   await click('#map-play');await hud('Ouvir a tecelã');await shot('07-play')
   await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');await ready()
   await map();await part('mission');await set('#story-alternative','Fita de Nara')
   await click('#story-save');await check();await shot('08-volta');await click('#map-back')
   const final=await save('vozes')
   assert.equal(final.mission.beats.length,2)
   assert.ok(JSON.stringify(final.mission).includes('Fita de Nara'))
   await download('#lab-publish','vozes.html')
   log('cliques',await p.evaluate(()=>operations));await shot('09-publicado')
   await p.close()
 }else if(phase==='author')await author()
 else await play()
 assert.deepEqual(errors,[])
 console.log('PASS',phase)
}catch(err){
 console.log('FAIL',phase,err.message)
 if(p&&!p.isClosed()){
  console.log(await p.locator('#lab-status,#cast-error,#story-error,#story-bridge-error,#beat-error,#journey-hud').allTextContents().catch(()=>[]))
  await p.screenshot({path:out+'/error-'+phase+'.png',timeout:15000}).catch(()=>{})
 }
 throw err
}finally{
 await writeFile(out+'/'+phase+'.json',JSON.stringify({errors,audit,moves},null,2))
 await browser.close()
}
