import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {blank} from '../studio/world.js'

const html=resolve(process.env.STUDIO_HTML||'dist/test-workspace.html')
const out=resolve(process.env.STUDIO_ENV_OUTPUT||'dist/procedural-terrain-studio-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function pageFor(file){
  const p=await browser.newPage({offline:true,viewport:{width:1000,height:650},acceptDownloads:true})
  p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  p.on('console',m=>{if(/GL_INVALID|WebGL.*error/i.test(m.text()))errors.push(m.text().slice(0,500))})
  await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
  return p
}
async function save(p){
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')])
  return JSON.parse(await readFile(await d.path(),'utf8'))
}
async function capture(p,name){
  const result=await p.locator('#lab-canvas').evaluate(c=>c.__atmosphereProof.capture())
  assert.equal(result.glError,0);assert.deepEqual(result.before,result.after)
  await writeFile(resolve(out,name+'.png'),Buffer.from(result.png.split(',')[1],'base64'))
  return p.locator('#lab-canvas').evaluate(c=>c.__studioEnvironmentTest())
}
try{
  const p=await pageFor(html)
  const world=p.locator('#ws-world');if(await world.isVisible())await world.click()
  const source={...blank(),seed:173,amplitude:2,relief:'hills'}
  await p.locator('#lab-file').setInputFiles({name:'terrain-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
  const section=p.locator('summary').filter({hasText:'Ambiente e iluminação'})
  if(await section.count()&&!(await p.locator('#lab-env-mode').isVisible()))await section.click()
  await p.selectOption('#lab-env-mode','outdoor');await p.selectOption('#lab-env-weather','clear')
  // Original and mapped photo-based modes remain separate from the generated
  // mineral material. Their preference remains in the authored document
  // when switching surface, but is disabled and has no effect in procedural.
  await p.selectOption('#lab-env-surface','forest')
  await p.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().surface==='forest')
  const original=await capture(p,'studio-photo-original');assert.equal(original.procedural,null);assert.equal(original.mappedNormal,false)
  const savedOriginal=await save(p);assert.equal(savedOriginal.environment.surfaceFinish,'legacy')
  await p.selectOption('#lab-env-surfaceFinish','mapped')
  await p.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().mappedRoughness)
  const mapped=await capture(p,'studio-photo-mapped');assert.equal(mapped.procedural,null);assert.equal(mapped.mappedNormal,true)
  const savedMapped=await save(p);assert.equal(savedMapped.environment.surfaceFinish,'mapped')
  for(const [label,doc] of [['original',savedOriginal],['mapped',savedMapped]]){
    await p.locator('#lab-file').setInputFiles({name:label+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
    await p.getByText('Mundo carregado.',{exact:true}).waitFor()
    assert.deepEqual(await save(p),doc)
    const [download]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')])
    const destination=resolve(out,'Photo-'+label+'.html');await download.saveAs(destination)
    const player=await pageFor(destination)
    await player.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
    await player.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.tick!==undefined)
    const embedded=await publishedSnapshot(player,doc)
    const receipt=await capture(player,'studio-photo-'+label+'-export')
    assert.equal(receipt.procedural,null);assert.equal(receipt.mappedNormal,label==='mapped')
    await leaveStudioOrPublished(player);await publishedSnapshot(player,doc,embedded)
    await player.close()
  }
  await p.selectOption('#lab-env-surface','procedural')
  assert.equal(await p.locator('#lab-env-surfaceFinish').isDisabled(),true)
  await p.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().procedural?.maps===9)
  const clear=await capture(p,'studio-procedural-clear');assert.equal(clear.procedural.wetness,0);assert.equal(clear.mappedRoughness,false)
  await p.selectOption('#lab-env-weather','rain');await p.locator('#lab-env-hdr').check()
  const wet=await capture(p,'studio-procedural-rain');assert.ok(wet.procedural.wetness>0);assert.equal(wet.hdr,true)
  const authored=await save(p);assert.equal(authored.environment.surface,'procedural');assert.equal(authored.environment.surfaceFinish,'mapped')
  await p.locator('#lab-file').setInputFiles({name:'saved-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(authored))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
  assert.equal(await p.inputValue('#lab-env-surface'),'procedural');assert.deepEqual(await save(p),authored)
  // The exported player uses the authored document, not a query switch.
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')])
  const destination=resolve(out,'Procedural-Studio.html');await d.saveAs(destination);await p.close()
  const play=await pageFor(destination)
  await play.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
  await play.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.tick!==undefined)
  const embedded=await publishedSnapshot(play,authored)
  const exported=await capture(play,'studio-procedural-export');assert.equal(exported.procedural.maps,9)
  const start=await play.locator('#lab-player-motion').evaluate(o=>Number(o.dataset.x))
  await play.keyboard.down('KeyD')
  try{await play.waitForFunction(x=>Number(document.querySelector('#lab-player-motion').dataset.x)>x+.35,start)}
  finally{await play.keyboard.up('KeyD')}
  await leaveStudioOrPublished(play)
  await publishedSnapshot(play,authored,embedded);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(resolve(out,'proof.json'),JSON.stringify({original,mapped,clear,wet,exported,authored:authored.environment,offline:true},null,2))
  console.log('Procedural terrain Studio actual authoring/save/reopen/offline export/play PASS')
}finally{await browser.close()}
