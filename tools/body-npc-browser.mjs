import { chromium } from 'playwright-core'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const dir='dist/npc'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const issues=[]
async function open(file){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900},acceptDownloads:true})
  page.setDefaultTimeout(45000)
  page.on('pageerror',err=>{issues.push(err.message);console.error(err)})
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text())){
      issues.push(m.text());console.error(m.text().slice(0,600))
    }
  })
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  await page.goto(pathToFileURL(file).href)
  return page
}
async function download(page,selector,name){
  const [d]=await Promise.all([page.waitForEvent('download'),page.click(selector)])
  await d.saveAs(dir+'/'+name)
}
async function sample(page,t,player=false){
  return page.evaluate(({t,player})=>{
    const slider=document.querySelector(player?'#npc-phase':'#body-editor-phase')
    slider.value=String(t/13)
    slider.dispatchEvent(new Event('input',{bubbles:true}))
    const canvas=document.querySelector(player?'canvas':'#body-screen canvas')
    const url=canvas.toDataURL('image/jpeg',.92)
    return {t,status:document.querySelector(player?'#state':'#body-editor-support').textContent,
      bytes:url.length,width:canvas.width,height:canvas.height}
  },{t,player})
}
let page
try{
  page=await open('dist/studio.html')
  await page.waitForSelector('#ws:not([inert])')
  await page.screenshot({path:dir+'/start.png'})
  await page.locator('#ws-project-files button',{hasText:'NPC físico'}).click()
  await page.waitForSelector('#body-editor-play')
  await page.waitForFunction(()=>document.querySelector('#body-editor-phase')?.valueAsNumber>.01)
  await page.click('#body-editor-play')
  const doc=async()=>JSON.parse(await page.inputValue('#body-editor-json'))
  const initial=await doc()
  await writeFile(dir+'/npc.json',JSON.stringify(initial,null,2))
  await download(page,'#npc-export','NPC-fisico.html')
  const samples=[]
  for(const t of [0,.35,1.3,2.8,3.35,4.75,5,5.6,6.4,7.1,8,8.6,9.5,11,12.9]){
    const row=await sample(page,t)
    console.log(row.t,row.status,row.bytes)
    assert.ok(row.bytes>5000)
    samples.push(row)
    if([1.3,3.35,5.6,8.6].includes(t))await page.screenshot({path:dir+'/studio-'+t+'.png'})
  }
  await writeFile(dir+'/samples.json',JSON.stringify(samples,null,2))
  assert.match(samples[0].status,/Apoiado.*2 apoios/)
  assert.ok(samples.some(r=>/Queda.*100 N·s.*RAPIER/.test(r.status)))
  assert.ok(samples.some(r=>/Levantando|Retomando/.test(r.status)))
  assert.match(samples.at(-1).status,/2 apoios.*KCC/)
  await page.selectOption('#npc-terrain','steps')
  await sample(page,1.4)
  await page.screenshot({path:dir+'/steps.png'})
  await page.check('#npc-overlay')
  await page.screenshot({path:dir+'/contacts.png'})
  await sample(page,5.62)
  assert.match(await page.textContent('#npc-live'),/Ombro.*\nCotovelo|Cotovelo.*\nOmbro/)
  await page.screenshot({path:dir+'/reaction.png'})
  await page.uncheck('#npc-overlay')
  await page.selectOption('#npc-action','point')
  await page.selectOption('#body-editor-model','woman')
  assert.equal((await doc()).npc.model,'woman')
  assert.equal((await doc()).steps[1].action,'point')
  await page.click('#body-editor-undo')
  await page.click('#body-editor-undo')
  assert.equal((await doc()).npc.action,'route')
  await page.selectOption('#npc-terrain','slope')
  await sample(page,.4)
  await page.screenshot({path:dir+'/slope.png'})
  await page.selectOption('#npc-direction','right')
  await page.selectOption('#body-segment','neck_01')
  await page.fill('#body-mass','6')
  await page.click('#body-apply')
  const edited=await doc()
  assert.equal(edited.articulation.segments[1].mass,6)
  assert.equal(edited.npc.terrain,'slope')
  assert.equal(edited.npc.direction,'right')
  await page.click('#body-editor-undo')
  assert.equal((await doc()).articulation.segments[1].mass,initial.articulation.segments[1].mass)
  await page.click('#body-editor-redo')
  assert.deepEqual(await doc(),edited)
  await page.fill('#body-editor-key','corpo-piloto')
  await page.click('#body-editor-store')
  console.log(await page.textContent('#body-editor-status'))
  assert.match(await page.textContent('#body-editor-status'),/Salva no projeto/)
  const expected=await sample(page,3.2)
  await page.click('#body-editor-return')
  await download(page,'#lab-save','project.json')
  const world=JSON.parse(await readFile(dir+'/project.json','utf8'))
  assert.deepEqual(world.studioRecipes.items.find(x=>x.key==='corpo-piloto').data,edited)
  await page.close()
  page=await open('dist/studio.html')
  await page.waitForSelector('#ws:not([inert])')
  await page.setInputFiles('#lab-file',dir+'/project.json')
  await page.click('#ws-timeline')
  await page.locator('#ws-project-files button',{hasText:'corpo-piloto'}).click()
  await page.waitForSelector('#npc-terrain')
  assert.deepEqual(await doc(),edited)
  assert.deepEqual(await sample(page,3.2),expected)
  await download(page,'#npc-export','player.html')
  await page.close()
  page=await open(dir+'/player.html')
  await page.waitForSelector('#npc-phase')
  assert.equal(await page.locator('#ws').count(),0)
  assert.equal((await sample(page,3.2,true)).status,expected.status)
  await page.screenshot({path:dir+'/player.png'})
  await page.close()
  page=await open(dir+'/NPC-fisico.html')
  await page.waitForSelector('#npc-phase')
  for(const t of [3.35,5.6,8.6,12.9]){
    const exported=await sample(page,t,true)
    assert.equal(exported.status,samples.find(s=>s.t===t).status)
    assert.ok(exported.bytes>5000)
  }
  assert.deepEqual(issues,[])
  console.log('Offline roundtrip OK')
} catch(error){
  if(page&&!page.isClosed())await page.screenshot({path:dir+'/failure.png',timeout:10000}).catch(()=>{})
  throw error
} finally {await browser.close()}
