// Native offline construction UI. The initial valid save is prepared by the
// real resource/crafting APIs; after boot only trusted pointer/key controls
// write state. Catalogue cards never receive a fake material or collider.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {pressControl} from './input.mjs'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const out=resolve(process.env.VEREDAS_PROOF??'dist/construction-catalogue-proof');mkdirSync(out,{recursive:true})
const html=resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html')
const terrain={x:.75,z:2.25},wall={x:.75,z:1.5}
const command=(kind,from)=>({kind,from,to:from,level:0,turn:0})
async function reference(){
 const game=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle()
  for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('axe');game.gather('0:0:3','axe')
  for(let i=0;i<4;i++)game.craft('board')
  const save=w.snapshot()
  assert.equal(save.bag.board,8)
  const floor=game.previewPlan(command('floor',terrain));assert.equal(floor.reason,null);assert.equal(floor.cost,1)
  game.construct(floor)
  const edge=game.previewPlan(command('wall',wall));assert.equal(edge.reason,null);assert.equal(edge.cost,1)
  return save
 }finally{w.dispose()}
}
const save=await reference()
if(process.env.VEREDAS_REFERENCE_ONLY==='1'){console.log('CATALOGUE REFERENCE PASS');process.exit(0)}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const results=[]
async function run(mobile){
 const context=await browser.newContext({viewport:mobile?{width:844,height:390}:{width:1100,height:700},isMobile:mobile,hasTouch:mobile,offline:true,deviceScaleFactor:1})
 const p=await context.newPage(),errors=[],network=[]
 p.setDefaultTimeout(60000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await context.addInitScript(({slot,save})=>{
  if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))
  window.catalogueInputs=[]
  for(const kind of ['pointerdown','pointerup','pointercancel'])document.addEventListener(kind,e=>window.catalogueInputs.push({kind,part:e.target.closest?.('[data-part]')?.dataset.part??'',trusted:e.isTrusted,pointerType:e.pointerType}),true)
 },{slot,save})
 const read=()=>p.evaluate(()=>veredas.state())
 const click=async selector=>mobile?p.locator(selector).tap():pressControl(p,selector,60000)
 const point=async({x,z})=>{
  const q=await p.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
  assert(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',q),'projected target obscured by UI '+JSON.stringify(q))
  return q
 }
 const card=async kind=>{const b=await p.locator('[data-part="'+kind+'"]').boundingBox();assert(b);return {x:b.x+b.width/2,y:b.y+b.height/2}}
 const shot=name=>p.screenshot({path:out+'/'+(mobile?'touch':'desktop')+'-'+name+'.png'})
 const cdp=mobile?await context.newCDPSession(p):null
 const move=async(q,down=false)=>{
  if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:down?'touchStart':'touchMove',touchPoints:[{...q,id:1,radiusX:3,radiusY:3,force:1}]})
  else {await p.mouse.move(q.x,q.y,{steps:down?1:5});if(down)await p.mouse.down()}
 }
 const up=async()=>mobile?cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}):p.mouse.up()
 try{
  await p.goto(pathToFileURL(html).href)
  await p.waitForFunction(()=>window.veredas?.state().player.grounded)
  const initial=await read();assert.equal(initial.bag.board,8);assert.deepEqual(initial.matter,save.matter)
  await click('#architect');await click('#overhead')
  await p.waitForFunction(()=>document.querySelectorAll('#parts .part-preview').length===7&&[...document.querySelectorAll('#parts .part-preview')].every(i=>i.complete&&i.naturalWidth>0))
  assert.equal(await p.locator('#parts [data-finish="glass"]').count(),2,'room and window use real glass')
  assert(await p.evaluate(()=>{const r=document.querySelector('#workshop').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+.5&&r.top>=0&&r.bottom<=innerHeight+.5}))
  await shot('catalogue')
  const from=await card('floor'),to=await point(terrain)
  await move(from,true);await move(to)
  await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'))
  const preview=await read();assert.equal(preview.bag.board,8);assert.equal(preview.plan?.parts.length??0,0)
  await shot('ghost');await up()
  await p.waitForFunction(()=>veredas.state().plan?.parts.length===1)
  const placed=await read();assert.equal(placed.bag.board,7);assert.equal(placed.plan.parts[0].kind,'floor')
  assert.deepEqual([placed.plan.parts[0].x,placed.plan.parts[0].z],[0,1]);assert.deepEqual(placed.matter,initial.matter)
  await shot('placed')
  // Existing occupied cell must not spend anything or add a duplicate.
  await move(await card('floor'),true);await move(await point(terrain))
  await p.waitForFunction(()=>document.querySelector('#estimate').classList.contains('invalid')&&/Encaixe ocupado/.test(document.querySelector('#estimate').textContent))
  await up();await p.waitForTimeout(250)
  let denied=await read();assert.deepEqual(denied.plan,placed.plan);assert.deepEqual(denied.bag,placed.bag)
  // A valid ghost moved back over the catalogue and released is cancelled.
  const wallFrom=await card('wall'),wallTo=await point(wall)
  await move(wallFrom,true);await move(wallTo)
  await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'))
  await move(wallFrom);await up();await p.waitForTimeout(250)
  const cancelled=await read();assert.deepEqual(cancelled.bag,placed.bag);assert.deepEqual(cancelled.plan,placed.plan)
  if(!mobile){
   // The existing click-selection and canvas placement remain usable.
   await click('[data-part="wall"]');await p.mouse.move(wallTo.x,wallTo.y)
   await p.waitForFunction(()=>veredas.estimate()===1)
   await p.mouse.click(wallTo.x,wallTo.y)
   await p.waitForFunction(()=>veredas.state().plan?.parts.length===2)
   assert.equal((await read()).bag.board,6)
   await click('#undo');assert.equal((await read()).bag.board,7)
   await click('#redo');assert.equal((await read()).bag.board,6)
  }
  const final=await read(),edges=await p.evaluate(()=>window.catalogueInputs);await click('#save')
  await p.reload();await p.waitForFunction(()=>window.veredas?.state().player.grounded)
  const reopened=await read();assert.deepEqual(reopened.plan,final.plan);assert.deepEqual(reopened.bag,final.bag);assert.deepEqual(reopened.matter,initial.matter)
  assert(edges.some(e=>e.kind==='pointerdown'&&e.part==='floor'&&e.trusted&&e.pointerType===(mobile?'touch':'mouse')))
  assert(edges.some(e=>e.kind==='pointerup'&&e.part==='floor'&&e.trusted))
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results.push({mobile,initial:initial.bag,preview:preview.bag,placed:placed.plan.parts,denied:denied.bag,cancelled:cancelled.bag,final:final.bag,reopened:reopened.plan,edges,errors,network})
  console.log('CATALOGUE NATIVE PASS',JSON.stringify({mobile,initial:initial.bag.board,placed:placed.bag.board,final:final.bag.board,parts:final.plan.parts.length}))
 }finally{await context.close()}
}
try{await run(false);await run(true);writeFileSync(out+'/receipt.json',JSON.stringify(results,null,2))}finally{await browser.close()}
