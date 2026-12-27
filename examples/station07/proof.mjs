// Use the public production Studio import, save, export and keyboard only.
// No runtime/lab test globals, injected Game authority or player teleport.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
const out=resolve(process.env.STATION_OUT??'dist/station07');await mkdir(out,{recursive:true})
const doc=JSON.parse(await readFile(new URL('./estacao07.json',import.meta.url),'utf8'))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:[
 '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],requests=[]
async function open(path){
 const page=await newNativeAudioPage(browser,{offline:true,acceptDownloads:true,viewport:{width:1280,height:800}})
 page.setDefaultTimeout(120000)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 await page.goto(pathToFileURL(resolve(path)).href,{waitUntil:'domcontentloaded'})
 return page
}
async function download(page,selector){
 const [file]=await Promise.all([page.waitForEvent('download'),page.click(selector)]);return file
}
const save=async page=>JSON.parse(await readFile(await (await download(page,'#lab-save')).path(),'utf8'))
async function load(page,world){
 await page.setInputFiles('#lab-file',{name:'estacao07.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(world))})
 await page.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.'||
  document.querySelector('#lab-status')?.hasAttribute('data-error'))
 const result=await page.textContent('#lab-status');assert.equal(result,'Mundo carregado.')
}
// Studio remaps asset IDs into current document's import namespace. Compare
// content bytes rather than assuming imported GLB labels are immutable.
function canonical(world){
 const {models={},...d}=structuredClone(world)
 d.entities=d.entities.map(e=>e.kind==='glb'?{...e,asset:models[e.asset]}:e)
 return JSON.stringify(d)
}
const motion=page=>page.locator('#lab-player-motion').evaluate(n=>({x:Number(n.dataset.x),z:Number(n.dataset.z),mode:n.dataset.mode}))
const interaction=page=>page.locator('#lab-player-interaction').evaluate(n=>({...n.dataset}))
const progress=(page,n)=>page.waitForFunction(n=>document.querySelector('#ops-runtime')?.textContent.includes(n+' / 3'),n,{polling:100})
const ready=page=>page.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden)
const target=(page,id)=>page.waitForFunction(id=>document.querySelector('#lab-player-interaction').dataset.target===String(id),id,{polling:100,timeout:20000})
const idle=page=>page.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.mode==='idle')
async function walk(page,key,axis,goal,greater){
 await page.keyboard.down(key)
 try{await page.waitForFunction(({axis,goal,greater})=>{
  const n=Number(document.querySelector('#lab-player-motion').dataset[axis]);return greater?n>=goal:n<=goal
 },{axis,goal,greater},{polling:30,timeout:25000})}finally{await page.keyboard.up(key)}
 await idle(page)
}
async function stage(page,label){
 await page.locator('#lab-canvas').screenshot({path:join(out,label+'.png')})
 return {label,position:await motion(page),interaction:await interaction(page),objective:await page.textContent('#ops-runtime')}
}
async function play(page,label){
 await ready(page);await progress(page,0);await page.locator('#lab-canvas').focus()
 const stages=[]
 await target(page,1);stages.push(await stage(page,label+'-01-suporte'))
 await page.keyboard.down('KeyE');await page.keyboard.down('KeyE');await progress(page,1);await page.keyboard.up('KeyE')
 assert.equal(Number((await interaction(page)).committed),1)
 stages.push(await stage(page,label+'-02-suprimento'))
 // Cargo is deliberately offset from lane center, pushes through native
 // Rapier; briefly approach to its right then face the actual transmitter.
 await walk(page,'KeyD','x',.8,true)
 await walk(page,'KeyW','z',5.9,false)
 await target(page,2);await page.keyboard.press('KeyE');await progress(page,2)
 const switchReceipt=await interaction(page);assert.equal(Number(switchReceipt.committed),2);assert.equal(switchReceipt.checkpoints,'2')
 stages.push(await stage(page,label+'-03-radio'))
 // Step around the solid checkpoint, then follow the central lane to the
 // visible extraction circle. Actual keyboard and KCC, never setting state.
 await walk(page,'KeyD','x',1.6,true)
 await walk(page,'KeyW','z',-7.1,false)
 await walk(page,'KeyA','x',.65,false)
 await progress(page,3)
 assert.match(await page.locator('#ops-runtime').textContent(),/Objetivos concluídos/)
 stages.push(await stage(page,label+'-04-extracao'))
 return stages
}
try{
 const page=await open(process.env.STATION_STUDIO_HTML??'dist/studio.html')
 await page.waitForSelector('#ws:not([inert])')
 assert.equal(await page.locator('#lab-panel canvas').count(),1)
 await load(page,doc)
 const first=await save(page);assert.equal(canonical(first),canonical(doc))
 await load(page,first);const reopened=await save(page);assert.equal(canonical(reopened),canonical(doc))
 await writeFile(join(out,'Estacao-07-projeto.json'),JSON.stringify(reopened,null,2)+'\n')
 await page.screenshot({path:join(out,'studio-projeto.png')})
 const editorFile=join(out,'Estacao-07.html');await (await download(page,'#lab-publish')).saveAs(editorFile)
 await page.click('#lab-play');const studio=await play(page,'studio')
 await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')
 assert.equal(canonical(await save(page)),canonical(doc),'Play must never write simulated state into authored JSON')
 await page.close()
 const exported=await open(editorFile)
 assert.equal(await exported.evaluate(()=>typeof window.lab),'undefined')
 assert.equal(canonical(await exported.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))),canonical(doc))
 const html=await play(exported,'export')
 await exported.keyboard.press('Escape');await exported.getByText('Modo de edição.').waitFor()
 assert.equal(canonical(await save(exported)),canonical(doc))
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'proof.json'),JSON.stringify({studio,html,errors,requests,source:'Production Studio UI and exported offline HTML, native keyboard.'},null,2))
 console.log('PASS Station 07: actual Studio import/save/reopen/export, native E/push/checkpoint/reach, offline HTML and document unchanged')
}finally{await browser.close()}
