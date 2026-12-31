// Evidence through production Veredas host. Each starting save is opened
// and grounded by the native world before browser launch; the browser then
// uses the ordinary game clock and save UI (no test-state mutation).
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {farm,bedAt} from '../src/farming.js'
import {generate} from '../src/world.js'
import {landscape} from '../src/land.js'
import {pressControl} from './input.mjs'
const seed=4172,key='regional-v1',land=landscape(seed,key),slot='travessia:veredas:3:'+seed+':'+key
const out=process.env.VEREDAS_PROOF
if(out)mkdirSync(out,{recursive:true})
const url=pathToFileURL('dist/test-veredas.html')
url.searchParams.set('seed',seed);url.searchParams.set('climatology',key);url.searchParams.set('matter','2')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const report={}
const metrics=rows=>{
 const q=(k,p)=>{const a=rows.map(r=>r[k]).filter(Number.isFinite).sort((a,b)=>a-b);return a[Math.min(a.length-1,Math.floor(p*(a.length-1)))]}
 return {frames:rows.length,dtP50:q('dt',.50),dtP95:q('dt',.95),cpuP50:q('cpu',.50),cpuP95:q('cpu',.95),callsP50:q('calls',.50),trianglesP50:q('triangles',.50)}
}
async function initial(x,z){
 const save=generate(seed,{climatologyKey:key})
 save.player={x,z,y:land.heightAt(x,z)+.1,vy:0,grounded:false}
 const g=await farm(save)
 try{
  await g.settle()
  for(let i=0;i<60;i++)g.world.step(0,0)
  assert(g.world.player.grounded)
  assert.equal(g.world.top(x,z).material,'dry-loam')
  return g.world.snapshot()
 }finally{g.world.dispose()}
}
function check(r,x,z){
 assert.equal(r.fault,null);assert.equal(r.material,'dry-loam');assert(r.sample.resident)
 const wet=bedAt(seed,x,0,z,'dry-loam',r.sample.tick,land.climatology.recipe).moisture
 assert(Math.abs(r.sample.moisture-wet)<=.5/255+1e-8,'actual optical moisture equals sampled physical oracle')
 assert(r.programs.length&&r.programs.every(p=>p.count<=r.maxFragmentSamplers&&p.samplers.some(s=>s.name==='spatialMossSignals')))
 assert.equal(r.stats.bytes,242);assert.equal(r.atlasBytes,2796200)
}
try{
 for(const [name,x,z] of [['seco',-595,-595],['umido',365,5]]){
  const save=await initial(x,z),context=await browser.newContext({viewport:{width:1280,height:800},offline:true}),page=await context.newPage()
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|Material climate projection paused/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await context.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save})
  page.setDefaultTimeout(120000)
  const read=()=>page.evaluate(([x,z])=>veredas.materialHabitat(x,z),[x,z])
  const state=()=>page.evaluate(()=>veredas.state())
  async function boot(){
   await page.waitForFunction(()=>window.veredas?.state().player.grounded)
   await page.waitForFunction(([x,z])=>veredas.materialHabitat(x,z)?.programs.length,[x,z])
  }
  try{
   await page.goto(url.href);await boot()
   const first=await read(),before=await state();check(first,x,z)
   if(out)await page.screenshot({path:out+'/'+name+'-inicial.png'})
   await page.waitForFunction(({x,z,tick})=>veredas.materialHabitat(x,z)?.sample.tick>=tick+180,{x,z,tick:first.sample.tick})
   const later=await read(),after=await state();check(later,x,z)
   assert.equal(later.sample.opportunity,first.sample.opportunity)
   assert(later.sample.tick>first.sample.tick)
   assert(later.stats.maxVisits<=3);assert.equal(later.stats.climateReads,121)
   assert.equal(later.stats.origin.join(','),first.stats.origin.join(','))
   assert.deepEqual(after.matter,before.matter);assert.deepEqual(after.removed,before.removed);assert.deepEqual(after.bag,before.bag)
   if(out)await page.screenshot({path:out+'/'+name+'-umidade.png'})
   const perf=metrics((await page.evaluate(()=>veredas.metrics())).frames.slice(-120))
   await pressControl(page,'#save',120000)
   const persisted=await page.evaluate(slot=>JSON.parse(localStorage.getItem(slot)),slot)
   assert.equal(persisted.climatologyKey,key);assert.deepEqual(persisted.matter,after.matter)
   await page.reload();await boot();const reopened=await read(),restored=await state();check(reopened,x,z)
   assert.equal(reopened.sample.opportunity,first.sample.opportunity)
   assert.deepEqual(restored.matter,persisted.matter);assert.deepEqual(restored.bag,persisted.bag)
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   report[name]={first,later,reopened,perf,errors,network,player:before.player}
  }finally{await context.close()}
 }
 assert.equal(report.seco.first.sample.opportunity,0)
 assert(report.umido.first.sample.opportunity>.7)
 assert.notEqual(report.seco.later.sample.moisture,report.umido.later.sample.moisture)
 assert(Object.values(report).some(r=>r.first.sample.moisture!==r.later.sample.moisture))
 console.log('SPATIAL MATERIAL browser PASS',JSON.stringify(report))
}finally{
 if(out)writeFileSync(out+'/receipt.json',JSON.stringify(report,null,2))
 await browser.close()
}
