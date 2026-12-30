// Real normal UI proof: two trusted clicks within one crop interval may
// produce at most one useful irrigation. A later climate tick permits another.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {pressControl,pressPin} from './input.mjs'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const dir=process.env.VEREDAS_PROOF??'dist/veredas-irrigation-charge',html=process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'
const url=pathToFileURL(html);url.searchParams.set('seed',seed)
mkdirSync(dir,{recursive:true})
async function reference(){
 const game=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle();for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('hoe');game.tend(game.till(3,1.5),'sow')
  for(let i=0;i<80&&w.player.x<4.85;i++)assert(w.step(.04,0))
  await game.settle();w.atomic(()=>game.refill())
  for(let i=0;i<80&&w.player.x>3.4;i++)assert(w.step(-.04,0))
  await game.settle()
  const save=w.snapshot();assert.equal(save.flask,3);assert(save.beds[0].planted&&save.beds[0].moisture<1)
  return save
 }finally{w.dispose()}
}
const ref=await reference()
writeFileSync(dir+'/reference.json',JSON.stringify(ref,null,2)+'\n')
if(process.env.VEREDAS_REFERENCE_ONLY==='1'){console.log('Native river refill reference PASS',JSON.stringify({tick:ref.tick,player:ref.player,bed:ref.beds[0],flask:ref.flask}));process.exit(0)}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const attempts=[]
try{
 for(let attempt=0;attempt<3;attempt++){
  const ctx=await browser.newContext({viewport:{width:1366,height:768},offline:true}),p=await ctx.newPage()
  const errors=[],network=[]
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await ctx.addInitScript(({slot,ref})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(ref))},{slot,ref})
  try{
   await p.goto(url.href)
   await p.waitForFunction(()=>window.veredas?.state().player.grounded&&!veredas.state().pending,null,{timeout:120000})
   const loaded=await p.evaluate(()=>veredas.loaded())
   assert.deepEqual(loaded.player,ref.player);assert.deepEqual(loaded.beds,ref.beds);assert.equal(loaded.flask,3)
   await pressControl(p,'#flask',30000)
   // Read-only instrumentation around actual trusted DOM events. It does
   // not dispatch clicks, change simulation, clock, pose, bed or inventory.
   await p.evaluate(()=>{
    window.__irrigationTrace=[]
    const observe=(phase,e)=>{
     if(!e.target.closest?.('[data-id="bed0"]'))return
     const s=veredas.state()
     window.__irrigationTrace.push({phase,trusted:e.isTrusted,detail:e.detail,tick:s.tick,flask:s.flask,bed:s.beds[0],
       message:document.querySelector('#message').textContent})
    }
    window.addEventListener('click',e=>observe('before',e),true)
    window.addEventListener('click',e=>observe('after',e))
   })
   const handle=await p.waitForFunction(()=>{
    const s=veredas.state(),b=document.querySelector('[data-id="bed0"]')
    if(!b||s.tick%60>=12||s.beds[0].growth>=1||s.beds[0].moisture>=1)return
    const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2
    if(b.contains(document.elementFromPoint(x,y)))return {x,y,tick:s.tick}
   },null,{timeout:30000})
   const point=await handle.jsonValue();await handle.dispose()
   await p.mouse.dblclick(point.x,point.y,{delay:0})
   const trace=await p.evaluate(()=>window.__irrigationTrace)
   assert.equal(trace.length,4,'Exactly two trusted clicks with before/after receipts')
   assert(trace.every(q=>q.trusted));assert.deepEqual(trace.map(q=>q.phase),['before','after','before','after'])
   const [a,b,c,d]=trace
   assert.equal(a.flask,3);assert(a.bed.moisture<1)
   assert.equal(b.flask,2);assert.equal(b.bed.moisture,1)
   assert.equal(c.flask,2)
   attempts.push({attempt,point,trace})
   // A different crop boundary can legitimately admit another irrigation;
   // do not label it a failed guard. Retry ONLY a fresh isolated reference,
   // never a repeated click against the same mutated farm.
   if(Math.floor(c.tick/60)*60>b.bed.last){
    writeFileSync(dir+'/timing-attempts.json',JSON.stringify(attempts,null,2)+'\n')
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    continue
   }
   assert.equal(c.bed.last,b.bed.last)
   assert.equal(d.flask,2);assert.deepEqual(d.bed,b.bed)
   assert.match(d.message,/totalmente irrigado/)
   await p.screenshot({path:dir+'/duplicate-rejected.png'})
   await p.waitForFunction(last=>{const s=veredas.state();return s.beds[0].last>last&&s.beds[0].moisture<1&&s.beds[0].growth<1},b.bed.last,{timeout:30000})
   const drained=await p.evaluate(()=>veredas.state())
   await pressPin(p,'bed0',30000,'water')
   const after=await p.evaluate(()=>veredas.state())
   assert.equal(after.flask,1)
   assert.deepEqual(after.matter,loaded.matter);assert.deepEqual(after.bag,loaded.bag)
   await p.screenshot({path:dir+'/next-real-irrigation.png'})
   await pressControl(p,'#save',30000);await p.reload()
   await p.waitForFunction(()=>window.veredas?.state().player.grounded&&!veredas.state().pending,null,{timeout:120000})
   const restored=await p.evaluate(()=>veredas.loaded());assert.equal(restored.flask,1)
   assert.deepEqual(restored.matter,loaded.matter);assert.deepEqual(restored.bag,loaded.bag)
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   const receipt={attempts,drained:{tick:drained.tick,bed:drained.beds[0],flask:drained.flask},
    after:{tick:after.tick,bed:after.beds[0],flask:after.flask},restored:{tick:restored.tick,flask:restored.flask}}
   writeFileSync(dir+'/receipt.json',JSON.stringify(receipt,null,2)+'\n')
   console.log('Veredas irrigation charge browser PASS',JSON.stringify(receipt));break
  }finally{await ctx.close()}
  if(attempt===2)throw Error('Could not submit two trusted clicks within same crop interval')
 }
 assert(attempts.some(({trace:[a,b,c,d]})=>Math.floor(c.tick/60)*60<=b.bed.last&&d.flask===2),'No same-interval proof')
}finally{await browser.close()}
