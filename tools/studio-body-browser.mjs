import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {previewRecipe} from '../studio/body-preview.js'
import {openStudioWorkspace,studioControl} from './studio-workspace-test.mjs'
import {nativeBodyStageProbe} from './studio-native-stage-test.mjs'

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const dir='dist/body-proof'
await mkdir(dir,{recursive:true})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width:1350,height:840},offline:true,acceptDownloads:true})
  page.setDefaultTimeout(90000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID/.test(m.text()))errors.push(m.text().slice(0,240))})
  await openStudioWorkspace(page)
  await page.locator('#ws-project-files button',{hasText:'Corpo inteiro'}).click()
  const screen=page.locator('#body-screen canvas')
  const field=id=>page.locator('#body-editor-'+id)
  await page.waitForFunction(()=>document.querySelector('#body-screen canvas')?.__studioChannelProof)
  const read=()=>screen.evaluate(c=>c.__studioChannelProof)
  await page.selectOption('#body-editor-preset','load')
  const json=await studioControl(page,'#body-editor-json')
  const recipe=async()=>JSON.parse(await json.inputValue())
  const seek=async t=>{const d=previewRecipe(await recipe()).recipe.duration;await field('phase').fill(String(Math.round(t/d*10000)/10000));await page.waitForFunction(t=>Math.abs(document.querySelector('#body-screen canvas').__studioChannelProof.elapsed-t)<.034,t)}
  async function capture(name){
    const {png,gl}=await screen.evaluate(c=>({png:c.toDataURL(),gl:c.getContext('webgl2').getError()}))
    const bytes=Buffer.from(png.split(',')[1],'base64')
    assert.ok(bytes.length>14000&&(await read()).draws>4)
    assert.equal(gl,0)
    await writeFile(dir+'/'+name+'.png',bytes)
    return bytes
  }
  const saved=await json.inputValue()
  const [download]=await Promise.all([page.waitForEvent('download'),field('save').click()])
  const file=await download.path()
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),JSON.parse(saved))
  await page.locator('#ws-animation-catalog [data-editor-type=body] [data-source=beckon]').click()
  await page.fill('#body-field-intensity','.6');await page.press('#body-field-intensity','Tab')
  assert.equal((await recipe()).steps.at(-1).intensity,.6)
  await field('file').setInputFiles(file)
  await page.waitForFunction(text=>document.querySelector('#body-editor-json').value===text,saved)
  await seek(4.8)
  const carried=await read()
  assert.equal(carried.held,'r')
  assert.ok(carried.rows[0].palm.aligned&&carried.body.moving>.9&&carried.object.y>1.1)
  const b=await capture('carry-B')
  const box=await screen.boundingBox();assert.ok(box&&box.width>0&&box.height>0)
  // The old editor's special native-layer toggle was a reviewer control, not
  // a shipped motion-authoring operation. Compare the same saved recipe in
  // the direct test-only native stage, without another editor or input hook.
  const probe=await nativeBodyStageProbe(browser,{width:box.width,height:box.height})
  try{
    // The public timeline draws an initial native sample before seeking.
    // bodyStage.advance(0) legitimately advances one 60 Hz tick when warm.
    // Replay the actual displayed elapsed in the isolated comparator, not
    // the nominal scrub fraction; both branches must match the same tick.
    await probe.reset(await recipe(),'man',true);const a=await probe.advance(carried.elapsed),bare=a.row
    console.log('carry native ticks',Math.round(carried.elapsed*60),Math.round(bare.elapsed*60),'elapsed',carried.elapsed,bare.elapsed)
    assert.equal(Math.round(bare.elapsed*60),Math.round(carried.elapsed*60))
    assert.ok(a.bytes.length>14000&&bare.draws>4);assert.ok(!a.bytes.equals(b));await writeFile(dir+'/carry-A.png',a.bytes)
    for(const key of ['object','body','commits','camera'])assert.deepEqual(bare[key],carried[key])
    await seek(7.4)
    const end=await read();assert.equal(end.held,null);assert.ok(end.body.moving>1&&end.object.y<1.03)
    assert.deepEqual(end.commits.slice(-3).map(e=>e.action),['pickup','carry','release'])
    await field('model').selectOption('woman');await field('preset').selectOption('balance');await seek(2.56)
    const reaction=await read();assert.equal(reaction.rows[0].action,'stumble');assert.equal(reaction.commits.length,0)
    const active=await capture('balance-B');await probe.reset(await recipe(),'woman',true);const neutral=await probe.advance(reaction.elapsed)
    console.log('balance native ticks',Math.round(reaction.elapsed*60),Math.round(neutral.row.elapsed*60),'elapsed',reaction.elapsed,neutral.row.elapsed)
    assert.equal(Math.round(neutral.row.elapsed*60),Math.round(reaction.elapsed*60))
    assert.ok(!active.equals(neutral.bytes));assert.ok(neutral.bytes.length>14000&&neutral.row.draws>4);await writeFile(dir+'/balance-A.png',neutral.bytes)
    for(const key of ['body','commits','camera'])assert.deepEqual(neutral.row[key],reaction[key])
  }finally{await probe.close()}
  await field('play').click();await page.waitForFunction(()=>document.querySelector('#body-screen canvas').__studioChannelProof.elapsed>2.6)
  await page.keyboard.press('Escape')
  const beforeInvalid=await recipe()
  await json.fill('{"version":"2","steps":[]}');await field('apply').click()
  assert.match(await field('status').textContent(),/Invalid body recipe/)
  assert.equal(await field('status').getAttribute('data-error'),'')
  const [validated]=await Promise.all([page.waitForEvent('download'),field('save').click()])
  assert.deepEqual(JSON.parse(await readFile(await validated.path(),'utf8')),beforeInvalid)
  assert.deepEqual(errors,[])
  console.log('Unified Studio body recipes, JSON, masks, physical pickup, native stage A/B, 1P + 3P, WebGL OK')
}finally{await browser.close()}
