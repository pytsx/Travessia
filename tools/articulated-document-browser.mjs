import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {traceFramebuffers,framebufferCheckpoint} from '../studio/workspace/framebuffer-trace.mjs'

const dir='dist/articulated'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}})
  page.setDefaultTimeout(120000)
  await traceFramebuffers(page,'body-document')
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  await page.goto(pathToFileURL('dist/studio.html').href)
  await page.waitForSelector('#ws:not([inert])')
  await page.click('#ws-timeline')
  // The canvas-first workspace starts with the project panel collapsed.
  if(!await page.locator('#ws-left').isVisible())await page.click('#ws-show-left')
  await page.locator('#ws-project-files button',{hasText:'Corpo inteiro'}).click()
  await page.waitForSelector('#ws[data-document=body] #body-timeline .hs-clip')
  const doc=async()=>JSON.parse(await page.inputValue('#body-editor-json'))
  await page.selectOption('#body-editor-preset','recovery')
  console.log(await page.textContent('#body-editor-status'))
  const before=await doc()
  assert.equal(before.articulation.version,1)
  assert.ok(before.stand && before.articulation.recovery)
  assert.ok(await page.isDisabled('#body-editor-store'))
  await page.selectOption('#body-segment','neck_01')
  await page.fill('#body-mass','6')
  await page.click('#body-apply')
  const edited=await doc()
  assert.equal(edited.articulation.segments[1].mass,6)
  await page.click('#body-editor-undo')
  assert.deepEqual(await doc(),before)
  await page.click('#body-editor-redo')
  assert.deepEqual(await doc(),edited)
  await page.fill('#body-min','2')
  await page.click('#body-apply')
  assert.match(await page.textContent('#body-editor-status'),/joint/)
  assert.deepEqual(await doc(),edited)
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#body-editor-save')])
  let text=''
  for await(const chunk of await download.createReadStream())text+=chunk.toString()
  assert.deepEqual(JSON.parse(text),edited)
  await writeFile(dir+'/document.json',text)
  await page.selectOption('#body-editor-preset','posture')
  assert.equal((await doc()).articulation,undefined)
  assert.ok(await page.isEnabled('#body-editor-store'))
  await page.setInputFiles('#body-editor-file',dir+'/document.json')
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#body-editor-json').value).articulation)
  assert.deepEqual(await doc(),edited)
  await page.selectOption('#body-editor-preset','recovery')
  const samples=[]
  for(const t of [2.7,3.8,4.6]){
    await page.locator('#body-editor-phase').evaluate((el,t)=>{
      el.value=String(t/12)
      el.dispatchEvent(new Event('input',{bubbles:true}))
    },t)
    const label=await page.textContent('#body-editor-support')
    samples.push({t,label})
    console.log(t,label)
    if(t===3.8)await page.screenshot({path:dir+'/document.jpg',quality:90,type:'jpeg'})
  }
  assert.match(samples[0].label,/Repouso.*contatos/)
  assert.match(samples[1].label,/Levantando/)
  assert.match(samples[2].label,/Apoiado/)
  await framebufferCheckpoint(page,'recovery')
  const preset='#body-editor-preset',version='#body-editor-version',phase='#body-editor-phase'
  const seek=value=>page.locator(phase).evaluate((el,t)=>{
    el.value=String(t)
    el.dispatchEvent(new Event('input',{bubbles:true}))
  },value)
  await page.selectOption(preset,'social')
  await page.click('#body-editor-a')
  await seek(.68)
  const at=await page.inputValue(phase)
  await page.selectOption(version,'observed')
  assert.equal((await doc()).style,'observed')
  assert.equal(await page.inputValue(phase),at)
  await page.screenshot({path:dir+'/social-tab.jpg',quality:90,type:'jpeg'})
  await page.click('#body-editor-b')
  assert.equal((await doc()).style,undefined)
  await page.click('#body-editor-b')
  assert.equal((await doc()).style,'observed')
  await page.selectOption('#body-editor-model','woman')
  await seek(.36)
  assert.match(await page.textContent('#body-editor-support'),/Apoiado.*2 contatos/)
  await page.selectOption('#body-editor-model','man')
  for(const name of ['load','sport','posture','balance','force','impulse','recovery']){
    await page.selectOption(preset,name)
    assert.equal((await doc()).style,undefined)
    await page.selectOption(version,'observed')
    assert.equal((await doc()).style,'observed')
    await seek(name==='recovery'?1.4/12:.33)
    console.log(name,await page.textContent('#body-editor-support'))
  }
  for(const [t,re] of [[1.4,/Queda/],[4.42,/Repouso/],[5.2,/Levantando/],[7.8,/Apoiado/]]){
    await seek(t/12)
    assert.match(await page.textContent('#body-editor-support'),re)
  }
  await framebufferCheckpoint(page,'motion-study')
  await page.close()
  assert.deepEqual(errors,[])
}finally{await browser.close()}
