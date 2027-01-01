// Exercises the same visible command in a release HTML and the instrumented build.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const out=process.env.GENESIS_PROOF??'dist/birth'
await mkdir(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--disable-accelerated-2d-canvas','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await b.newPage({offline:true,viewport:{width:864,height:600}})
const errors=[],report=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,960))})
p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,1900))}else if(m.text().startsWith('Gênese'))console.log(m.text())})
p.setDefaultTimeout(250000)
await p.addInitScript(()=>{
 localStorage.setItem('comedia.settings',JSON.stringify({quality:0,cloudDetail:0,motion:false,music:0,vol:0,postprocessing:false}))
 window.steps=[]
 new MutationObserver(()=>{
   const node=document.querySelector('[data-genesis]')
   if(node?.dataset.stage){
     const {year,stage}=node.dataset
     if(steps.at(-1)?.year!==year||steps.at(-1)?.stage!==stage){
       steps.push({stage,year});console.info('Gênese',stage,year,Math.round(performance.now()))
     }
   }
 }).observe(document,{subtree:true,childList:true,attributeFilter:['data-year','data-stage']})
})
try{
 await p.goto(pathToFileURL(process.argv[2]??'dist/index.html').href)
 for(const resume of [false,true]){
  if(resume)await p.reload()
  await p.evaluate(()=>{document.querySelector('#world').requestPointerLock=undefined})
  await p.getByText('Campanha',{exact:true}).first().click()
  if(!resume){
   await p.locator('#name').fill('Bosque')
   await p.locator('#genesisProof').click()
   await p.screenshot({path:out+'/comando.png'})
   await p.getByText('Iniciar campanha',{exact:true}).click()
  }else await p.getByText('Continuar · Selva Escura',{exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading').hidden&&(!document.querySelector('#movie').hidden||!document.querySelector('#hud').hidden),undefined,{polling:400})
  const state=await p.evaluate(()=>{
   const game=window.lab?.game,slot=JSON.parse(localStorage.getItem('comedia.1.campanha.bosque'))
   return {steps,seed:slot?.seeds?.[0],age:slot?.genesisAge,formed:slot?.formed?.[0],scene:document.body.innerText.slice(-300),
    ...(game?{restored:!!game.field.genesis?.restored,trees:game.forestVisit?.manifest.trees.length,points:game.scenery.length}:{})}
  })
  console.log('Opened',JSON.stringify({...state,steps:state.steps.length}));report.push(state)
  await p.screenshot({path:out+'/'+(resume?'retomada':'selva')+'.png'})
  assert.equal(state.seed,234890);assert.equal(state.age,100000);assert(state.formed)
  if(resume){assert.equal(state.steps.length,0);if('restored'in state)assert(state.restored)}
  else assert.equal(state.steps.at(-1).year,'100000')
  assert.deepEqual(errors,[])
 }
 await writeFile(out+'/divina.json',JSON.stringify(report,null,2))
}finally{await b.close()}
