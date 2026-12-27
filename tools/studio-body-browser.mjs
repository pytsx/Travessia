import assert from 'node:assert/strict'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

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
  await page.goto(pathToFileURL('dist/test-studio.html').href+'?view=body')
  const screen=page.locator('#screen')
  await page.waitForFunction(()=>document.querySelector('#screen')?.proof)
  const read=()=>screen.evaluate(c=>c.proof)
  const seek=t=>page.locator('#cursor').evaluate((e,t)=>{
    e.value=t
    e.dispatchEvent(new Event('change'))
  },t)
  async function capture(name){
    const {png,gl}=await screen.evaluate(c=>({png:c.toDataURL(),gl:c.getContext('webgl2').getError()}))
    const bytes=Buffer.from(png.split(',')[1],'base64')
    assert.ok(bytes.length>14000 && (await read()).draws>4)
    assert.equal(gl,0)
    await writeFile(dir+'/'+name+'.png',bytes)
    return bytes
  }
  const saved=await page.locator('#json').inputValue()
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#download')])
  const file=await download.path()
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),JSON.parse(saved))
  await page.selectOption('#action','beckon')
  await page.fill('#gain','.6')
  await page.click('#add')
  assert.equal(JSON.parse(await page.locator('#json').inputValue()).steps.at(-1).intensity,.6)
  await page.locator('#upload').setInputFiles(file)
  await page.waitForFunction(text=>document.querySelector('#json').value===text,saved)
  await seek(4.8)
  const carried=await read()
  assert.equal(carried.held,'r')
  assert.ok(carried.rows[0].palm.aligned && carried.body.moving>.9 && carried.object.y>1.1)
  const b=await capture('carry-B')
  await page.click('#native')
  const a=await capture('carry-A'), bare=await read()
  assert.ok(!a.equals(b))
  for(const key of ['object','body','commits','camera'])assert.deepEqual(bare[key],carried[key])
  await page.click('#layer')
  await seek(7.4)
  const end=await read()
  assert.equal(end.held,null)
  assert.ok(end.body.moving>1 && end.object.y<1.03)
  assert.deepEqual(end.commits.slice(-3).map(e=>e.action),['pickup','carry','release'])
  await page.selectOption('#model','woman')
  await page.selectOption('#preset','balance')
  await seek(2.56)
  const reaction=await read()
  assert.equal(reaction.rows[0].action,'stumble')
  assert.equal(reaction.commits.length,0)
  const active=await capture('balance-B')
  await page.click('#native')
  assert.ok(!active.equals(await capture('balance-A')))
  const neutral=await read()
  for(const key of ['body','commits','camera'])assert.deepEqual(neutral[key],reaction[key])
  await page.click('#play')
  await page.waitForFunction(()=>document.querySelector('#screen').proof.elapsed>2.6)
  await page.keyboard.press('Escape')
  await page.fill('#json','{"version":"2","steps":[]}')
  await page.click('#apply')
  assert.match(await page.locator('#message').textContent(),/inválida/)
  assert.deepEqual(errors,[])
  console.log('Studio • body recipes, JSON, masks, physical pickup, A/B, 1P + 3P, WebGL OK')
}finally{await browser.close()}
