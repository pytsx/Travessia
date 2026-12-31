// Production journey. No host mutations, injected documents, or test build.
// The public picking query only locates a pixel on the empty perspective grid.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

const out=process.env.DIRECTION_DIR??'dist/direction',record=!!process.env.DIRECTION_VIDEO
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const viewport={width:1440,height:900}
const p=await browser.newPage({viewport,offline:true,acceptDownloads:true,...record?{recordVideo:{dir:out,size:viewport}}:{}})
const errors=[],steps=[]
const watch=page=>{
  page.setDefaultTimeout(60000)
  page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
  page.on('console',m=>{if(/GL_INVALID|CONTEXT_LOST_WEBGL|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
}
watch(p)
const shot=async label=>{
  console.log(label)
  await p.waitForTimeout(400)
  await p.screenshot({path:out+'/'+label+'.png'})
}
const click=async s=>{steps.push(s);await p.locator(s).first().click()}
const set=async(s,value)=>{steps.push([s,value]);await p.fill(s,value);await p.press(s,'Tab')}
const action=name=>click('#ws-director [data-action='+name+']')
const option=name=>click('#ws-popup [data-action='+name+']')
const download=async(button,file)=>{
  const [d]=await Promise.all([p.waitForEvent('download'),click(button)])
  await d.saveAs(out+'/'+file)
  return readFile(out+'/'+file,'utf8')
}
const save=async file=>JSON.parse(await download('#lab-save',file+'.json'))
const right=async(x,y)=>{steps.push(['right',x,y]);await p.mouse.click(x,y,{button:'right'});await p.waitForSelector('#ws-popup')}
const locate=async(x,z)=>p.evaluate(([x,z])=>{
  const port=document.querySelector('#lab-panel').workspacePort
  const r=document.querySelector('#lab-canvas').getBoundingClientRect()
  let best={error:Infinity}
  for(const step of [65,10,2]){
    const cx=best.x??r.x+r.width/2,cy=best.y??r.y+r.height/2
    for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
      const px=cx+i*step,py=cy+j*step
      if(px<r.x+10||px>r.right-10||py<r.y+10||py>r.bottom-100)continue
      const h=port.command('hit',px,py)
      if(!h?.at||h.id)continue
      const error=Math.hypot(h.at.x-x,h.at.z-z)
      if(error<best.error)best={x:px,y:py,error}
      if(!error)return best
    }
  }
  return best
},[x,z])
const here=async(x,z)=>{const pt=await locate(x,z);assert.ok(pt.error<=.36,JSON.stringify(pt));await right(pt.x,pt.y)}
const ready=()=>p.waitForFunction(()=>document.querySelector('#lab-panel').workspacePort.snapshot().canEdit)
const walk=async(page,target)=>{
  await page.focus('#lab-canvas')
  await page.keyboard.down('w')
  try{await page.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),target)}
  finally{await page.keyboard.up('w')}
}
const hud=(page,text)=>page.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),text)
try{
  if(record)await p.addInitScript(()=>{
    // Non-interactive recording cursor for trusted mouse events.
    addEventListener('DOMContentLoaded',()=>{
      const cursor=document.createElement('div')
      cursor.style.cssText='position:fixed;pointer-events:none;z-index:99999;width:16px;height:16px;border-radius:50%;border:2px solid white;box-shadow:0 1px 6px black;transform:translate(-50%,-50%);background:#ffb24b88;left:-32px'
      document.body.append(cursor)
      for(const event of ['mousemove','mousedown','mouseup','dragover'])addEventListener(event,e=>{
        cursor.style.left=e.clientX+'px';cursor.style.top=e.clientY+'px'
        if(e.type==='mousedown')cursor.animate([{scale:1.9,background:'#ffbd83'},{scale:1}],330)
      },true)
    })
  })
  await p.goto(pathToFileURL('dist/studio.html').href)
  await p.waitForSelector('#ws:not([inert])');await ready()
  assert.equal(await p.isVisible('#ws-right'),false)
  assert.equal(await p.isVisible('#ws-left'),false)
  await shot('01-inicio')
  await p.mouse.move(702,430);await p.mouse.down({button:'right'})
  await p.mouse.move(725,435,{steps:4});await p.mouse.up({button:'right'})
  assert.equal(await p.isVisible('#ws-popup'),false)
  await right(1428,803)
  const rect=await p.locator('#ws-popup').boundingBox()
  assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=viewport.width&&rect.y+rect.height<=viewport.height)
  await p.keyboard.press('Escape');assert.ok(await p.locator('#lab-canvas:focus').count())
  await here(-4,-2);await shot('02-terreno');await option('trees')
  await p.waitForSelector('[data-preview=forest_oak_young][src]');await shot('03-catalogo')
  await click('[data-insert=forest_oak_young]')
  await action('larger');await action('turn');await shot('04-previa');await action('confirm');await ready()
  await action('species');await shot('05-vegetacao');await click('#ws-hide-right')
  await action('clear')
  await action('create');await p.selectOption('#ws-filter','Objetos')
  const target=await locate(4,-2),c=await p.locator('#lab-canvas').boundingBox()
  steps.push('drag block')
  await p.locator('[data-insert=block]').dragTo(p.locator('#lab-canvas'),{targetPosition:{x:target.x-c.x,y:target.y-c.y}})
  await action('materials')
  await p.waitForSelector('[data-material-thumbnail][src]');await shot('06-materiais')
  await click('[data-material]');await click('#recipe-apply-surface');await ready()
  await click('#ws-content');await shot('07-material');await click('#ws-hide-right');await action('clear')
  await here(1.75,5);await option('actor')
  await p.waitForSelector('[data-preview=guide][src]');await shot('08-elenco')
  await click('[data-insert=guide]');await action('confirm');await ready()
  await action('actions');await shot('09-personagem');await option('talk')
  await set('#cast-name','Lia');await set('#cast-line','Vai levar a chave ou guardar a folha?')
  await click('#cast-actor');await shot('10-dialogo')
  await click('#ws-hide-right');await action('actions');await option('behavior')
  await p.waitForSelector('#behavior-graph');await shot('11-comportamento');await click('#behavior-return')
  await ready();await action('actions');await option('gesture')
  await click('#hand-new');await set('#hand-id','promessa')
  await p.fill('#hand-search','entrelaçar');await click('[data-source=interlace]')
  await p.fill('#hand-search','elevar');await click('[data-source=lift-woven-indices]')
  await p.fill('#hand-key','promessa');await click('#hand-project')
  await p.waitForFunction(()=>document.querySelector('#hand-status').textContent.includes('Salva no projeto'))
  await shot('12-gesto');await click('#hand-return');await ready()
  await action('actions');await option('bind')
  await p.selectOption('#recipe-key','promessa');await p.selectOption('#recipe-target','3')
  await click('#recipe-bind');await click('#ws-hide-right')
  if(!await p.isVisible('#seq-kind'))await click('#ws-timeline')
  await p.selectOption('#seq-kind','marker');await set('#seq-label','No limiar do bosque')
  await set('#seq-duration','12')
  await click('#seq-add');await shot('13-tempo');await click('#ws-timeline')
  await action('actions');await option('link')
  await set('#story-title','A chave e a folha');await set('#story-chapter','A guardiã')
  await set('#story-quest','Ouça Lia e escolha um presente')
  assert.equal(await p.inputValue('#story-when'),'talk')
  await click('#story-branch');await set('#story-first','Levar a chave')
  await set('#story-second','Guardar a folha');await set('#story-alternative','Folha')
  await set('#story-reward','Chave');await click('#story-save')
  await p.waitForSelector('[data-node=choice]')
  await shot('14-escolhas')
  await click('[data-node=next]');await set('#story-next','O jardim')
  await p.selectOption('#story-location','garden');await click('#story-append')
  await p.waitForFunction(()=>document.querySelector('#story-chapter').value==='O jardim')
  await click('#map-back');await ready()
  await action('actor');await click('[data-insert=guide]')
  await p.waitForSelector('[data-action=confirm]');await p.mouse.click(610,570);await ready()
  await action('actions');await option('transform')
  await set('#lab-x','-1.75');await set('#lab-z','5')
  await click('#ws-hide-right');await action('actions');await option('frame')
  await shot('14b-jardim')
  await action('actions');await option('talk')
  await set('#cast-name','Ivo');await set('#cast-line','A folha escolheu você. Plante a semente além do arco.')
  await click('#cast-actor');await click('#ws-hide-right')
  await action('actions');await option('link')
  await set('#story-quest','Fale com Ivo e atravesse o arco')
  await p.selectOption('#story-item','Chave')
  await set('#story-echo','Essa chave abre o jardim. Atravesse o arco.')
  await set('#story-reward','Semente')
  await click('#story-save');await p.waitForSelector('[data-node=exit][aria-current=step]')
  await shot('15-campanha')
  // The first chapter's reward is referenced by the second chapter's
  // conditional dialogue. Follow its graph node and rename in one edit.
  await click('[data-jump=reward]')
  await set('#story-reward','Chave dourada');await click('#story-save')
  const dependency=()=>p.locator('[data-jump=item][data-reward-sources="1"]')
  await p.waitForFunction(()=>document.querySelector('[data-jump=item]')?.title.includes('Se tem Chave dourada'))
  assert.equal(await p.locator('.reward-reference').count(),1)
  await click('#lab-undo')
  assert.match(await dependency().getAttribute('title'),/Se tem Chave ·/)
  await click('#lab-redo')
  assert.match(await dependency().getAttribute('title'),/Se tem Chave dourada/)
  await set('#story-reward','');await click('#story-save')
  assert.match(await p.locator('#story-error').evaluate(n=>n.value),/usada pela condição/)
  assert.match(await dependency().getAttribute('title'),/Se tem Chave dourada/)
  await set('#story-reward','Chave dourada') // discard rejected draft
  await click('[data-jump=item]')
  assert.equal(await p.inputValue('#story-item'),'Chave dourada')
  assert.match(await p.textContent('#story-source'),/Origem: A guardiã/)
  await shot('15c-origem-da-condicao')
  await click('[data-node=goal]')
  await p.waitForFunction(()=>document.querySelector('#story-chapter').value==='A guardiã')
  await click('#map-play');await hud(p,'Guardar a folha')
  await p.keyboard.press('2');await hud(p,'Alcance a saída');await walk(p,'O jardim')
  await hud(p,'A folha escolheu');await shot('15b-ensaio')
  await p.keyboard.press('Escape');await ready();await click('#ws-graph')
  await click('[data-jump=alternative]');await set('#story-alternative','Folha de ouro')
  await click('#story-save');await click('#lab-undo')
  assert.equal(await p.inputValue('#story-alternative'),'Folha')
  await click('#lab-redo');assert.equal(await p.inputValue('#story-alternative'),'Folha de ouro')
  const before=await save('projeto')
  assert.equal(before.entities[0].scale,1.25);assert.equal(before.entities[0].yaw,15)
  assert.ok(before.studioRecipes.links.some(l=>l.key==='promessa'&&l.target===3))
  assert.equal(before.sequence.cues[0].kind,'marker')
  assert.equal(before.campaign.collection.scenes.length,2)
  console.log('branches ready');await click('#map-play');await hud(p,'Guardar a folha')
  await p.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('1 gesto'))
  assert.equal(await p.textContent('#sequence-caption'),'No limiar do bosque')
  await shot('16-jogar');await p.keyboard.press('2');await hud(p,'Alcance a saída')
  await walk(p,'O jardim');await hud(p,'Folha de ouro');await hud(p,'A folha escolheu');await shot('17-chegada')
  await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');await ready()
  assert.deepEqual(await save('retorno'),before)
  await click('#ws-file');await click('#ws-new');await ready()
  await click('#ws-file')
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#lab-open')])
  await chooser.setFiles(out+'/projeto.json')
  await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===2)
  assert.deepEqual(await save('reaberto'),before)
  await download('#lab-publish','jogo.html')
  await shot('18-reaberto')
  const q=await browser.newPage({viewport,offline:true});watch(q)
  await q.goto(pathToFileURL(out+'/jogo.html').href);await hud(q,'Levar a chave')
  assert.equal(await q.locator('#ws').count(),0)
  assert.deepEqual(await q.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),before)
  await q.keyboard.press('1');await hud(q,'Alcance a saída');await walk(q,'O jardim');await hud(q,'Inventário · Chave dourada');await hud(q,'Essa chave abre')
  await q.screenshot({path:out+'/19-offline.png'})
  await q.close()
  assert.deepEqual(errors,[])
  console.log('PASS · duas respostas, gesto, evento, exportação e restauração')
}catch(e){
  console.error(e.message,steps.slice(-3),await p.locator('#lab-status,#story-error,#cast-error,#journey-hud').allTextContents())
  await p.screenshot({path:out+'/falha.png'}).catch(()=>{})
  throw e
}finally{
  await writeFile(out+'/actions.json',JSON.stringify({steps,errors},null,2))
  await p.close();await browser.close()
}
