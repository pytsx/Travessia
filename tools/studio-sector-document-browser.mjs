import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
const release=process.env.STUDIO_SECTOR_RELEASE==='1'||!existsSync('dist/test-workspace.html')
const output=resolve('dist/studio-sector-document-proof');await mkdir(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function page(file){const p=await browser.newPage({offline:true,viewport:{width:1024,height:680},acceptDownloads:true});p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p}
const save=async p=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const load=async(p,doc)=>{await p.locator('#lab-file').setInputFiles({name:'sector.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function route(p){await p.click('#lab-nav-calculate');await p.waitForFunction(()=>document.querySelector('#lab-nav-result').dataset.state==='ready');return p.locator('#lab-nav-result').evaluate(o=>({...o.dataset,text:o.value}))}
async function walk(p){
 await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)===7)
 await p.keyboard.down('KeyW')
 try{
   await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<2.05)
   const before=await p.locator('#lab-player-motion').evaluate(o=>({z:Number(o.dataset.z),tick:Number(o.dataset.tick)}))
   await p.waitForFunction(t=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=t+45,before.tick)
   const wall=await p.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.z));assert.ok(wall>1.75&&Math.abs(before.z-wall)<.3,`real authored collider stops native player (${before.z} → ${wall})`)
 }finally{await p.keyboard.up('KeyW')}
 await p.keyboard.down('KeyD')
 try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.x)>3.2)}finally{await p.keyboard.up('KeyD')}
 await p.keyboard.down('ShiftLeft');await p.keyboard.down('KeyW')
 try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<-2,{},{timeout:120000})}finally{await p.keyboard.up('KeyW');await p.keyboard.up('ShiftLeft')}
 const pose=await p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}));assert.ok(Number(pose.z)<-2)
 assert.match(await p.locator('#lab-player-position').evaluate(o=>o.value),/setores residentes/)
 await p.keyboard.down('KeyS')
 try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)>2)}finally{await p.keyboard.up('KeyS')}
 const returned=await p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}));assert.ok(Number(returned.z)>2)
 return {pose,returned}
}
try{
 let p=await page(release?'dist/studio.html':'dist/test-workspace.html');await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world')
 await p.selectOption('#lab-world-size','256');await p.waitForFunction(()=>/colisores de terreno/.test(document.querySelector('#lab-world-sectors').value))
 assert.equal(await p.locator('[data-add=ball]').isDisabled(),false)
 for(const [x,z]of [[0,0],[100,80]]){await studioDrawer(p,'console');await p.fill('#lab-command-line',`add block ${x} ${z}`);await p.press('#lab-command-line','Enter');await p.fill('#lab-scale','3');await p.press('#lab-scale','Tab')}
 await p.getByText('Navegação e percepção',{exact:true}).click();await p.check('#lab-nav-enabled')
 for(const [id,v]of Object.entries({'start-x':-108,'start-z':-100,'end-x':105,'end-z':101})){await p.fill('#lab-nav-'+id,String(v));await p.press('#lab-nav-'+id,'Tab')}
 const result=await route(p);assert.ok(Number(result.distance)>280);assert.equal(result.staticSolids,'2')
 const authored=await save(p);assert.equal(authored.worldSize,256);assert.equal(authored.entities[1].x,100);assert.ok(authored.entities.every(e=>e.scale===3&&e.solid))
 await load(p,authored);assert.ok(Number((await route(p)).distance)>280)
 await p.screenshot({path:resolve(output,'01-author.png')})
 // Real default Play and movement, crossing the central 64m native seam.
 await p.click('#lab-play');await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();const first=await walk(p)
 await p.keyboard.press('KeyV');await p.screenshot({path:resolve(output,'02-play.png')});await p.keyboard.press('Escape');await (async()=>{if(await p.locator('#ws').count())await p.waitForSelector('#ws:not([data-play])');else await p.getByText('Modo de edição.').waitFor()})();assert.deepEqual(await save(p),authored)
 const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const html=resolve(output,'sector-world-release.html');await d.saveAs(html);await p.close()
 p=await page(html);await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();const embedded=await publishedSnapshot(p,authored);const reopened=await walk(p)
 assert.equal(await p.locator('#lab-canvas').evaluate(c=>typeof c.__studioNavigationTest),release?'undefined':'function')
 await leaveStudioOrPublished(p);await publishedSnapshot(p,authored,embedded);await p.close()
 p=await page(release?'dist/studio.html':'dist/test-workspace.html');await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world');await load(p,authored);assert.deepEqual(await save(p),authored)
 // Loading an old document must remove the optional sector profile.
 const old={...authored,worldSize:undefined,navigation:undefined,entities:[]};await load(p,old);assert.equal(await p.locator('#lab-world-size').inputValue(),'64');assert.equal((await save(p)).worldSize,undefined)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(output,'proof.json'),JSON.stringify({authored,result,first,reopened,errors,network,offline:true,release},null,2));console.log('Actual 256m Studio author/save/reopen/Play/native seam/export PASS',result,first,reopened)
}finally{await browser.close()}
