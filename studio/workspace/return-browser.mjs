// Exercise the public editor, including native downloads and the file chooser.
import {chromium} from 'playwright-core'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const out=process.env.RETURN_DIR??'dist/return-proof'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true})
p.setDefaultTimeout(110000)
const errors=[]
p.on('pageerror',e=>errors.push(e.message))
p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
const field=async(id,v)=>{await p.fill('#'+id,String(v));await p.press('#'+id,'Tab')}
const click=id=>p.click('#'+id)
async function download(id,name){
 const [d]=await Promise.all([p.waitForEvent('download'),click(id)])
 await d.saveAs(out+'/'+name)
 return readFile(out+'/'+name,'utf8')
}
const save=name=>download('lab-save',name+'.json')
const snapshot=()=>p.evaluate(()=>({
 selection:document.querySelector('#ws-list [data-entity][aria-current]')?.dataset.entity,
 chapter:document.querySelector('#lab-chapters [aria-current]')?.dataset.chapter,
 undo:!document.querySelector('#lab-undo').disabled,redo:!document.querySelector('#lab-redo').disabled
}))
try{
 await p.goto(pathToFileURL(process.env.RETURN_BUILD??'dist/studio.html').href)
 await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 await click('ws-file');await click('ws-new');await p.waitForSelector('#ws:not([inert])')
 await click('ws-content');await p.click('[data-insert=guide]')
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
 await click('lab-canvas');await p.waitForSelector('#cast-person')
 await field('lab-x',4);await field('cast-name','Viajante');await click('cast-actor')
 await click('ws-story');await field('story-title','Duas margens');await field('story-chapter','Margem inicial');await click('story-start')
 await field('story-reward','Semente');await click('story-save')
 await field('story-next','Margem seguinte');await click('story-append');await p.waitForFunction(()=>document.querySelector('#story-chapter').value==='Margem seguinte')
 await click('story-save');await p.click('#lab-chapters button:first-child')
 await field('story-reward','Ramo');await click('story-save')
 await p.click('#ws-list [data-entity="1"]')
 const first=await save('antes'),expected=JSON.parse(first),before=await snapshot()
 assert.equal(expected.campaign.collection.scenes.length,2);assert.equal(expected.mission.reward,'Ramo')
 assert.equal(before.selection,'1');assert.ok(before.undo)
 // Play enters its native asynchronous preparation before the first await.
 // Dispatch in that same DOM task so timing does not depend on runner speed.
 async function prepareWithUndo(cancel){
  return p.evaluate(cancel=>{
   const canvas=document.querySelector('#lab-canvas'),port=document.querySelector('#lab-panel').workspacePort
   canvas.focus()
   document.querySelector('#lab-play').click()
   const preparation=port.snapshot().busy
   canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'z',code:'KeyZ',ctrlKey:true,bubbles:true,cancelable:true}))
   if(cancel)canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}))
   return {preparation}
  },cancel)
 }
 assert.equal((await prepareWithUndo(true)).preparation,true)
 await p.waitForFunction(()=>!document.querySelector('#lab-panel').workspacePort.snapshot().busy)
 assert.deepEqual(await snapshot(),before)
 assert.equal(await save('cancelado'),first,'Ctrl+Z durante preparação cancelada alterou a autoria')
 assert.equal((await prepareWithUndo(false)).preparation,true)
 await p.waitForSelector('#journey-hud')
 await p.focus('#lab-canvas');await p.keyboard.down('w')
 try{await p.waitForFunction(()=>document.querySelector('#journey-hud').textContent.includes('Margem seguinte'))}
 finally{await p.keyboard.up('w')}
 await p.screenshot({path:out+'/jogo.png'})
 await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play]):not([inert])')
 await p.screenshot({path:out+'/edicao.png'})
 const after=await snapshot(),saved=await save('depois')
 console.log('Após Esc',before,after,JSON.parse(saved).campaign?.collection.scenes.length)
 assert.ok(saved===first,'Documento perdido ou modificado durante Play')
 assert.deepEqual(after,before)
 const html=await download('lab-publish','publicado.html')
 const packed=JSON.parse(html.split('id="travessia-world">')[1].split('</script>')[0])
 assert.deepEqual(packed.campaign,expected.campaign)
 await click('lab-undo');assert.equal(JSON.parse(await save('desfeito')).mission.reward,'Semente')
 await click('lab-redo');assert.ok(await save('refeito')===first)
 await click('ws-file');await click('ws-new');await p.waitForSelector('#ws:not([inert])')
 await click('ws-file')
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),click('lab-open')])
 await chooser.setFiles(out+'/depois.json')
 await p.waitForFunction(()=>document.querySelectorAll('#lab-chapters button').length===2)
 const reopened=await save('reaberto')
 assert.deepEqual(JSON.parse(reopened),expected)
 assert.deepEqual(errors,[])
 await writeFile(out+'/resultado.json',JSON.stringify({before,after,errors,id:expected.campaign.id,bytes:first.length,reopened:reopened===first},null,2))
 console.log('PASS · Esc, seleção, histórico, referências, publicação e reabertura')
}catch(e){await p.screenshot({path:out+'/falha.png'}); console.error(errors,await p.locator('#lab-status,#story-error,#journey-hud').allTextContents());throw e}
finally{await browser.close()}
