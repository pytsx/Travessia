// Real production editor and exported player; no injected project, runtime
// mutation, custom scene loader or synthetic route. All authoring input is DOM.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const out=process.env.BRANCHING_DIR??'dist/branching'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const viewport={width:1440,height:900},p=await browser.newPage({viewport,offline:true,acceptDownloads:true})
const errors=[],steps=[],receipts=[]
function watch(page){page.setDefaultTimeout(90000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/GL_INVALID|CONTEXT_LOST_WEBGL|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})}
watch(p)
const click=async s=>{steps.push(s);await p.locator(s).first().click()}
const set=async(s,v)=>{steps.push([s,v]);await p.fill(s,v);await p.press(s,'Tab')}
const action=name=>click('#ws-director [data-action='+name+']')
const option=name=>click('#ws-popup [data-action='+name+']')
const ready=()=>p.waitForFunction(()=>document.querySelector('#lab-panel').workspacePort.snapshot().canEdit)
const shot=async(page,name)=>{await page.waitForTimeout(220);await page.screenshot({path:out+'/'+name+'.png'})}
const save=async name=>{const [d]=await Promise.all([p.waitForEvent('download'),click('#lab-save')]);await d.saveAs(out+'/'+name+'.json');return JSON.parse(await readFile(out+'/'+name+'.json','utf8'))}
const hud=(page,text)=>page.waitForFunction(t=>document.querySelector('#journey-hud')?.textContent.includes(t),text)
const walk=async(page,text)=>{await page.focus('#lab-canvas');await page.keyboard.down('w');try{await hud(page,text)}finally{await page.keyboard.up('w')}}
const here=async(x,z)=>{
 const pt=await p.evaluate(([x,z])=>{
  const port=document.querySelector('#lab-panel').workspacePort,r=document.querySelector('#lab-canvas').getBoundingClientRect()
  let best={error:Infinity}
  for(const step of [65,10,2]){
   const cx=best.x??r.x+r.width/2,cy=best.y??r.y+r.height/2
   for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const px=cx+i*step,py=cy+j*step
    if(px<r.x+10||px>r.right-10||py<r.y+10||py>r.bottom-100)continue
    const h=port.command('hit',px,py);if(!h?.at||h.id)continue
    const error=Math.hypot(h.at.x-x,h.at.z-z)
    if(error<best.error)best={x:px,y:py,error}
   }
  }
  return best
 },[x,z])
 assert(pt.error<=.36,JSON.stringify(pt));await p.mouse.click(pt.x,pt.y,{button:'right'});await p.waitForSelector('#ws-popup')
}
async function guide(name,line){
 await here(1.75,5);await option('actor');await p.waitForSelector('[data-preview=guide][src]')
 await click('[data-insert=guide]');await action('confirm');await ready()
 await action('actions');await option('talk');await set('#cast-name',name);await set('#cast-line',line);await click('#cast-actor');await click('#ws-hide-right')
 await action('actions');await option('link')
}
async function selectScene(id,title){
 await click('[data-node=scene][data-scene="'+id+'"]')
 await p.waitForFunction(t=>document.querySelector('#story-chapter').value===t,title)
}
try{
 await p.goto(pathToFileURL('dist/studio.html').href);await p.waitForSelector('#ws:not([inert])');await ready()
 await guide('Lia','Escolha o caminho do sol ou da lua.')
 await set('#story-title','A chave e a folha');await set('#story-chapter','Encruzilhada')
 await set('#story-quest','Ouça Lia e escolha o destino');await set('#story-x','0');await set('#story-z','1')
 await click('#story-branch');await set('#story-first','Caminho do sol');await set('#story-second','Caminho da lua')
 await set('#story-reward','Chave solar');await set('#story-alternative','Folha lunar');await click('#story-save')
 await p.waitForSelector('[data-node=choice]');const sequence=await save('linear-antes')
 await click('[data-node=next]');await set('#story-first-scene','Jardim solar');await set('#story-second-scene','Rio lunar');await click('#story-fork')
 await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===3)
 const branched=await save('bifurcacao')
 assert.equal(branched.campaign.collection.topology,'graph')
 assert.equal(branched.campaign.collection.transitions.length,2)
 const {first,second}=branched.mission.routes,links=branched.campaign.collection.transitions
 const a=branched.campaign.active,b=links.find(l=>l.id===first).to.scene,c=links.find(l=>l.id===second).to.scene
 assert.notEqual(b,c)
 await shot(p,'01-dois-caminhos')
 await click('#lab-undo');await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===1);assert.deepEqual(await save('undo'),sequence)
 await click('#lab-redo');await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===3);assert.deepEqual(await save('redo'),branched)
 for(const [id,title,name,item,other,echo,reward] of [[b,'Jardim solar','Sol','Chave solar','Folha lunar','A chave abriu o Jardim.','Fim solar'],[c,'Rio lunar','Lua','Folha lunar','Chave solar','A folha abriu o Rio.','Fim lunar']]){
  await selectScene(id,title);await click('#map-back');await ready()
  await guide(name,'Bem-vindo ao destino.')
  await set('#story-chapter',title);await set('#story-quest','Fale com '+name);await set('#story-x','0');await set('#story-z','1')
  const options=await p.locator('#story-item option').evaluateAll(nodes=>nodes.map(o=>o.value))
  assert(options.includes(item));assert(!options.includes(other));await p.selectOption('#story-item',item)
  await set('#story-echo',echo);await set('#story-reward',reward);await click('#story-save')
  await p.waitForSelector('[data-jump=item][data-scene="'+id+'"][data-reward-sources="1"]')
  await shot(p,title.replaceAll(' ','-')+'-origem')
 }
 await selectScene(a,'Encruzilhada')
 const full=await save('projeto')
 for(const [key,id,title,item,echo,reward] of [['1',b,'Jardim solar','Chave solar','A chave abriu','Fim solar'],['2',c,'Rio lunar','Folha lunar','A folha abriu','Fim lunar']]){
  await click('#map-play');await hud(p,'Caminho da lua');await p.keyboard.press(key);await hud(p,'Alcance a saída');await walk(p,title)
  await hud(p,'Inventário · '+item);await hud(p,echo);assert.equal(await p.locator('#journey-hud').getAttribute('data-chapter'),id)
  await shot(p,'ensaio-'+key)
  await p.keyboard.press('Escape');await ready();assert.deepEqual(await save('retorno-'+key),full)
  await click('#ws-graph');await selectScene(a,'Encruzilhada')
 }
 await click('#ws-file');await click('#ws-new');await ready();await click('#ws-file')
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('#lab-open')]);await chooser.setFiles(out+'/projeto.json')
 await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===3)
 assert.deepEqual(await save('reaberto'),full)
 const [download]=await Promise.all([p.waitForEvent('download'),click('#lab-publish')]);await download.saveAs(out+'/jogo.html')
 for(const [key,id,title,item,echo,reward] of [['1',b,'Jardim solar','Chave solar','A chave abriu','Fim solar'],['2',c,'Rio lunar','Folha lunar','A folha abriu','Fim lunar']]){
  const context=await browser.newContext({viewport,offline:true}),q=await context.newPage();watch(q)
  try{
   await q.goto(pathToFileURL(out+'/jogo.html').href);await hud(q,'Caminho da lua');assert.equal(await q.locator('#ws').count(),0)
   await q.keyboard.press(key);await hud(q,'Alcance a saída')
   // The accepted decision itself is durable, before entering another map.
   await q.locator('#journey-save').click();await hud(q,'Partida salva')
   await q.reload();await hud(q,'Alcance a saída');await walk(q,title);await hud(q,'Inventário · '+item)
   await hud(q,echo);assert.equal(await q.locator('#journey-hud').getAttribute('data-chapter'),id);await shot(q,'offline-'+key+'-destino')
   await q.reload();await hud(q,title);await hud(q,'Inventário · '+item);await hud(q,echo)
   await q.keyboard.press('1');await hud(q,'Alcance a saída');await walk(q,'Campanha concluída');await hud(q,reward)
   assert.equal(await q.locator('#journey-hud').getAttribute('data-complete'),'true');await shot(q,'offline-'+key+'-final')
   receipts.push({key,id,title,item,reward,complete:true})
  }finally{await context.close()}
 }
 assert.deepEqual(errors,[])
 console.log('PASS · caminhos autorados, destinos reais, decisões persistidas, finais distintos, exportação offline')
}catch(e){
 console.error(e.message,steps.slice(-8),await p.locator('#lab-status,#story-error,#cast-error,#journey-hud').allTextContents())
 await shot(p,'falha').catch(()=>{});throw e
}finally{await writeFile(out+'/receipt.json',JSON.stringify({steps,errors,receipts},null,2));await p.close();await browser.close()}
