import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const output=resolve(process.env.STUDIO_NAV_OUTPUT||'dist/studio-navigation-proof')
await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function newPage(){
 const p=await browser.newPage({offline:true,viewport:{width:1280,height:800},acceptDownloads:true})
 p.setDefaultTimeout(90000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 return p
}
async function route(p){
 await p.click('#lab-nav-calculate')
 await p.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready')
 return p.locator('#lab-nav-result').evaluate(o=>({...o.dataset,text:o.value}))
}
const scene=p=>p.locator('#lab-canvas').evaluate(c=>c.__studioNavigationTest())
async function save(p){const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
async function upload(p,doc){await p.locator('#lab-file').setInputFiles({name:'navigation.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function play(p){
 await p.click('#lab-play')
 await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
}
async function move(p){
 const x=await p.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.x))
 await p.keyboard.down('KeyD')
 try{await p.waitForFunction(x=>Number(document.querySelector('#lab-player-motion').dataset.x)>x+.6,x)}
 finally{await p.keyboard.up('KeyD')}
}
try{
 const author=await newPage()
 await author.goto(pathToFileURL(resolve('dist/test-workspace.html')).href,{waitUntil:'domcontentloaded'})
 await author.waitForSelector('#ws:not([inert])');await studioPane(author,'world')
 // Four real authored obstacles via the existing Lab command and inspector.
 for(const z of [-4.5,-1.5,1.5,4.5]){
   await studioDrawer(author,'console');await author.fill('#lab-command-line','add block 0 '+z);await author.press('#lab-command-line','Enter')
   await author.fill('#lab-scale','3');await author.press('#lab-scale','Tab')
 }
 await author.getByText('Navegação e percepção',{exact:true}).click()
 await author.check('#lab-nav-enabled')
 const blocked=await route(author)
 assert.equal(blocked.blocked,'true');assert.equal(blocked.points,'6');assert.equal(blocked.staticSolids,'4')
 assert.ok(Number(blocked.distance)>20&&Number(blocked.direct)===16)
 assert.deepEqual(await scene(author),{objects:7,points:6,gl:0})
 await author.click('#lab-nav-observe');assert.equal(await author.locator('#lab-nav-observation').getAttribute('data-mode'),'idle')
 await author.screenshot({path:resolve(output,'01-authored-route.png')})
 await author.fill('#lab-nav-end-x','-4');await author.press('#lab-nav-end-x','Tab')
 assert.equal((await scene(author)).objects,0)
 const visible=await route(author);assert.equal(visible.blocked,'false')
 await author.click('#lab-nav-observe');assert.equal(await author.locator('#lab-nav-observation').getAttribute('data-mode'),'track')
 assert.deepEqual(JSON.parse(await author.locator('#lab-nav-observation').getAttribute('data-point')),{x:-4,z:0})
 await author.click('#lab-undo');assert.equal(await author.locator('#lab-nav-end-x').inputValue(),'8')
 assert.equal((await route(author)).blocked,'true')
 await studioControl(author,'#lab-reset','world');await author.click('#lab-reset');assert.equal((await scene(author)).objects,0);await route(author)
 const authored=await save(author)
 assert.equal(authored.entities.length,4);assert.ok(authored.entities.every(e=>e.kind==='block'&&e.solid&&e.scale===3))
 assert.equal(authored.navigation.version,1);assert.deepEqual(authored.navigation.end,{x:8,z:0})
 await upload(author,authored);assert.equal((await route(author)).points,'6')
 await play(author)
 await author.waitForFunction(()=>document.querySelector('#lab-player-navigation').dataset.state==='ready')
 assert.match(await author.locator('#lab-player-navigation').inputValue().catch(()=>author.locator('#lab-player-navigation').textContent()),/Rota 21\.90 m/)
 assert.deepEqual(await scene(author),{objects:7,points:6,gl:0})
 await move(author);await author.keyboard.press('KeyV');await author.screenshot({path:resolve(output,'02-play-route.png')})
 await author.keyboard.press('Escape');await (async()=>{if(await author.locator('#ws').count())await author.waitForSelector('#ws:not([data-play])');else await author.getByText('Modo de edição.').waitFor()})()
 assert.equal((await scene(author)).objects,0)
 assert.deepEqual(await save(author),authored)
 const [d]=await Promise.all([author.waitForEvent('download'),author.click('#lab-publish')])
 const html=resolve(output,'test-navigation-world.html');await d.saveAs(html)
 await author.close()
 const reopened=await newPage();await reopened.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded'})
 await reopened.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
 await reopened.waitForFunction(()=>document.querySelector('#lab-player-navigation').dataset.state==='ready')
 const embedded=await publishedSnapshot(reopened,authored)
 assert.deepEqual(await scene(reopened),{objects:7,points:6,gl:0})
 await move(reopened);await leaveStudioOrPublished(reopened)
 await publishedSnapshot(reopened,authored,embedded);assert.equal((await scene(reopened)).objects,0);await reopened.close()
 const authorAgain=await newPage();await authorAgain.goto(pathToFileURL(resolve('dist/test-workspace.html')).href,{waitUntil:'domcontentloaded'});await authorAgain.waitForSelector('#ws:not([inert])');await studioPane(authorAgain,'world')
 await upload(authorAgain,authored);assert.deepEqual(await save(authorAgain),authored)
 await studioControl(authorAgain,'#lab-nav-enabled','world')
 await authorAgain.uncheck('#lab-nav-enabled');assert.equal((await save(authorAgain)).navigation,undefined)
 await upload(authorAgain,authored);assert.equal((await route(authorAgain)).points,'6')
 await upload(authorAgain,{...authored,navigation:undefined});assert.equal(await authorAgain.locator('#lab-nav-enabled').isChecked(),false)
 assert.equal((await scene(authorAgain)).objects,0);await authorAgain.close()
 // Optional local release proof from the actual uninstrumented Studio build.
 let release=null
 if(process.env.STUDIO_NAV_RELEASE==='1'){
   const real=await newPage();await real.goto(pathToFileURL(resolve('dist/studio.html')).href,{waitUntil:'domcontentloaded'});await real.waitForSelector('#ws:not([inert])');await studioPane(real,'world')
   await upload(real,authored)
   const [rd]=await Promise.all([real.waitForEvent('download'),real.click('#lab-publish')])
   const file=resolve(output,'navigation-world-release.html');await rd.saveAs(file);await real.close()
   const p=await newPage();await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
   await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
   await p.waitForFunction(()=>document.querySelector('#lab-player-navigation').dataset.state==='ready')
   assert.equal(await p.locator('#lab-canvas').evaluate(c=>typeof c.__studioNavigationTest),'undefined')
   const releaseEmbedded=await publishedSnapshot(p,authored)
   await move(p);await p.keyboard.press('KeyV');await p.screenshot({path:resolve(output,'03-uninstrumented-play.png')})
   await leaveStudioOrPublished(p)
   await publishedSnapshot(p,authored,releaseEmbedded);release={file,bytes:(await readFile(file)).length,testHooks:false}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(output,'proof.json'),JSON.stringify({blocked,visible,authored,release,offline:true,errors,network},null,2))
 console.log('Actual Studio authored native Recast route/LOS/memory, history, overlay, Play and offline export PASS',blocked)
}finally{await browser.close()}
