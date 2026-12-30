import {pressControl,pressPin,pressResourceSequence} from './input.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader','--enable-webgl']})
const dir=process.env.VEREDAS_PROOF
const page=await browser.newPage({viewport:{width:1366,height:768}})
const read=()=>page.evaluate(()=>veredas.state())
const click=s=>pressControl(page,s,30000)
const pin=k=>pressPin(page,k,30000)
try {
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(pathToFileURL('dist/test-veredas.html').href)
  await page.waitForFunction(()=>window.veredas?.state().player.grounded)
  const generated=await read();assert.equal(generated.version,3);assert.equal(generated.climatologyKey,'regional-v1')
  await pressResourceSequence(page,[0,1,2].map(i=>'0:0:'+i),30000)
  await click('#inventory')
  await click('#craft-hoe')
  await page.keyboard.press('Escape')
  await click('#till')
  for(const x of [2.25,4.5]) {
    const q=await page.evaluate(x=>veredas.screen(x,1.5),x)
    await page.mouse.click(q.x,q.y)
  }
  assert.equal((await read()).beds.length,2)
  await page.keyboard.down('d')
  await page.waitForFunction(()=>veredas.state().player.x>4.62)
  await page.keyboard.up('d')
  await page.keyboard.press('r')
  await page.keyboard.down('a')
  await page.waitForFunction(()=>veredas.state().player.x<3.42)
  await page.keyboard.up('a')
  await page.waitForFunction(()=>veredas.state().tick%60<8)
  // Activate both visible sow controls and one irrigation in one DOM
  // task. Sequential automation round trips on software WebGL can straddle
  // the one-second soil boundary, invalidating a same-age comparison.
  await page.evaluate(()=>{
    for(const key of ['bed0','bed1','bed1']){
      const button=document.querySelector('[data-id="'+key+'"]')
      const box=button.getBoundingClientRect()
      if(button.disabled||!button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
        throw Error('Bed button not actionable')
      button.click()
    }
  })
  const initial=await read()
  assert.equal(initial.beds[0].last,initial.beds[1].last)
  assert.equal(initial.beds[0].material,initial.beds[1].material)
  assert.equal(initial.flask,2)
  await page.mouse.move(2,2)
  try {
    await page.waitForFunction(()=>veredas.state().beds[1].age>=10,null,{timeout:120000})
  }catch(error){
    const progress=await read().catch(()=>null)
    console.error('Climate age timeout',{startTick:initial.tick,currentTick:progress?.tick,
      beds:progress?.beds?.map(({age,growth,moisture,last})=>({age,growth,moisture,last}))})
    throw error
  }
  const trial=await read()
  const [dry,wet]=trial.beds
  assert.equal(dry.age,wet.age)
  assert.ok(dry.moisture<wet.moisture && dry.growth<wet.growth)
  const result={seed:trial.seed,tick:trial.tick,weather:trial.weather,initial:initial.beds,dry,wet}
  console.log(result)
  if(dir){
    mkdirSync(dir,{recursive:true})
    writeFileSync(dir+'/climate.json',JSON.stringify(result,null,2)+'\n')
    await page.screenshot({path:dir+'/clima.png'})
  }
} finally {await browser.close()}
