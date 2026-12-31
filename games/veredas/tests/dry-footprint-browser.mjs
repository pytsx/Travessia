// Production UI proof with pristine, legitimate native KCC reference saves.
// No browser runtime movement/time/state writes; only normal controls.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {farm,advanceBed} from '../src/farming.js'
import {generate} from '../src/world.js'
import {water} from '../src/land.js'
import {pressControl,pressPin,walkPosition} from './input.mjs'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const dir=process.env.VEREDAS_PROOF??'dist/veredas-dry-footprint',html=process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'
const url=pathToFileURL(html);url.searchParams.set('seed',String(seed))
mkdirSync(dir,{recursive:true})
const receipt={}
async function reference(waypoints){
 const game=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle()
  for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('axe');game.craft('hoe');game.gather('0:0:3','axe');game.craft('board');game.craft('board')
  const visited=[]
  for(const [x,z] of waypoints){
   let i=0
   for(;i<1800;i++){
    const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
    if(d<.07)break
    if(i%18===0)await game.settle()
    const scale=Math.min(.052,d)/d
    if(!w.step(dx*scale,dz*scale))await game.settle()
   }
   assert(i<1800,'Reference KCC route blocked')
   visited.push({requested:[x,z],actual:[w.player.x,w.player.z],tick:w.data.tick})
  }
  for(let i=0;i<60;i++)assert(w.step(0,0))
  await game.settle();assert(w.player.grounded)
  const save=w.snapshot();assert.equal(save.bag.board,4);assert.deepEqual(save.beds,[]);assert.deepEqual(save.buildings,[])
  assert.equal(save.matter.revision,0)
  return {save,visited}
 }finally{w.dispose()}
}
const low=await reference([[-6,3],[-13.5,3],[-13.5,-5],[-13.2,-14.25]])
const bank=await reference([[4.35,3]])
writeFileSync(dir+'/low-reference.json',JSON.stringify(low,null,2)+'\n')
writeFileSync(dir+'/bank-reference.json',JSON.stringify(bank,null,2)+'\n')
// CPU preflight exercises the selected poses and native real operations in a
// separate disposable world. The browser reference remains unmodified.
for(const [ref,kind] of [[low,'low'],[bank,'bank']]){
 const game=await farm(ref.save),w=game.world
 try{
  await game.settle()
  if(kind==='low'){
   game.tend(game.till(-14.25,-14.25),'sow')
   const cmd={kind:'floor',from:{x:-14.4,z:-15.8},to:{x:-14.4,z:-15.8},level:0,turn:0}
   const shown=game.previewPlan(cmd);assert.equal(shown.reason,null);game.construct(shown)
   // Keep a real clearance margin. The previous exact target -12.5
   // touched the floor edge; a 1cm ray displacement correctly rejected it.
   // Probe nine legal native positions inside the new click envelope.
   for(const dx of [-.12,0,.12])for(const dz of [-.12,0,.12]){
    const x=-14.5+dx,z=-12.75+dz
    assert(w.surface(x,z).y<water)
    assert.throws(()=>w.atomic(()=>{game.build('fence',x,z);throw Error('reference rollback probe')}),/reference rollback probe/)
   }
   game.build('fence',-14.5,-12.75)
   assert(w.data.beds[0].y<water&&w.data.buildings[0].y<water&&w.data.plan.parts[0].deck<water)
  }else{
   assert.throws(()=>game.till(6.25,3),/margem seca/)
   assert(game.till(5.5,3).y>water)
  }
 }finally{w.dispose()}
}
if(process.env.VEREDAS_REFERENCE_ONLY==='1'){
 console.log('Native dry-footprint references/preflight PASS',JSON.stringify({low:low.visited,bank:bank.visited}))
 process.exit(0)
}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
async function session(ref,fn){
 const ctx=await browser.newContext({viewport:{width:1366,height:768},offline:true}),p=await ctx.newPage()
 const errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await ctx.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save:ref.save})
 const state=()=>p.evaluate(()=>veredas.state()),click=id=>pressControl(p,'#'+id,30000)
 async function aim(x,z){
  const h=await p.waitForFunction(([x,z])=>{
   const q=veredas.screen(x,z);if(q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&document.elementFromPoint(q.x,q.y)?.id==='world')return q
  },[x,z],{timeout:30000})
  const point=await h.jsonValue();await h.dispose()
  await p.mouse.move(point.x,point.y,{steps:4})
  await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  return p.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
 }
 async function use(x,z){const q=await aim(x,z);await p.mouse.click(q.x,q.y)}
 try{
  await p.goto(url.href)
  await p.waitForFunction(()=>window.veredas?.state().player.grounded&&!veredas.state().pending,null,{timeout:120000})
  const loaded=await p.evaluate(()=>veredas.loaded())
  assert.deepEqual(loaded.player,ref.save.player);assert.deepEqual(loaded.bag,ref.save.bag);assert.deepEqual(loaded.matter,ref.save.matter)
  await fn({p,state,click,use,aim,loaded})
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 }finally{await ctx.close()}
}
try{
 await session(low,async({p,state,click,use,aim,loaded})=>{
  await click('till');await use(-14.25,-14.25)
  await p.waitForFunction(()=>veredas.state().beds.length===1,null,{timeout:30000})
  let s=await state();assert(s.beds[0].y<water&&s.beds[0].material==='river-sand')
  assert(Math.hypot(s.beds[0].x+14.25,s.beds[0].z+14.25)<.20)
  await click('seed');await pressPin(p,'bed0',30000,'sow')
  await click('architect');await click('overhead');await pressControl(p,'[data-part="floor"]',30000)
  await aim(-14.25,-15.75)
  await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'),null,{timeout:30000})
  await p.screenshot({path:dir+'/lowland-foundation-preview.png'})
  await use(-14.25,-15.75)
  await p.waitForFunction(()=>veredas.state().plan?.parts.length===1,null,{timeout:30000})
  s=await state();const part=s.plan.parts[0];assert.equal(part.x,-10);assert.equal(part.z,-11);assert(part.deck<water)
  await p.keyboard.press('b')
  await p.waitForFunction(()=>document.querySelector('#workshop').hidden,null,{timeout:30000})
  await click('inventory');await click('craft-fence')
  await p.waitForFunction(()=>document.querySelector('#pack').hidden&&document.querySelector('#shed').textContent.includes('Cerca'),null,{timeout:30000})
  await use(-14.5,-12.75)
  const fenceDispatch=await p.evaluate(()=>({message:document.querySelector('#message').textContent,context:document.querySelector('#context').textContent,state:veredas.state()}))
  try{await p.waitForFunction(()=>veredas.state().buildings.length===1,null,{timeout:30000})}
  catch(error){
   await p.screenshot({path:dir+'/fence-failure.png'}).catch(()=>{})
   console.error('Fence dispatch',JSON.stringify(fenceDispatch))
   throw error
  }
  s=await state();assert(s.buildings[0].y<water);assert.equal(s.buildings[0].kind,'fence')
  assert(Math.hypot(s.buildings[0].x+14.5,s.buildings[0].z+12.75)<.20)
  await walkPosition(p,-14.25,-15.75,.28)
  await p.waitForFunction(deck=>veredas.state().player.grounded&&Math.abs(veredas.state().player.y-deck)<.02,part.deck,{timeout:30000})
  const built=await state()
  assert.equal(built.bag.board,2);assert.equal(built.bag.seed,2);assert(built.beds[0].planted)
  for(const k of ['recipe','generator','matter','removed','climatologyKey'])assert.deepEqual(built[k],loaded[k])
  await p.screenshot({path:dir+'/lowland-crop-floor-fence.png'})
  await click('save');await p.reload()
  await p.waitForFunction(()=>window.veredas?.state().player.grounded&&!veredas.state().pending,null,{timeout:120000})
  const restored=await p.evaluate(()=>veredas.loaded()),stored=await p.evaluate(slot=>JSON.parse(localStorage.getItem(slot)),slot)
  assert.deepEqual(restored,stored)
  for(const k of ['recipe','generator','matter','removed','climatologyKey','bag','buildings','plan'])assert.deepEqual(restored[k],built[k])
  const bed=structuredClone(built.beds[0]);assert(restored.beds[0].last>=bed.last)
  advanceBed(seed,bed,restored.beds[0].last,restored.climatology)
  assert.deepEqual(restored.beds,[bed])
  await p.screenshot({path:dir+'/lowland-reopened.png'})
  receipt.lowland={visited:low.visited,bed:built.beds[0],floor:part,fence:built.buildings[0],support:built.player,
    bag:built.bag,recipe:built.recipe,matterRevision:built.matter.revision,reopenedTick:restored.tick}
 })
 await session(bank,async({p,state,click,use})=>{
  const before=await state()
  await click('till');await use(6.25,3)
  await p.waitForFunction(()=>document.querySelector('#message')?.textContent.includes('margem seca'),null,{timeout:30000})
  const rejected=await state()
  assert.deepEqual(rejected.bag,before.bag);assert.deepEqual(rejected.matter,before.matter);assert.deepEqual(rejected.beds,before.beds)
  await p.screenshot({path:dir+'/river-footprint-rejected.png'})
  await use(5.5,3)
  await p.waitForFunction(()=>veredas.state().beds.length===1,null,{timeout:30000})
  const accepted=await state();assert(accepted.beds[0].y>water)
  await p.screenshot({path:dir+'/dry-bank-accepted.png'})
  receipt.bank={visited:bank.visited,rejected:true,accepted:accepted.beds[0],matterRevision:accepted.matter.revision}
 })
 writeFileSync(dir+'/receipt.json',JSON.stringify(receipt,null,2)+'\n')
 console.log('Veredas dry-footprint browser PASS',JSON.stringify(receipt))
}finally{await browser.close()}
