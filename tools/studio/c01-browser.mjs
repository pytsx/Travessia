// Use real controls only. All snapshots and waits read the rendered page.
// No game state write or test publication. In the separate candidate QA only,
// HEADLESS_REVIEW uses the same native audio sink and mouse fallback as
// tools/motor/studio-r4-integrated.mjs, without changing the game or policy.
import {installNativeSilentSink} from '../native-browser-audio.mjs'
import {chromium} from 'playwright-core'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
const mode=process.argv[2]||'editor',folder=process.argv[3]||'dist/c01'
fs.mkdirSync(folder,{recursive:true})
const file=name=>folder+'/'+name,video=process.env.FILM!=='0'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
let page,trainer,url=pathToFileURL(process.env.HTML??'dist/studio.html').href,id,place,t0=performance.now(),actions=[],pages=0
const errors=[]
const clock=()=>+(performance.now()/1000-t0/1000).toFixed(3)
const task=(code,where)=>{id=code;place=where}
const save=()=>fs.writeFileSync(file(mode+'.json'),JSON.stringify({actions,errors},null,2))
function log(type,target,result,to=place,count=1){
 const a={id,from:place,type,target,to,result,seconds:clock(),count}
 actions.push(a);save();console.log(id,a.seconds,target,String(result).slice(0,85))
 place=to
}
const el=s=>page.locator(s),visible=s=>el(s).isVisible(),text=s=>el(s).innerText(),value=s=>el(s).inputValue()
const wait=t=>page.waitForTimeout(t)
const click=async(s,target,to=place,effect='Acionado')=>{await el(s).click();log('Clique',target,effect,to)}
const key=async(k,what=k,to=place)=>{await page.keyboard.press(k);log('Tecla',k,what,to)}
const fill=async(s,v,name,to=place)=>{await el(s).fill(String(v));log('Preenchimento',name,String(v),to)}
const choose=async(s,v,name,to=place)=>{await el(s).selectOption(v);log('Seleção',name,(await text(s+' option:checked')).slice(0,128),to)}
const drag=async(x,y,a,b,name)=>{
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(a,b,{steps:10});await page.mouse.up()
 log('Arraste',name,[x,y,a,b].map(v=>v.toFixed(1)).join(' → '))
}
const right=async(x,y)=>{await page.mouse.click(x,y,{button:'right'});await el('#ws-popup').waitFor();log('Clique direito','Terreno '+x+', '+y,await text('#ws-popup strong'),'Menu no mundo')}
const match=async(s,re,timeout=95000)=>{
 const until=performance.now()+timeout
 do{if(await visible(s)&&re.test(await text(s)))return await text(s);await wait(210)}while(performance.now()<until)
 throw Error(s+' sem '+re+' · '+await text(s))
}
const snap=async name=>{await wait(360);await page.screenshot({path:file(name+'.jpg'),quality:89})}
const done=async reason=>{await snap(id);log('Evidência',id+'.jpg',reason,place,0)}
async function end(){
 if(!page)return
 const path=video?await page.video().path():null
 await page.context().close()
 if(video)fs.renameSync(path,file(mode+'-'+pages+'.webm'))
 page=null
}
async function boot(address=url){
 await end();pages++
 const review=mode==='candidate'&&!!process.env.HEADLESS_REVIEW
 const size={width:1440,height:940}
 page=await browser.newPage({viewport:size,deviceScaleFactor:review? .5 :mode==='previous'||mode==='contact'? .4 : .65,offline:address.startsWith('file:'),...(video?{recordVideo:{dir:folder,size:{width:1080,height:706}}}:{})})
 if(review){
   await installNativeSilentSink(page)
   await page.addInitScript(()=>Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true}))
 }
 page.setDefaultTimeout(115000)
 page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE',e.message.slice(0,180))})
 page.on('dialog',async d=>{log('Confirmação',d.message(),'Aceitar');await d.accept()})
 page.on('request',q=>{if(address.startsWith('file:')&&/^https?:/.test(q.url()))errors.push(q.url().slice(0,100))})
 await page.goto(address,{timeout:100000})
 if(address===url)await el('#ws-director').waitFor({timeout:90000})
 await wait(450)
}
async function download(s,name){
 const [d]=await Promise.all([page.waitForEvent('download',{timeout:125000}),click(s,'Baixar '+name,place,'Arquivo recebido')])
 await d.saveAs(file(name));assert.ok(fs.statSync(file(name)).size>100)
}
async function pick(s,path,next){
 const [dialog]=await Promise.all([page.waitForEvent('filechooser'),click(s,'Abrir arquivo','Seletor de arquivos')])
 await dialog.setFiles(path);log('Seleção de arquivo',path.split('/').at(-1),'Documento escolhido',next)
}
const data=name=>JSON.parse(fs.readFileSync(file(name),'utf8'))
const project=()=>click('#ws-file','Projeto','Projeto')
const empty=()=>click('#ws-new','Novo mundo','Canvas')
const start=async(name,first)=>{
 await click('[data-action=begin]','Iniciar campanha','Direção no canvas')
 await fill('#ws-film',name,'Título');await fill('#ws-first',first,'Cena inicial')
 await click('#ws-next [data-action=start]','Iniciar campanha','Canvas')
 await el('#ws-objective').waitFor()
}
const region=async(title,which)=>{
 await fill('#ws-successor',title,'Próxima cena','Direção no canvas')
 const button='[data-location="'+which+'"]'
 await click(button,'Criar e ligar · '+await text(button),'Canvas')
 await el('#ws-sequence [aria-pressed=true]').filter({hasText:title}).waitFor({timeout:75000})
}
const objective=async(title,z,when='')=>{
 await fill('#ws-objective',title,'Objetivo','Direção no canvas')
 if(when)await choose('#ws-condition',when,'Liberar a passagem')
 await fill('#ws-depth',z,'Saída Z')
}
const submit=async()=>{
 await click('#ws-next [data-action=mission]','Salvar objetivo','Canvas')
 await el('#ws-next').waitFor({state:'hidden'})
}
const scale=async n=>{
 await fill('#ws-measure-scale',n,'Escala')
 await key('Tab','Aplicar e sair do campo')
 assert.equal(+await value('#ws-measure-scale'),n)
}
async function neural(){
 trainer=spawn('python3',['-u','-B','tools/motor/trainer.py','--studio','dist/studio.html','--store',file('trainer'),'--no-browser'])
 url=await new Promise(r=>trainer.stdout.once('data',d=>r(String(d).trim())))
 await boot()
 const ui=k=>'[data-m="'+k+'"]',bar=k=>click(ui(k),k)
 task('N01','Canvas')
 await project();await click('#ws-projects [data-action=review]','Avaliar movimentos · A/B','Tomadas')
 await match(ui('range'),/899/)
 await done('Tomada física de 900 quadros e treinador conectado')
 task('N02','Tomadas');await bar('restart');await wait(1700);await done(await text(ui('time')))
 task('N03','Tomadas')
 const box=await el(ui('span')).boundingBox()
 await drag(box.x+box.width*438/899,box.y+12,box.x+box.width*850/899,box.y+12,'Marcar intervalo 438–850')
 await click('[data-vote=A]','Prefiro A');await choose(ui('reason'),{label:'Retomada pouco natural'},'Motivo')
 assert.equal(await el(ui('consent')).isChecked(),false)
 await snap('trecho');await click(ui('teach'),'Registrar e autorizar treino')
 const receipt=await match(ui('receipt'),/armazenada/);assert.match(receipt,/438–850/);await done(receipt)
 task('N08','Tomadas');await bar('suggest');await el(ui('suggest')+':enabled').waitFor()
 await done(await text(ui('info')))
 task('N04','Tomadas');await click(ui('focus'),'Acompanhar treino','Treino')
 await match(ui('connection'),/conectado/)
 await choose(ui('curriculum'),'feedback','Currículo')
 if(await value(ui('objective'))!=='control')await choose(ui('objective'),'control','Objetivo')
 await click(ui('train'),'Treinar rodada · Controle')
 await match(ui('status'),/Novo checkpoint|Mantida a versão/,180000);await done(await text(ui('used')))
 task('N05','Treino');await bar('validate');await match(ui('status'),/Validação concluída/,180000)
 await done(await text(ui('validation')))
 task('N06','Treino');await download(ui('export'),'Politica.json');await done('Política JS · v'+data('Politica.json').generation)
 task('N07','Treino');await download(ui('save'),'Estudo.json')
 const study=data('Estudo.json')
 assert(study.rounds[0].receipt.result.run&&study.reviews[0].authorized)
 await done(study.rounds[0].receipt.result.run)
 task('N12','Treino');await bar('revert');await match(ui('status'),/revertida/);await done(await text(ui('status')))
 task('N10','Treino');await pick(ui('load'),file('Estudo.json'),'Treino');await match(ui('status'),/Estudo reaberto/);await el(ui('train')+':enabled').waitFor()
 await done(await text(ui('status')))
}
async function editor(){
 await boot();await snap('inicio')
 task('P01','Canvas');await project();await empty();await done('Mundo vazio · 64 m')
 task('F00','Canvas');await start('Divina Comédia — estudo autoral','Selva Escura');await done(await text('#ws-sequence nav'))
 task('C05','Canvas');await right(636,535);await click('.ws-quick [data-action=target]','Alvo','Canvas')
 await el('#ws-measure-scale').waitFor()
 const coords=async()=>[await value('#lab-x'),await value('#lab-z')].join(', ')
 const pos=await coords();await done('Alvo em '+pos)
 task('C06','Canvas');await drag(639,546,542,604,'Mover pelo manipulador no chão');await wait(380)
 assert.notEqual(await coords(),pos);await done(pos+' → '+await coords())
 task('C07','Canvas');await fill('#ws-measure-yaw',35,'Giro');await key('Tab','Confirmar giro');assert.equal(await value('#ws-measure-yaw'),'35');await done('35°')
 task('C08','Canvas');await scale(1.5);await done('Escala 1,5')
 task('P05','Canvas');await click('#lab-undo','Desfazer');assert.equal(await value('#ws-measure-scale'),'1');await done('Escala 1')
 task('P06','Canvas');await click('#lab-redo','Refazer');assert.equal(await value('#ws-measure-scale'),'1.5');await done('Escala 1,5')
 task('M01','Canvas');await click('#ws-director [data-action=materials]','Material','Amostras')
 await click('#ws-next button:has-text("Rocha esverdeada")','Rocha esverdeada','Canvas')
 await done('Material do alvo · conferir arquivo')
 const step=async label=>{
   await click('#ws-director [data-action=interaction]','Interação','Etapa no canvas')
   await fill('#ws-operation',label,'Nome da etapa')
   await click('#ws-next [data-action=step]','Adicionar etapa','Canvas')
   await el('#ws-next').waitFor({state:'hidden'})
 }
 task('F01A','Canvas');await step('Acender farol 1');await done('Alvo #1, primeira etapa')
 for(const [k,x,y] of [[2,837,501],[3,715,383]]){
   task('Jornada','Canvas');await right(x,y);await click('.ws-quick [data-action=target]','Alvo '+k,'Canvas')
   await step('Acender farol '+k)
 }
 task('F04','Canvas');await objective('Acenda os três faróis',-16,'operation')
 await snap('condicao');await submit();await done('Saída após as três ativações')
 task('C01','Canvas');await region('Aqueronte','shore');await done('Aqueronte · Margem com neblina')
 const chain=[
   ['Resgate as três almas','O vendaval','storm'],['Reúna as páginas no vento','Cócito','stone'],
   ['Quebre as três correntes','As sete marcas','court'],['Apague as sete marcas','Jardim do Éden','garden'],
   ['Beba do Lete e do Eunoé','As esferas','dusk'],['Restaure as quatro vozes','Empíreo','dawn']
 ]
 for(const [i,[goal,next,key]] of chain.entries()){
   task('D0'+(i+2),'Canvas');await objective(goal+' — protótipo de passagem',-12)
   await region(next,key);await done('Ligação discreta para '+next)
 }
 task('D08','Canvas');await objective('Contemple os três círculos — protótipo de passagem',-12)
 await fill('#ws-ending','O rosto enfim responde pelo seu nome.','Epílogo');await submit();await done('Última missão com encerramento')
 task('C02','Canvas');await click('#ws-sequence [data-scene]:has-text("Selva Escura")','Selva Escura')
 await match('#ws-sequence [aria-pressed=true]',/Selva/);await done(await value('#ws-objective'))
 task('P03','Canvas');await download('#lab-save','Exploratoria.json')
 const doc=data('Exploratoria.json')
 assert.equal(doc.campaign.collection.transitions.length,7);assert.equal(doc.operations.targets.length,3)
 assert.equal(doc.entities[0].scale,1.5);assert.ok(doc.studioRecipes.links.length)
 await done('JSON · oito cenas, sete ligações, três alvos')
 task('T01','Canvas');await click('#lab-play','Jogar','Play');await match('#journey-hud',/Acenda/);await snap('ensaio')
 await key('Escape','Voltar à cena','Canvas');await el('#ws-objective').waitFor()
 assert.equal(await value('#ws-objective'),doc.mission.title);await done('Objetivo e cena preservados')
 task('P07','Canvas');await download('#lab-publish','Exploratoria.html');await done('HTML gerado')
 await boot()
 task('P08','Canvas');await project();await pick('#lab-open',file('Exploratoria.json'),'Canvas')
 await el('#ws-objective').waitFor();await done(await value('#ws-objective'))
 task('Jornada','Canvas');await download('#lab-save','Reaberta.json')
 assert.deepEqual(data('Reaberta.json'),doc)
}
async function environment(){
 await boot()
 task('E01','Canvas');await click('#ws-ecology','Ambiente · Floresta ativa','Mapa de ambiente')
 await drag(315,260,352,584,'Faixa de floresta');await match('#eco-message',/atualizado/)
 await snap('mapa');await click('#eco-view','Paisagem 3D','Ambiente 3D');await done(await text('#eco-summary'))
 task('E02','Ambiente 3D');await click('#eco-river','Rio','Mapa de ambiente')
 await drag(790,360,805,792,'Pintar curso do rio');await match('#eco-message',/Leito conectado/)
 await click('#eco-view','Paisagem 3D','Ambiente 3D');await done(await text('#eco-summary'))
 task('E04A','Ambiente 3D');await click('#eco-plan','Mapa','Mapa de ambiente')
 await click('#eco-mark','Árvore narrativa');await page.mouse.click(429,463);log('Clique','Posicionar árvore','429, 463')
 await wait(750);await done(await text('#eco-message'))
 task('E03','Mapa de ambiente');await click('#eco-forest','Floresta')
 await drag(389,307,406,546,'Expandir floresta');await match('#eco-message',/atualizado/)
 await done(await text('#eco-summary'))
 task('E04','Mapa de ambiente');await click('#eco-protect','Proteger árvore existente')
 await page.mouse.click(338,547);log('Clique','Árvore verde no mapa','338, 547');await match('#eco-message',/no lugar/);await done(await text('#eco-message'))
 task('E06','Mapa de ambiente');await click('#eco-advance','Avançar 15 dias')
 await match('#eco-summary',/Dia 15/);await done((await text('#eco-summary'))+' · '+await text('#eco-balance'))
 task('E05','Mapa de ambiente');await choose('#eco-weather-now','rain','Clima');await wait(640)
 await choose('#eco-wind','90','Vento para');await match('#eco-message',/Corrente/);await done(await text('#eco-message'))
 task('Jornada','Mapa de ambiente');await click('#eco-close','Fechar ambiente','Canvas');await download('#lab-save','Territorio.json')
 const d=data('Territorio.json');assert.equal(d.environment.windBearing,90);assert.equal(d.environment.weather,'rain');assert.equal(d.entities.filter(e=>e.kind==='vegetation').length,2)
 await project();await pick('#lab-open',file('Territorio.json'),'Canvas')
 await wait(1500);await download('#lab-save','Territorio-2.json');assert.deepEqual(data('Territorio-2.json'),d)
}
async function cast(){
 await boot()
 task('J01','Canvas');await right(658,585);await click('.ws-quick [data-action=guide]','Guia','Canvas');await el('#ws-outfit').waitFor();await done('Guia articulado na cena')
 task('J02','Canvas');await choose('#ws-outfit','utility','Vestimenta');await done('Colete utilitário')
 task('J04','Canvas');await click('#ws-director [data-action=talk]','Personagem','Personagem')
 await fill('#cast-name','Virgílio','Nome');await fill('#cast-line','Uma loba, um leão e uma onça fecham a subida. Há outra via. Acenda os três faróis.','Fala')
 await snap('fala');await click('#ws-character [data-action=choice]','Iniciar campanha com escolha','Canvas');await el('#ws-objective').waitFor()
 await done((await value('#ws-objective'))+' · 2 respostas')
 task('F01','Canvas');await right(801,405);await click('#ws-popup [data-action=event]','Criar acontecimento aqui','Etapa no canvas')
 await fill('#ws-operation','Encontrar a clareira','Nome da etapa')
 await click('#ws-next [data-action=step]','Adicionar etapa','Canvas');await done('Marcador de chegada ligado ao ponto')
 task('Jornada','Canvas');await download('#lab-save','Conversa.json')
 const d=data('Conversa.json');assert.equal(d.entities[0].outfit,'utility');assert.equal(d.operations.markers.length,1);assert.equal(d.mission.reply.reward,'Coragem')
 await download('#lab-publish','Conversa.html');await boot(pathToFileURL(file('Conversa.html')).href)
 task('Jornada','Jogo offline')
 if(await visible('#lab-session-action-play'))await click('#lab-session-action-play','Jogar')
 await match('#journey-hud',/Aceitar ajuda/);await snap('encontro')
 task('T02','Jogo offline');await key('1','Aceitar ajuda');await match('#journey-hud',/Alcance a saída/);await done(await text('#journey-hud'))
 task('T04','Jogo offline');await click('#journey-save','Salvar partida')
 await match('#journey-hud',/Partida salva/);await snap('partida')
 await page.reload({timeout:75000});log('Tecla','Recarregar HTML','Reabertura offline')
 await wait(1200)
 if(await visible('#lab-session-action-play'))await click('#lab-session-action-play','Retomar')
 await match('#journey-hud',/Alcance a saída/);await done(await text('#journey-hud'))
}

// Lines of the screenplay, typed as ordinary text. No example, project
// payload, internal command or direct DOM state modification is used.
const scenes=[
 ['Selva Escura','Acenda os três faróis','Acender o farol','Descer ao Aqueronte'],
 ['Aqueronte','Resgate as três almas','Romper o lacre','Embarcar com Caronte'],
 ['O vendaval','Reúna as páginas no vento','Recolher a página','Descer ao lago gelado'],
 ['Cócito','Quebre as três correntes','Quebrar a corrente','Atravessar o centro da Terra'],
 ['As sete marcas','Apague as sete marcas','Apagar a marca','Despedir-se de Virgílio'],
 ['Jardim do Éden','Beba do Lete','Beber da fonte','Subir com Beatriz'],
 ['As esferas','Restaure as quatro vozes','Sintonizar a esfera','Entrar na rosa'],
 ['Empíreo','Contemple os três círculos','Contemplar a luz','Voltar às estrelas']
]
async function author(){
 await boot()
 task('T05','Canvas vazio');await project();await empty();await start('Divina Comédia','Selva Escura')
 for(const [i,[name,title]] of scenes.entries()){
   await objective(title,-12)
   if(i<7)await region(scenes[i+1][0],'')
   else{await fill('#ws-ending','seu nome voltou inteiro.','Epílogo');await submit()}
 }
 await snap('roteiro')
 await download('#lab-save','Cenas.json')
 await project();await click('#adv-create','Criar aventura a partir das cenas','Composição')
 await fill('#adv-compose input[name=subtitle]','O nome que voltou','Subtítulo')
 for(const [i,[name,,action,exit]] of scenes.entries()){
   if(i){
     await page.mouse.move(740,522);await page.mouse.wheel(0,370)
     log('Rolagem',name,'Próxima cena');await wait(250)
   }
   const prefix='#adv-compose article:nth-of-type('+(i+1)+') '
   await fill(prefix+'[name=action]',action,'Interação')
   await fill(prefix+'[name=exit]',exit,'Saída')
   for(const [key,index] of Object.entries({pattern:i,...(i===4||i===5?{ordered:1}:{}),guide:[0,0,0,0,0,1,1,4][i],
     encounter:i,wave:i,voices:i,sky:i,...(i>=4?{music:2}:{}),star:i,...([1,2,5,7].includes(i)?{choice:i}:{}),...(i?{bridge:i-1}:{})}))
     await choose(prefix+'[name='+key+']',String(index),name+' · '+key)
   await snap('compor-'+i)
 }
 await click('#adv-build','Criar e dirigir no mundo','Cena 3D')
 await match('#adv-note',/ver ao redor/,150000)
 await snap('autorada')
 await click('#adv [data-act=graph]','Campanha','Grafo')
 await snap('grafo')
 await click('#adv-tree [data-act=done]','Voltar à cena','Cena 3D')
 await download('#lab-save','Divina-C01.json')
 await boot()
 task('P02','Canvas')
 await project();await pick('#lab-open',file('Divina-C01.json'),'Cena 3D')
 await match('#adv-note',/ver ao redor/,150000);await done('Projeto autorado reaberto no Studio')
 task('T05','Cena 3D')
 await download('#lab-save','Divina-Reaberta.json')
 assert.deepEqual(data('Divina-Reaberta.json'),data('Divina-C01.json'))
 await download('#lab-publish','Divina-C01.html')
 await click('#adv [data-act=list]','Na cena','Seleção')
 await click('#adv-pop [data-act="find:item:0"]','Primeiro farol','Cena 3D')
 await snap('ritual')
 const condition='[data-field="regions/0/requirements/0/kind"]'
 await choose(condition,'mana','Condição do primeiro farol')
 await fill('[data-field="regions/0/requirements/0/cost"]',25,'Custo')
 await key('Tab','Confirmar');await click('#lab-undo','Desfazer custo');await click('#lab-redo','Refazer custo')
 await download('#lab-publish','Oferta.html')
 await choose('#adv-chapter','1','Aqueronte');await match('#adv-note',/ver ao redor/,130000)
 await snap('aqueronte')
 await click('#lab-play','Jogar','Play')
 await page.frameLocator('#adv-player').locator('#menu button').first().waitFor({timeout:120000})
 await snap('menu')
 await click('#ws-stop','Voltar ao editor','Cena 3D')
 await download('#lab-save','Oferta.json')
 assert.equal(data('Oferta.json').regions[0].requirements[0].cost,25)
 assert.equal(await value('#adv-chapter'),'1')
 await done('Documento autorado e seu derivado exportados. Verificar fidelidade fora da jornada.')
}

async function previous(){
 await boot()
 task('EXP-L08','Canvas')
 const source=process.env.C00
 assert.ok(source,'Aponte C00 para o projeto exploratório original em escala 1.')
 await project();await pick('#lab-open',source,'Canvas')
 await el('#ws-objective').waitFor()
 await click('#ws-show-left','Hierarquia','Cena')
 await click('#ws-list [data-entity="1"]','Alvo #1','Canvas')
 await scale(1.5)
 await click('#lab-undo','Desfazer');await click('#lab-redo','Refazer')
 await snap('solido');await download('#lab-save','Escala.json')
 const original=JSON.parse(fs.readFileSync(source,'utf8')),result=data('Escala.json')
 assert.equal(original.entities[0].scale,1)
 assert.equal(result.entities[0].scale,1.5)
 const diff=(a,b,p='')=>a===b?[]:a&&b&&typeof a==='object'&&typeof b==='object'?
   [...new Set([...Object.keys(a),...Object.keys(b)])].flatMap(k=>diff(a[k],b[k],p+'/'+k)):[p]
 assert.deepEqual(diff(original,result),['/entities/0/scale'])
 await click('#lab-play','Jogar','Play')
 await match('#journey-hud',/faróis/);await snap('play-anterior')
 await key('Escape','Sair do Play','Canvas')
 await click('#ws-sequence [data-scene]:has-text("Aqueronte")','Aqueronte')
 await match('#ws-sequence [aria-pressed=true]',/Aqueronte/)
 await click('#ws-sequence [data-scene]:has-text("Selva")','Selva')
 await match('#ws-sequence [aria-pressed=true]',/Selva/)
 await download('#lab-save','Escala-2.json')
 assert.deepEqual(data('Escala-2.json'),result)
 await boot();await project();await pick('#lab-open',file('Escala.json'),'Canvas')
 await el('#ws-objective').waitFor();await download('#lab-publish','Escala.html')
 await contact()
}
async function contact(){
 task('EXP-L10','HTML offline')
 const xy=async()=>{const s=await text('#lab-player-position');return [Number(/X ([-.\d]+)/.exec(s)?.[1]),Number(/Z ([-.\d]+)/.exec(s)?.[1])]}
 const walk=async(k,until,seconds=150)=>{
   await page.keyboard.down(k)
   const end=clock()+seconds
   try{
    while(clock()<end){
     await wait(95)
     if((await text('#lab-player-interaction')).includes('Virar')||until(...await xy()))break
    }
   }finally{await page.keyboard.up(k)}
   await wait(580)
   log('Teclado',k.toUpperCase(),await text('#lab-player-position')+' · '+await text('#lab-player-interaction'))
 }
 for(const side of process.env.SIDE?[process.env.SIDE]:['south','east']){
   await boot(pathToFileURL(file('Escala.html')).href)
   if(await visible('#lab-session-action-play'))await click('#lab-session-action-play','Jogar')
   await match('#journey-hud',/faróis/)
   await wait(950)
   if(side==='south'){
     await walk('a',x=>x< -2.7)
     await walk('s',(x,z)=>z>=11.46,150)
   }else{
     await walk('s',(x,z)=>z>11.45)
     await walk('a',x=>x<=-2.2,150)
   }
   await snap(side+'-antes')
   await match('#lab-player-interaction',/Virar/,5000)
   await key('e','Virar e interagir com o mesmo alvo')
   await match('#ops-runtime',/1\s*\/\s*3|farol 2/i,10000)
   await snap(side+'-aceso')
   await click('#journey-save','Salvar partida')
   await match('#journey-hud',/Partida salva/)
   await page.reload({timeout:85000});log('Tecla','Recarregar HTML','Retomar')
   await wait(1200)
   if(await visible('#lab-session-action-play'))await click('#lab-session-action-play','Retomar')
   await match('#journey-hud',/retomada/)
   const current=await match('#ops-runtime',/1\s*\/\s*3|farol 2/i,10000)
   await snap(side+'-retomada')
   log('Evidência',side+'-retomada.jpg',current,place,0)
 }
}

async function candidate(){
 await boot()
 const ui=k=>'[data-m="'+k+'"]'
 task('Jornada','Canvas');await project();await click('#ws-projects [data-action=review]','Avaliar movimentos · A/B','Tomadas')
 await match(ui('range'),/899/);await click(ui('focus'),'Acompanhar treino','Treino')
 task('N11','Treino');await pick(ui('import'),file('Politica.json'),'Treino')
 await wait(500)
 await el(ui('b')+':enabled').waitFor()
 const version=await text(ui('b')+' option:checked');assert.match(version,/v9/)
 await done(version)
 task('N09','Treino')
 await choose(ui('a'),{index:1},'Referência A');await el(ui('a')+':enabled').waitFor()
 const pair=await text(ui('a')+' option:checked')+' × '+await text(ui('b')+' option:checked')
 assert.match(pair,/v8.*v9/);assert.doesNotMatch(await text(ui('validation')),/4\. Sem promoção/)
 await done(pair)
 task('N13','Treino')
 await click(ui('game'),'Testar B na Divina','Jogo de ensaio')
 const game=page.frameLocator('#game-frame')
 const start=game.getByRole('button',{name:/Teste neural · Aqueronte/})
 await start.click({timeout:165000})
 log('Clique','Teste neural · Aqueronte','Prévia local iniciada','Aqueronte')
 await game.locator('#dizimoPreviewHud').waitFor({state:'visible',timeout:360000})
 const state=game.locator('#dizimoPreviewState')
 await state.filter({hasText:'Neural '+version}).waitFor({timeout:120000})
 await done(await state.innerText())
}

try{
 await ({candidate,previous,contact,neural,author,editor,environment,cast})[mode]()
 assert.deepEqual(errors,[])
}catch(err){if(page){await snap('erro-'+mode).catch(()=>{});console.log((await text('body')).slice(-960))}throw err}
finally{trainer?.kill();save();await end();await browser.close()}
