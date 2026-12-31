// Run on the production build. No host commands, DOM mutations, test globals,
// injected saves or synthetic gameplay facts. Only pointer, keyboard, native
// file chooser and downloads. CDP optionally records the compositor frames.
import {chromium} from 'playwright-core'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const out=process.env.CAMPAIGN_DIR??'dist/campaign-proof'
const record=process.env.CAMPAIGN_RECORD==='1'
await mkdir(out+'/frames',{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const page=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
page.setDefaultTimeout(90000)
const errors=[],requests=[],events=[],frames=[],stages=[],timings=[]
page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
const cdp=await page.context().newCDPSession(page)
const stamp=()=>Date.now()
let stage='Projeto',cursor,action,recording=false
function mark(label){
  stage=label;action='';cursor=null
  stages.push({stage,at:stamp()});console.log(new Date().toISOString(),stage)
}
function event(type,target,extra={}){
  action=target
  events.push({stage,type,target,at:stamp(),...extra})
}
cdp.on('Page.screencastFrame',({data,sessionId,metadata})=>{
  void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  if(!recording||frames.length>=5000)return
  const at=stamp()
  if(at-(frames.at(-1)?.at??0)<75)return
  const file='frames/'+String(frames.length).padStart(5,'0')+'.jpg'
  writeFileSync(out+'/'+file,Buffer.from(data,'base64'))
  frames.push({file,at,stage,cursor,action,time:metadata.timestamp})
})
const start=async()=>{
  if(record){recording=true;await cdp.send('Page.startScreencast',{format:'jpeg',quality:86,everyNthFrame:1})}
}
const click=async(selector,options)=>{
  const el=page.locator(selector).first()
  await el.scrollIntoViewIfNeeded()
  const rect=await el.boundingBox()
  if(rect)cursor={x:rect.x+(options?.position?.x??rect.width/2),y:rect.y+(options?.position?.y??rect.height/2),at:stamp()}
  event('click',selector,{cursor})
  await el.click(options)
}
async function write(selector,text){
  await click(selector)
  await page.keyboard.press('Control+a')
  event('type',selector,{value:String(text)})
  if(String(text).length>4)await page.keyboard.insertText(String(text))
  else await page.keyboard.type(String(text),{delay:record?45:0})
  await page.keyboard.press('Tab')
}
const choose=async(selector,value)=>{
  const el=page.locator(selector)
  const options=await el.locator('option').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).map(n=>n.value))
  const i=options.indexOf(value)
  assert.ok(i>=0,'Opção ausente '+value)
  await el.focus()
  event('keyboard',selector,{value})
  await page.keyboard.press('Home')
  for(let j=0;j<i;j++)await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await el.inputValue(),value)
}
const capture=async name=>{await page.screenshot({path:out+'/'+name+'.png',timeout:90000})}
const download=async(selector,name)=>{
  const file=out+'/'+name
  const [d]=await Promise.all([page.waitForEvent('download'),click(selector)])
  await d.saveAs(file)
  return file
}
const title='O caminho de volta'
const chapters=[
  ['Selva Escura','Atravesse a ponte','Ramo',''],
  ['Aqueronte','Siga a luz entre as colunas','Óbolo','shore'],
  ['O vendaval','Encontre abrigo nas ruínas','Pena','storm'],
  ['Cócito','Atravesse a galeria','Cristal','stone'],
  ['As sete marcas','Chegue ao pátio','Selo','court'],
  ['Jardim do Éden','Procure a clareira','Folha','garden'],
  ['As esferas','Alcance o terraço','Estrela','dusk'],
  ['Empíreo','Chegue ao último círculo','Aurora','dawn']
]
async function valid(){
  for(const id of ['#story-error','#cast-error','#land-error','#seq-error','#lab-status[data-error]']){
    const messages=(await page.locator(id).allTextContents()).filter(Boolean)
    assert.deepEqual(messages,[],id)
  }
}
const waitEdit=async()=>page.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Mundo editado')||
  document.querySelector('#lab-status').hasAttribute('data-error')||document.querySelector('#land-error').textContent)
const visible=selector=>page.locator(selector).first().waitFor({state:'visible'})
const chapter=async index=>{
  const [name,goal,reward,location]=chapters[index]
  mark('Capítulo '+(index+1)+' · '+name)
  if(index===0){
    await click('#ws-story');await write('#story-title',title);await write('#story-chapter',name);await click('#story-start')
  }else{
    await write('#story-next',name);await choose('#story-location',location)
    await click('#story-append')
    await page.waitForFunction(n=>document.querySelector('#story-chapter').value===n||document.querySelector('#story-error').textContent,name)
  }
  await valid()
  await write('#story-quest',goal);await write('#story-reward',reward)
  if(!index)await choose('#story-when','talk')
  await click('#story-save');await valid()
  if(index===1){
    await visible('.story-pin')
    await capture('04-ligacao')
  }
}
async function openProject(file){
  await click('#ws-file')
  const [dialog]=await Promise.all([page.waitForEvent('filechooser'),click('#lab-open')])
  await dialog.setFiles(file)
  await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
  await valid()
}
async function playChapter(i){
  const hud=page.locator('#journey-hud')
  await visible('#journey-hud')
  const id=await hud.getAttribute('data-chapter')
  assert.ok((await hud.textContent()).includes(chapters[i][0]),await hud.textContent())
  await page.focus('#lab-canvas')
  console.log('  Entrada',await hud.textContent())
  if(!i){
    await page.waitForFunction(()=>document.querySelector('#journey-hud').textContent.includes('1  Aceitar'))
    await capture('07-dialogo')
    event('key','1');await page.keyboard.press('1')
    await page.waitForFunction(()=>document.querySelector('#journey-hud').textContent.includes('saída'))
    event('key','Q');await page.keyboard.down('q')
    await page.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('saldo 88'))
    console.log('  Q',await page.locator('#lab-performance').textContent())
    await page.keyboard.up('q')
  }
  event('key','Shift + W')
  await page.keyboard.down('Shift');await page.keyboard.down('w')
  try{
    const elapsed=stamp()
    const receipt=await page.waitForFunction(prev=>{
      const el=document.querySelector('#journey-hud')
      return el.dataset.chapter!==prev||el.dataset.complete==='true'||document.querySelector('#lab-status').hasAttribute('data-error')
    },id,{timeout:240000})
    await receipt.dispose()
    timings.push({chapter:chapters[i][0],from:id,walkAndTransitionMs:stamp()-elapsed})
  }finally{await page.keyboard.up('w');await page.keyboard.up('Shift')}
  assert.equal(await page.locator('#lab-status[data-error]').count(),0)
  console.log('  →',await hud.textContent())
}
async function author(){
  const resume=process.env.CAMPAIGN_RESUME
  await page.goto(pathToFileURL('dist/studio.html').href)
  await visible('#ws:not([inert])')
  await click('#ws-panels')
  await start()
  if(!resume){
    mark('Novo projeto')
    await click('#ws-file');await click('#ws-new');await visible('#ws:not([inert])')
    await capture('00-vazio')
    mark('Terreno e travessia')
    await click('[data-land=terrain]');await waitEdit();await valid()
    await click('[data-land=river]')
    await page.waitForFunction(()=>document.querySelector('#lab-river-crossing-runtime').dataset.active==='true')
    await capture('01-ponte')
    mark('Vegetação procedural')
    await write('#land-count','20');await write('#land-radius','18')
    await click('[data-land=grove]');await page.waitForFunction(()=>document.querySelectorAll('[data-entity]').length===20)
    await capture('02-bosque')
    mark('Guia e comportamento')
    await click('#ws-content');await write('#ws-find','Guia')
    await click('[data-insert=guide]')
    await page.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
    const box=await page.locator('#lab-canvas').boundingBox()
    await click('#lab-canvas',{position:{x:Math.round(box.width*.58),y:Math.round(box.height*.7)}})
    await visible('#cast-person')
    await write('#cast-name','Virgílio')
    await write('#cast-line','Siga pela ponte. Leve este ramo até a outra margem.')
    await write('#cast-sight',10)
    await click('#cast-actor');await valid()
    await write('#lab-x','2');await write('#lab-z','5');await valid()
    await page.locator('#cast-person').scrollIntoViewIfNeeded()
    await capture('03-virgilio')
    await click('#ws-unselect')
    mark('Feitiço e custo')
    await click('#cast-apply');await valid();await capture('03-brasa')
    mark('Câmera e legenda')
    await click('#ws-timeline')
    await click('#seq-add');await valid()
    await choose('#seq-kind','marker')
    await write('#seq-label','A estrada começa na margem da Selva.')
    await click('#seq-add');await valid()
    await capture('03-sequencia');await click('#ws-timeline')
    await download('#lab-save','paisagem.json')
    await chapter(0);await chapter(1)
    await download('#lab-save','dois.json')
    for(let i=2;i<chapters.length;i++)await chapter(i)
    await download('#lab-save','oito.json')
  }else{
    mark('Reabrir o projeto em edição')
    await openProject(resume)
    const count=await page.locator('#lab-chapters button').count()
    if(count&&await page.locator('#lab-story').isHidden())await click('#ws-story')
    for(let i=count;i<chapters.length;i++)await chapter(i)
  }
  mark('Materiais e luz das saídas')
  await choose('#story-finish','local')
  await click('#story-light');await click('#story-style');await valid()
  await capture('04-acabamento')
  mark('Menu, HUD e verificação')
  await write('#story-subtitle','Oito passagens da floresta ao amanhecer')
  await choose('#story-hud','top-right');await click('#story-menu');await valid()
  await click('#story-check');await valid()
  assert.match(await page.innerText('#story-report'),/8 capítulos/)
  await capture('05-publicacao')
  await click('#lab-chapters button:first-child')
  await capture('05-selva')
  await valid()
  await download('#lab-save','campanha.json')
  mark('Teste no Studio')
  await click('#lab-play');await visible('#journey-hud')
  await page.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=12&&
    document.querySelector('#journey-hud').textContent.includes('1  Aceitar'))
  await capture('06-teste')
  await page.keyboard.press('Escape');await visible('#ws:not([data-play])')
  mark('Revisão e histórico')
  await write('#story-reward','Ramo de oliveira');await click('#story-save')
  await click('#lab-undo');assert.equal(await page.inputValue('#story-reward'),'Ramo')
  await click('#lab-redo');assert.equal(await page.inputValue('#story-reward'),'Ramo de oliveira')
  mark('Salvar e reabrir')
  const project=await download('#lab-save','Travessia-Caminho.json')
  await click('#ws-file');await click('#ws-new');await visible('#ws:not([inert])')
  await openProject(project)
  const roundTrip=await download('#lab-save','reaberto.json')
  const parse=async name=>JSON.parse(await readFile(name,'utf8'))
  const saved=await parse(project)
  assert.deepEqual(await parse(roundTrip),saved)
  assert.equal(saved.campaign.collection.scenes.length,8)
  assert.equal(saved.campaign.collection.transitions.length,7)
  assert.equal(saved.entities.find(e=>e.character)?.character?.name,'Virgílio')
  assert.equal(saved.sequence.cues.length,2)
  assert.equal(saved.spell.damage,36)
  assert.equal(saved.studioRecipes.performance.cost,12)
  assert.equal(saved.studioRecipes.items.find(e=>e.kind==='behavior').data.senses.range,10)
  assert.equal(saved.entities.filter(e=>e.kind==='vegetation').length,20)
  assert.equal(saved.mission.when,'talk')
  assert.ok(saved.riverCrossing&&saved.terrainProfile.valley)
  for(const d of saved.campaign.collection.documents){
    if(!d.world)continue
    assert.ok(d.world.building.materials.stone)
    assert.equal(d.world.localLights.lights[0].id,'exit-light')
    for(const piece of d.world.building.recipe.elements.filter(el=>el.kind==='arch'))
      assert.ok(d.world.mission.z<piece.at[2])
  }
  mark('Exportar HTML')
  const game=await download('#lab-publish','Travessia-Caminho.html')
  const html=await readFile(game,'utf8')
  for(const key of ['id="ws-runtime"','id="ws-style"','id="lab-tools"','id="ws"','id="lab-story"','__studioRigidResidenceTest'])assert.ok(!html.includes(key),key)
  if(recording){recording=false;await cdp.send('Page.stopScreencast')}
  return game
}
try{
  const game=process.env.CAMPAIGN_PLAY??await author()
  await page.goto(pathToFileURL(game).href)
  await start()
  mark('Jogo publicado · sem rede')
  await visible('#lab-session-action-play')
  await capture('07-menu')
  await click('#lab-session-action-play')
  for(let i=0;i<chapters.length;i++){
    mark('Jogar · '+chapters[i][0])
    await playChapter(i)
    await capture('08-avanco-'+i)
    if(i===1){
      mark('Retomar do último capítulo salvo')
      await page.reload()
      await visible('#lab-session-action-play')
      await click('#lab-session-action-play')
      await visible('#journey-hud')
      assert.match(await page.innerText('#journey-hud'),/Óbolo/)
    }
  }
  await visible('#journey-hud[data-complete=true]')
  const final=await page.innerText('#journey-hud')
  assert.match(final,/Ramo de oliveira/);assert.match(final,/Aurora/)
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[])
  console.log('PASS',final)
}catch(e){
  console.error(stage,e)
  for(const s of ['#lab-status','#story-error','#land-error','#cast-error','#journey-hud','#lab-player-position'])console.error(s,await page.locator(s).allTextContents().catch(()=>[]))
  await capture('failure').catch(()=>{})
  process.exitCode=1
}finally{
  if(recording)await cdp.send('Page.stopScreencast').catch(()=>{})
  await writeFile(out+'/events.json',JSON.stringify({browser:browser.version(),requests,errors,events,frames,stages,timings},null,2))
  await browser.close()
}
