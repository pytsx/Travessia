import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const dir=await mkdtemp(join(tmpdir(),'studio-tabs-')),errors=[],requests=[]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const open=async file=>{const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);await traceFramebuffers(page,file.endsWith('studio.html')?'editor-tabs':'editor-tabs-export');page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await page.goto(pathToFileURL(file).href);return page}
const download=async(page,id)=>(await Promise.all([page.waitForEvent('download'),page.click(id)]))[0]
const save=async(page,id='#lab-save')=>JSON.parse(await readFile(await (await download(page,id)).path(),'utf8'))
try{
 const page=await open('dist/studio.html');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 await page.click('#ws-content');await page.click('[data-insert=block]');await page.click('#lab-canvas');await page.waitForSelector('[data-entity="1"][aria-current]')
 const original=await save(page)
 await page.click('#ws-timeline');await page.click('#ws-hands');await page.waitForSelector('#ws[data-document=hands] #hand-screen canvas')
 assert.equal(await page.locator('#ws').isVisible(),true);assert.equal(await page.locator('#ws-animation-catalog #hand-list').isVisible(),true)
 await page.click('#hand-new');await page.fill('#hand-id','ritual-a');await page.press('#hand-id','Tab');await page.fill('#hand-search','entrelaçar');await page.click('[data-source="interlace"]')
 const a=await save(page,'#hand-save');assert.equal(a.id,'ritual-a')
 const first=await page.locator('#ws-documents [data-document]:not([data-document=scene])').first().getAttribute('data-document')
 await page.locator('#ws-project-files button',{hasText:'Novo gesto'}).click();await page.waitForSelector('#hand-screen canvas')
 await page.click('#hand-new');await page.fill('#hand-id','ritual-b');await page.press('#hand-id','Tab');await page.fill('#hand-search','unir palmas');await page.click('[data-source="join-palms"]')
 assert.equal((await save(page,'#hand-save')).id,'ritual-b')
 await page.locator(`[data-document="${first}"] [role=tab]`).click();assert.deepEqual(await save(page,'#hand-save'),a)
 await page.fill('#hand-key','ritual-a');await page.click('#hand-project');await page.waitForFunction(()=>document.querySelector('#hand-status').textContent.includes('Salva no projeto'))
 const bounds=await page.locator('#ws').boundingBox(),timeline=await page.locator('#hand-timeline').boundingBox()
 assert.ok(bounds.y<2&&bounds.height<=901&&timeline.y+Math.min(35,timeline.height)<900,'workspace and timeline must fit the visible viewport');
 await page.screenshot({path:'dist/editor-tabs-hands.png'});console.log('hands screenshot and placement OK');await page.click('#hand-return');await page.waitForSelector('#ws:not([data-document])')
 assert.equal(await page.locator('[data-entity="1"][aria-current]').count(),1)
 const map=await save(page);assert.deepEqual(map.entities,original.entities);assert.equal(map.studioRecipes.items[0].key,'ritual-a')
 await page.click('#lab-undo');assert.deepEqual(await save(page),original);await page.click('#lab-redo');assert.deepEqual(await save(page),map)
 await page.locator('#ws-project-files button',{hasText:'ritual-a'}).click();assert.deepEqual(await save(page,'#hand-save'),a);await page.click('#hand-return')
 // Body and face use the same timeline component, native stages and project authority.
 const actor={id:2,kind:'actor',solid:true,x:3,y:0,z:2,yaw:180,scale:1};await page.setInputFiles('#lab-file',{name:'mapa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...map,entities:[...map.entities,actor]}))});await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.');await page.click('[data-entity="2"]')
 await page.locator('#ws-project-files button',{hasText:'Corpo inteiro'}).click();await page.waitForSelector('#body-timeline .hs-clip')
 await page.selectOption('#body-editor-preset','posture');await page.fill('#body-editor-key','postura');await page.click('#body-editor-store');await page.waitForFunction(()=>document.querySelector('#body-editor-status').textContent.includes('Salva no projeto'))
 await page.locator('#body-timeline [data-clip="3"]').click();await page.screenshot({path:'dist/editor-tabs-body.png'});console.log('body screenshot and save OK');await page.click('#body-editor-return');await page.click('#recipe-library summary');await page.selectOption('#recipe-key','postura');await page.selectOption('#recipe-target','2');await page.click('#recipe-bind')
 await page.locator('#ws-project-files button',{hasText:'Expressões'}).click();await page.waitForSelector('#face-timeline .hs-clip');await page.waitForFunction(()=>document.querySelector('#face-editor-support').textContent.includes('rígidas'))
 await page.click('#ws-animation-catalog [data-editor-type=face] [data-source=anger]');await page.fill('#face-editor-key','expressao');await page.click('#face-editor-store');await page.waitForFunction(()=>document.querySelector('#face-editor-status').textContent.includes('Salva no projeto'))
 await page.locator('#face-timeline [data-clip="1"]').click();await page.screenshot({path:'dist/editor-tabs-face.png'});console.log('face screenshot and save OK');await page.click('#face-editor-return');await page.selectOption('#recipe-key','expressao');await page.selectOption('#recipe-target','2');await page.click('#recipe-bind')
 await page.locator('#ws-project-files button',{hasText:'Efeito'}).click();await page.waitForSelector('#ws[data-document=vfx] #fx-panel');await page.selectOption('#fx-recipe','dust');await page.fill('#fx-key','poeira');await page.click('#fx-store');await page.selectOption('#fx-recipe','ember');await page.click('#fx-play');await page.press('#fx-seek','Home');for(let i=0;i<18;i++)await page.press('#fx-seek','ArrowRight');await page.waitForFunction(()=>/^[1-9][0-9]*\/100 partículas/.test(document.querySelector('#fx-stats').textContent))
 const canvas=await page.locator('#lab-canvas').boundingBox();await page.mouse.move(canvas.x+canvas.width/2,canvas.y+canvas.height/2);await page.mouse.wheel(0,-900);await page.waitForTimeout(350);await page.screenshot({path:'dist/editor-tabs-vfx.png'});console.log('vfx screenshot and save OK');await framebufferCheckpoint(page,'vfx-screenshot');await page.click('[data-document=scene] [role=tab]')
 const linked=await save(page);assert.ok(linked.studioRecipes.links.some(l=>l.key==='expressao'&&l.target===2));assert.ok(linked.studioRecipes.links.some(l=>l.key==='postura'&&l.target===2));assert.ok(linked.studioRecipes.items.some(l=>l.key==='poeira'))
 await page.click('#lab-play');await page.waitForSelector('#ws[data-play]');await page.waitForFunction(()=>document.querySelector('#lab-performance').value.includes('1 expressão'));await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(page),linked)
 // Real chapter documents, not a second editor application.
 await page.locator('#ws-project-files button',{hasText:'Selva Escura'}).click();await page.waitForSelector('#ws[data-document=game] #map');await page.fill('#title','Selva de teste');await page.press('#title','Tab')
 await page.locator('#ws-project-files button',{hasText:'Titanic'}).click();await page.waitForSelector('#ws[data-document=game] #map');assert.notEqual(await page.inputValue('#title'),'Selva de teste')
 await page.locator('#ws-documents [data-document="game:divina-0"] [role=tab]').click();assert.equal(await page.inputValue('#title'),'Selva de teste');await page.screenshot({path:'dist/editor-tabs-game.png'})
 const authoredGame=await save(page,'#save');assert.equal(authoredGame.title,'Selva de teste');await page.click('#preview');await page.frameLocator('#game-frame').getByRole('button',{name:'Jogar capítulo'}).click({timeout:60000});await page.frameLocator('#game-frame').locator('#hud:not([hidden])').waitFor({timeout:90000});assert.equal(await page.locator('#map').isVisible(),false);const live=await page.locator('#game-frame').boundingBox();assert.ok(live.height>500,'playable chapter fills the common viewport');await page.screenshot({path:'dist/editor-tabs-game-live.png'});await framebufferCheckpoint(page,'game-live');await page.click('[data-document=scene] [role=tab]')
 assert.deepEqual(await save(page),linked)
 const file=join(dir,'game.html');await (await download(page,'#lab-publish')).saveAs(file);await framebufferCheckpoint(page,'before-export-close');await page.close()
 const game=await open(file);await game.waitForSelector('#lab-player-position');assert.equal(await game.locator('#ws').count(),0);assert.deepEqual(await game.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),linked);await framebufferCheckpoint(game,'offline-export');await game.close()
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('document tabs, independent drafts, shared scene selection/history, project reopen and offline export OK')
}finally{console.log({errors,requests});await browser.close();await rm(dir,{recursive:true,force:true})}
