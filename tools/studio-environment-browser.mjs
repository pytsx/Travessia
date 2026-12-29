import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { blank } from '../studio/world.js'
const out=resolve(process.env.STUDIO_ENV_OUTPUT||'dist/studio-environment-proof')
await mkdir(out,{recursive:true})
const html=resolve(process.env.STUDIO_HTML||'dist/test-workspace.html')
const source=process.env.STUDIO_ENV_WORLD?JSON.parse(await readFile(process.env.STUDIO_ENV_WORLD,'utf8')):{
  ...blank(),relief:'hills',seed:173,amplitude:2,
  entities:[{id:1,kind:'block',x:0,z:4,y:0,yaw:0,scale:1,solid:true,dynamic:true},{id:2,kind:'target',x:3,z:-7,y:0,yaw:0,scale:1,solid:true},{id:3,kind:'block',x:7,z:-18,y:0,yaw:10,scale:3,solid:true}]
}
delete source.environment
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function attach(){
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:800},acceptDownloads:true})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|WebGL.*error/i.test(m.text()))errors.push(m.text().slice(0,500))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  return page
}
async function upload(page,doc){
  await page.locator('#lab-file').setInputFiles({name:'world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await page.getByText('Mundo carregado.',{exact:true}).waitFor()
}
function comparable(doc){
  const {models={},entities,...rest}=doc
  return {...rest,entities:entities.map(e=>({...e,...(e.asset?{asset:models[e.asset]}:{})}))}
}
async function save(page){
  const [d]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
  return JSON.parse(await readFile(await d.path(),'utf8'))
}
async function capture(page,name){
  const frame=await page.locator('#lab-canvas').evaluate(c=>c.__atmosphereProof.capture())
  assert.equal(frame.glError,0,name+' GL error')
  assert.deepEqual(frame.before,frame.after,name+' atmosphere state restored after draw')
  await writeFile(resolve(out,name+'.png'),Buffer.from(frame.png.split(',')[1],'base64'))
  return {fog:frame.before,optical:frame.optical,environment:await page.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest())}
}
try{
  const page=await attach()
  await page.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#ws:not([inert])');await studioPane(page,'world')
  await upload(page,source)
  await page.locator('summary').filter({hasText:'Ambiente e iluminação'}).click()
  const baseline=await capture(page,'01-lab')
  await page.selectOption('#lab-env-mode','outdoor')
  await page.selectOption('#lab-env-weather','clear')
  const clear=await capture(page,'02-outdoor-clear')
  assert.ok(clear.fog.density>0)
  assert.deepEqual([clear.environment.outdoor,clear.environment.sky,clear.environment.material,clear.environment.rain,clear.environment.hdr],[true,true,'MeshStandardMaterial',false,false])
  assert.ok(clear.optical.shape[0]>0)
  await page.selectOption('#lab-env-surface','forest')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().surface==='forest')
  const forest=await capture(page,'02b-outdoor-forest')
  assert.equal(forest.environment.texture,true)
  await page.locator('#lab-env-surfaceScale').fill('3')
  await page.locator('#lab-env-surfaceScale').press('Tab')
  await page.locator('#lab-env-surfaceBump').fill('0.11')
  await page.locator('#lab-env-surfaceBump').press('Tab')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().bump===.11)
  await page.selectOption('#lab-env-surface','rocky')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().surface==='rocky')
  const rocky=await capture(page,'02c-outdoor-rocky')
  assert.equal(rocky.environment.texture,true)
  await page.selectOption('#lab-env-surface','forest')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().surface==='forest')
  await page.selectOption('#lab-env-weather','fog')
  const fog=await capture(page,'03-outdoor-fog')
  assert.ok(fog.fog.density>clear.fog.density*2)
  await page.click('#lab-undo')
  assert.equal(await page.inputValue('#lab-env-weather'),'clear')
  await page.click('#lab-redo')
  assert.equal(await page.inputValue('#lab-env-weather'),'fog')
  await page.selectOption('#lab-env-weather','rain')
  await page.locator('#lab-env-hdr').check()
  const rain=await capture(page,'04-outdoor-rain-hdr')
  assert.ok(rain.fog.density>clear.fog.density)
  assert.equal(rain.environment.rain,true)
  assert.equal(rain.environment.hdr,true)
  await studioControl(page,'#lab-step','world');await page.click('#lab-step')
  const advanced=await capture(page,'04b-climate-step')
  assert.ok(advanced.environment.time>rain.environment.time)
  await studioControl(page,'#lab-reset','world');await page.click('#lab-reset')
  const reset=await capture(page,'04c-climate-reset')
  assert.equal(reset.environment.time,rain.environment.time)

  const authored=await save(page)
  assert.equal(authored.environment.mode,'outdoor')
  assert.equal(authored.environment.hdr,true)
  assert.equal(authored.environment.weather,'rain')
  assert.equal(authored.environment.surface,'forest')
  assert.equal(authored.environment.surfaceScale,3)
  assert.equal(authored.environment.surfaceBump,.11)
  await upload(page,authored)
  assert.equal(await page.inputValue('#lab-env-mode'),'outdoor')
  assert.equal(await page.inputValue('#lab-env-weather'),'rain')
  assert.equal(await page.locator('#lab-env-hdr').isChecked(),true)
  const reopened=await save(page)
  assert.deepEqual(comparable(reopened),comparable(authored))
  const [exported]=await Promise.all([page.waitForEvent('download'),page.click('#lab-publish')])
  const exportPath=resolve(out,'Outdoor-Studio.html');await exported.saveAs(exportPath)
  await page.close()
  const play=await attach()
  await play.goto(pathToFileURL(exportPath).href,{waitUntil:'domcontentloaded'})
  await play.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
  await play.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.tick!==undefined)
  const embedded=await publishedSnapshot(play,reopened)
  const firstPerson=await capture(play,'05-export-play')
  assert.ok(firstPerson.fog.density>0)
  assert.equal(firstPerson.environment.hdr,true)
  assert.equal(firstPerson.environment.outdoor,true)
  assert.equal(firstPerson.environment.texture,true)
  assert.equal(firstPerson.environment.bump,.11)
  const startX=await play.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.x))
  await play.keyboard.down('KeyD')
  try{await play.waitForFunction(x=>Number(document.querySelector('#lab-player-motion').dataset.x)>x+.35,startX)}
  finally{await play.keyboard.up('KeyD')}
  await leaveStudioOrPublished(play)
  await publishedSnapshot(play,reopened,embedded);await play.close()
  const authorAgain=await attach();await authorAgain.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded'});await authorAgain.waitForSelector('#ws:not([inert])');await studioPane(authorAgain,'world')
  await upload(authorAgain,reopened);assert.deepEqual(comparable(await save(authorAgain)),comparable(reopened))
  await upload(authorAgain,source)
  assert.equal(await authorAgain.inputValue('#lab-env-mode'),'lab')
  const restored=await capture(authorAgain,'06-legacy-restored')
  assert.equal(restored.fog.density,null)
  assert.deepEqual([restored.environment.outdoor,restored.environment.sky,restored.environment.material,restored.environment.rain,restored.environment.hdr],[false,false,'ShaderMaterial',false,false])
  assert.deepEqual(errors,[])
  assert.deepEqual(network,[])
  await writeFile(resolve(out,'proof.json'),JSON.stringify({baseline,clear,forest,rocky,fog,rain,advanced,reset,firstPerson,restored,authored:authored.environment,offline:true,errors,network},null,2))
  console.log('Studio native environment authoring → undo/redo → reopen → offline export/play PASS')
}finally{await browser.close()}
