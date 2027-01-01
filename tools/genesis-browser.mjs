import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const out=process.env.GENESIS_PROOF??'dist/genesis'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[]
async function launch(file,params=''){
 const page=await browser.newPage({offline:true,viewport:file==='index'?{width:768,height:496}:{width:736,height:480}})
 page.setDefaultTimeout(420000)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,300))})
 page.on('console',m=>{
  if(m.type()==='error'){errors.push(m.text().slice(0,260));console.log(errors.at(-1))}
  else if(m.text().startsWith('Gênese '))console.log(m.text())
 })
 await page.addInitScript(()=>{
  window.stages=[]
  new MutationObserver(()=>{
   const p=document.querySelector('[data-genesis]')
   if(!p?.dataset.stage)return
   const {stage,year}=p.dataset
   if(stage!==stages.at(-1)?.stage)console.info('Gênese '+stage,Math.round(performance.now()))
   if(stage!==stages.at(-1)?.stage||Number(year)!==stages.at(-1)?.year)
    stages.push({stage,year:Number(year)})
  }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-stage','data-year']})
 })
 await page.goto(pathToFileURL('dist/test-'+file+'.html').href+params)
 return page
}
async function verify(page,name,age){
 const stages=await page.evaluate(()=>window.stages)
 assert.deepEqual([...new Set(stages.map(s=>s.stage))],['relief','water','soil','pioneers','forest','present'])
 assert.equal(stages.at(-1).year,age)
 assert(stages.every((s,i)=>!i||s.year>=stages[i-1].year))
 await writeFile(out+'/'+name+'.json',JSON.stringify(stages,null,2))
 console.log(name,'=>',stages.length,'frames,',age,'years')
}
try{
 const v=await launch('veredas','?genesis=1&seed=4172')
 await v.waitForFunction(()=>window.veredas&&document.querySelector('#loading').hidden)
 await verify(v,'veredas',240)
 const check=()=>v.evaluate(()=>[veredas.loaded().version,veredas.loaded().recipe,veredas.ecology().trees])
 const before=await check()
 assert.equal(before[0],4)
 await v.waitForFunction(()=>veredas.state().tick>8)
 await v.screenshot({path:out+'/veredas.png'})
 await v.reload()
 await v.waitForFunction(()=>window.veredas&&document.querySelector('#loading').hidden)
 assert.deepEqual(await check(),before)
 assert.deepEqual(await v.evaluate(()=>window.stages),[])
 assert(await v.evaluate(()=>veredas.loaded().tick>0))
 await v.close()
 console.log('Veredas reload OK')
 const d=await launch('index')
 await d.waitForFunction(()=>window.lab)
 await d.evaluate(()=>{document.querySelector('#world').requestPointerLock=undefined;lab.settings.cloudDetail=0;lab.settings.quality=0;lab.settings.motionBlur=false;lab.settings.depthOfField=false})
 await d.getByText('Campanha',{exact:true}).first().click()
 assert.equal(await d.locator('#worldHistory').inputValue(),'1')
 await d.getByText('Iniciar campanha',{exact:true}).click()
 await d.waitForFunction(()=>!!window.lab.game?.field.genesis)
 console.log('World created')
 await d.waitForFunction(()=>document.querySelector('#loading').hidden,undefined,{polling:400})
 await verify(d,'selva',630)
 const ready=await d.evaluate(()=>({chapter:lab.game.i,age:lab.game.field.genesis.year,seed:lab.game.seed,objects:lab.game.scenery.length}))
 assert.equal(ready.chapter,0);assert.equal(ready.age,630);assert(ready.objects>0)
 console.log('Selva ready',ready)
 await d.screenshot({path:out+'/selva.png'})
 assert.deepEqual(errors,[])
}finally{await browser.close()}
