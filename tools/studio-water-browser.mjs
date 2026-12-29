import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { blank, defaultBasin } from '../studio/world.js'

const out=resolve(process.env.STUDIO_WATER_OUTPUT||'dist/studio-water-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function page(){
  const p=await browser.newPage({offline:true,viewport:{width:960,height:600},acceptDownloads:true})
  p.setDefaultTimeout(90000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  return p
}
async function state(p){return p.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest())}
async function capture(p,name){
 const frame=await p.locator('#lab-canvas').evaluate(c=>c.__atmosphereProof.capture())
 assert.equal(frame.glError,0,name);assert.deepEqual(frame.before,frame.after)
 await writeFile(resolve(out,name+'.png'),Buffer.from(frame.png.split(',')[1],'base64'))
 return state(p)
}
async function upload(p,doc){
 await p.locator('#lab-file').setInputFiles({name:'pool.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
async function save(p){const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const source={...blank(),movementProfile:'explore',entities:[{id:1,kind:'block',x:2,z:1,y:.25,yaw:0,scale:1,solid:true,dynamic:false},{id:2,kind:'ball',x:-2,z:1,y:0,yaw:0,scale:1,solid:true}]}
try{
 const author=await page()
 await author.goto(pathToFileURL(resolve(process.env.STUDIO_HTML||'dist/test-workspace.html')).href,{waitUntil:'domcontentloaded'})
 await author.waitForSelector('#ws:not([inert])');await studioPane(author,'world')
 await upload(author,source)
 await author.locator('summary').filter({hasText:'Ambiente e iluminação'}).click()
 await author.selectOption('#lab-env-mode','outdoor')
 await author.selectOption('#lab-env-weather','storm')
 await author.locator('#lab-water-enabled').check()
 await author.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().water?.reflection===1)
 const storm=await capture(author,'01-author-storm')
 assert.ok(storm.water);assert.equal(storm.water.geometry,289);assert.equal(storm.water.clock,0)
 assert.ok(storm.swell>1.36);assert.equal(storm.water.swell,storm.swell);assert.equal(storm.water.reflection,1)
 await studioControl(author,'#lab-step','world');await author.click('#lab-step')
 const advanced=await capture(author,'02-fixed-step')
 assert.ok(advanced.water.clock>0);assert.equal(advanced.water.swell,advanced.swell)
 assert.ok(advanced.time>storm.time)
 await studioControl(author,'#lab-reset','world');await author.click('#lab-reset')
 const reset=await capture(author,'03-reset')
 assert.equal(reset.water.clock,0);assert.equal(reset.water.pulses,0);assert.equal(reset.time,storm.time)
 await author.click('#lab-undo')
 await author.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().water===null)
 await author.click('#lab-redo')
 await author.waitForFunction(()=>!!document.querySelector('#lab-canvas').__studioEnvironmentTest().water)
 await author.selectOption('#lab-env-weather','clear')
 const clear=await capture(author,'04-author-clear')
 assert.equal(clear.water.swell,1);assert.equal(clear.swell,1);assert.equal(clear.water.reflection,1)
 const authored=await save(author)
 assert.deepEqual(authored.water,defaultBasin);assert.deepEqual(authored.entities,source.entities)
 await upload(author,authored)
 assert.deepEqual(await save(author),authored)
 const [download]=await Promise.all([author.waitForEvent('download'),author.click('#lab-publish')])
 const html=resolve(out,'Bacia-raso-Studio.html');await download.saveAs(html);await author.close()
 const play=await page()
 await play.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded'})
 await play.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
 const embedded=await publishedSnapshot(play,authored)
 const motion=()=>play.locator('#lab-player-motion').evaluate(o=>({...o.dataset,text:o.value}))
 await play.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.waterDepth!==undefined)
 assert.equal(Number((await motion()).waterDepth),0)
 await play.keyboard.down('KeyW')
 try{
  await play.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.waterDepth)>.15&&document.querySelector('#lab-canvas').__studioEnvironmentTest().water.pulses>0)
  const wet=await capture(play,'05-wade-ripples');assert.ok(wet.water.pulses>0);assert.equal(wet.water.swell,wet.swell)
 }finally{await play.keyboard.up('KeyW')}
 const inWater=await motion();assert.ok(Number(inWater.waterDepth)>.1)
 await play.keyboard.press('KeyV');const third=await capture(play,'06-wade-third-person');assert.ok(third.water)
 await leaveStudioOrPublished(play)
 await publishedSnapshot(play,authored,embedded);await play.close()
 const authorAgain=await page();await authorAgain.goto(pathToFileURL(resolve(process.env.STUDIO_HTML||'dist/test-workspace.html')).href,{waitUntil:'domcontentloaded'});await authorAgain.waitForSelector('#ws:not([inert])');await studioPane(authorAgain,'world')
 await upload(authorAgain,authored);assert.deepEqual(await save(authorAgain),authored)
 await upload(authorAgain,source);const restored=await capture(authorAgain,'07-legacy-dry');assert.equal(restored.water,null);assert.equal(restored.outdoor,false)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(out,'proof.json'),JSON.stringify({storm,advanced,reset,clear,inWater,third,restored,offline:true,errors,network},null,2))
 console.log('Native Studio shallow water: real reflection, climate/wave clock, wade/ripples, restore, offline export PASS')
}finally{await browser.close()}
