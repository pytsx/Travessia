import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { blank } from '../studio/world.js'
import { compileVfx } from '@travessia/engine/vfx'

const out = 'dist/vfx-proof/'
await mkdir(out,{recursive:true})
const browser = await chromium.launch({
  executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({offline:true, viewport:{width:1280,height:800},acceptDownloads:true})
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror',error=>{errors.push(error.message); console.error(error.message)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|WebGL.*error/i.test(m.text()))errors.push(m.text().slice(0,250))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const canvas = page.locator('#lab-canvas')
  const report = {browser:browser.version()}
  let expectedBacking
  const capture = async id => {
    const shot = await canvas.evaluate(c=>c.__atmosphereProof.capture())
    assert.equal(shot.glError,0)
    const png = Buffer.from(shot.png.split(',')[1],'base64')
    const backing=await canvas.evaluate(c=>({width:c.width,height:c.height,cssWidth:c.clientWidth,cssHeight:c.clientHeight,dpr:devicePixelRatio}))
    assert.ok(backing.cssWidth>0&&backing.cssHeight>0)
    assert.equal(backing.width,Math.round(backing.cssWidth*backing.dpr))
    assert.equal(backing.height,Math.round(backing.cssHeight*backing.dpr))
    expectedBacking??=backing
    assert.deepEqual(backing,expectedBacking,'unchanged actual workspace framebuffer')
    assert.equal(png.readUInt32BE(16),backing.width)
    assert.equal(png.readUInt32BE(20),backing.height)
    await writeFile(out+id+'.png',png)
    report[id] = await canvas.evaluate(c=>c.__vfxTest())
    console.log(id,JSON.stringify(report[id]))
    return png
  }
  const upload = (id,data) => page.setInputFiles(id,{
    name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data)),
  })
  const download = async id => {
    const [d] = await Promise.all([page.waitForEvent('download'),page.click(id)])
    return JSON.parse(await readFile(await d.path(),'utf8'))
  }
  // Use the panel's actual controls. All samples run on the lab's next frame.
  const sample = async n => {
    await page.evaluate(count=>{
      const click = id=>document.getElementById('fx-'+id).click()
      click('play')
      click('pause')
      for (let i=0;i<count;i++) click('step')
    },n)
    await page.waitForFunction(count=>document.querySelector('#lab-canvas').__vfxTest().time >= count/60-1e-8,n)
  }
  await openStudioWorkspace(page,'?vfxProof')
  await page.getByText(/Plano de 64/).waitFor()
  const world = {...blank(),seed:31415,entities:[
    {id:1,kind:'actor',model:'man',x:-1.35,y:0,z:0,yaw:42,action:'idle',solid:true,scale:1},
    {id:2,kind:'target',x:1.94,y:0,z:-2.4,yaw:0,solid:true,scale:.75},
  ]}
  await upload('#lab-file',world)
  await page.getByText('Mundo carregado.',{exact:true}).waitFor()
  const initial = await download('#lab-save')
  const bounds=await canvas.boundingBox();assert.ok(bounds&&bounds.width>0&&bounds.height>0)
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
  await page.mouse.wheel(0,-2850)
  await studioPane(page,'inspector')
  await (await studioControl(page,'#fx-recipe','inspector')).waitFor()
  const base = await capture('base')
  await sample(63)
  const orb = await capture('energy')
  assert.notDeepEqual(orb,base)
  const energy = report.energy
  assert.equal(energy.calls-report.base.calls,2)
  assert.equal(energy.stats.drawCalls,2)
  assert.equal(energy.stats.spheres,1)
  assert.ok(energy.stats.particles>40 && energy.stats.particles<=100)
  assert.equal(energy.stats.droppedParticles,0)
  await page.selectOption('#fx-recipe','dust')
  await sample(31)
  const cloud = await capture('dust')
  assert.notDeepEqual(cloud,base)
  assert.equal(report.dust.calls-report.base.calls,1)
  assert.equal(report.dust.stats.drawCalls,1)
  assert.ok(report.dust.stats.particles>35 && report.dust.stats.particles<=100)
  assert.equal(report.dust.stats.droppedParticles,0)
  await page.selectOption('#fx-type','wave')
  await page.click('#fx-add')
  await page.fill('#fx-size','1.75')
  await page.locator('#fx-size').press('Tab')
  const authored = await download('#fx-save')
  assert.equal(authored.components.at(-1).size,1.75)
  compileVfx(authored)
  await page.click('#fx-remove')
  await upload('#fx-file',authored)
  await page.getByText('Receita carregada.',{exact:true}).waitFor()
  assert.deepEqual(await download('#fx-save'),authored)
  await upload('#fx-file',{...authored,version:2})
  await page.getByText('Invalid VFX version',{exact:true}).waitFor()
  assert.deepEqual(await download('#fx-save'),authored)
  assert.equal(await page.isDisabled('#fx-stop'),true)
  await capture('restored')
  assert.equal(report.restored.calls,report.base.calls)
  assert.equal(report.restored.geometries,report.base.geometries)
  assert.deepEqual(await download('#lab-save'),initial)
  await studioChoose(page,'1')
  await page.selectOption('#fx-recipe','energy')
  await page.selectOption('#fx-anchor','hand_r')
  await sample(24)
  await capture('hand')
  assert.equal(report.hand.stats.spheres,1)
  await page.click('#fx-stop')
  await studioChoose(page,'')
  await page.selectOption('#fx-recipe','dust')
  await page.selectOption('#fx-anchor','impact')
  await page.click('#fx-play')
  await (await studioControl(page,'#lab-fire','world')).click()
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__vfxTest().contacts===1)
  await (await studioControl(page,'#lab-run','world')).click()
  await capture('impact')
  assert.equal(report.impact.contacts,1)
  assert.match(await page.locator('#lab-metrics').textContent(), /1\/1/)
  await (await studioControl(page,'#lab-reset','world')).click()
  assert.equal(await canvas.evaluate(c=>c.__vfxTest().stats),null)
  assert.deepEqual(errors,[])
  await writeFile(out+'report.json',JSON.stringify(report,null,2))
  console.log('Studio VFX · preview, draw calls, sockets, accepted event and JSON round-trip PASS')
} finally { await browser.close() }
