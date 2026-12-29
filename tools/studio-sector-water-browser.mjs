import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
const release=process.env.STUDIO_SECTOR_RELEASE!=='0',out=resolve('dist/studio-sector-water-proof');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function page(file){const p=await browser.newPage({offline:true,viewport:{width:960,height:600},acceptDownloads:true});p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p}
async function save(p){const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
async function upload(p,doc){await p.locator('#lab-file').setInputFiles({name:'water.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function wade(p,label){
 await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
 const motion=()=>p.locator('#lab-player-motion').evaluate(o=>({...o.dataset,text:o.value}))
 await p.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.waterDepth!==undefined)
 const start=await motion();assert.equal(Number(start.waterDepth),0)
 await p.keyboard.down('KeyW');let wet,crossed
 try{
  await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.waterDepth)>.15)
  wet=await motion();assert.ok(Number(wet.z)>0)
  await p.waitForFunction(()=>{const s=document.querySelector('#lab-player-motion').dataset;return Number(s.z)<-0.4&&Number(s.waterDepth)>.15})
  crossed=await motion();assert.ok(Number(crossed.z)<0&&Number(crossed.waterDepth)>.15)
 }finally{await p.keyboard.up('KeyW')}
 await p.keyboard.press('KeyV');await p.screenshot({path:resolve(out,label+'.png')})
 if(!release){const state=await p.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest());assert.equal(state.water.reflection,1);assert.ok(state.water.pulses>0);assert.equal(state.water.swell,state.swell)}
 // Return across the same native seam using ordinary input.
 await p.keyboard.down('KeyS');try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)>.6)}finally{await p.keyboard.up('KeyS')}
 const returned=await motion();assert.ok(Number(returned.z)>0)
 assert.match(await p.locator('#lab-player-position').evaluate(o=>o.value),/setores residentes/)
 await leaveStudioOrPublished(p);return {start,wet,crossed,returned}
}
try{
 let p=await page(release?'dist/studio.html':'dist/test-workspace.html');await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world')
 await p.selectOption('#lab-world-size','256');await p.getByText('Ambiente e iluminação',{exact:true}).click();await p.selectOption('#lab-env-mode','outdoor');await p.selectOption('#lab-env-weather','clear');await p.check('#lab-water-enabled')
 await p.fill('#lab-water-z','0');await p.press('#lab-water-z','Tab')
 await p.fill('#lab-water-x','64');await p.press('#lab-water-x','Tab');const far=await save(p);assert.equal(far.water.x,64)
 await p.fill('#lab-water-x','0');await p.press('#lab-water-x','Tab')
 await p.selectOption('#lab-movement-profile','explore');const authored=await save(p);assert.equal(authored.worldSize,256);assert.equal(authored.water.z,0);assert.equal(authored.water.x,0)
 await upload(p,authored);assert.deepEqual(await save(p),authored);await p.screenshot({path:resolve(out,'01-author.png')})
 await p.click('#lab-play');const played=await wade(p,'02-play-seam');assert.deepEqual(await save(p),authored)
 const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const html=resolve(out,'sector-water-world.html');await d.saveAs(html);await p.close()
 p=await page(html);const embedded=await publishedSnapshot(p,authored);const exported=await wade(p,'03-export-seam');await publishedSnapshot(p,authored,embedded)
 assert.equal(await p.locator('#lab-canvas').evaluate(c=>typeof c.__studioEnvironmentTest),release?'undefined':'function')
 await p.close();p=await page(release?'dist/studio.html':'dist/test-workspace.html');await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world');await upload(p,authored);assert.deepEqual(await save(p),authored)
 const legacy={...authored,worldSize:undefined};await upload(p,legacy);assert.equal((await save(p)).worldSize,undefined);assert.deepEqual((await save(p)).water,authored.water)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(out,'proof.json'),JSON.stringify({authored,far,played,exported,release,errors,network},null,2));console.log('Native Studio 256m basin author/play/real seam/return/export/legacy PASS',played,exported)
}finally{await browser.close()}
