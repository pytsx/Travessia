// Real offline workshop opened from a physical upper landing. The save
// comes from native construction/crafting and KCC walking/jumping up its
// actual stairs; after boot only real browser inputs alter the world.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {pressControl} from './input.mjs'
const out=resolve(process.env.VEREDAS_PROOF??'dist/construction-datum-proof');mkdirSync(out,{recursive:true})
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const target={x:.75,z:3.03}
async function reference(){
 const g=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=g.world
 try{
  await g.settle()
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe');g.gather('0:0:3','axe');for(let i=0;i<4;i++)g.craft('board')
  for(const command of [
   {kind:'floor',from:{x:-2.25,z:3.75},to:{x:.75,z:3.75}},
   {kind:'wall',from:{x:-2.25,z:3},turn:0},
   {kind:'stairs',from:{x:-2.25,z:3.75},turn:0},
   {kind:'floor',from:{x:.75,z:3.75},level:1},
  ]){const shown=g.previewPlan(command);assert.equal(shown.reason,null);g.construct(shown)}
  const route=[]
  async function go(x,z,jump=false){
   let i=0
   for(;i<500;i++){
    const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
    if(d<.06)break
    if(i%18===0)await g.settle()
    const k=Math.min(.05,d)/d
    if(!w.step(dx*k,dz*k,jump&&i===0))await g.settle()
   }
   assert(i<500,'native staircase approach blocked')
   for(let j=0;j<30;j++)assert(w.step(0,0))
   route.push({x,z,jump,actual:{...w.player},tick:w.data.tick})
  }
  await go(3,5.25);await go(-3.7,5.25);await go(-3.7,3.75);await go(-2.3,3.75,true);await go(.75,3.75)
  const lower=g.plan().doc.parts.find(p=>p.kind==='floor'&&p.level===0).deck,upper=g.plan().doc.parts.find(p=>p.kind==='floor'&&p.level===1).deck
  assert(w.player.grounded&&Math.abs(w.player.y-upper)<.003&&Math.abs(w.player.x-.75)<.08)
  const save=w.snapshot();assert.equal(save.bag.board,2)
  for(const level of [0,1]){const p=g.previewPlan({kind:'wall',from:target,level,turn:0});assert.equal(p.reason,null);assert.equal(p.cost,1)}
  assert.equal(g.previewPlan({kind:'floor',from:{x:-.75,z:3.75},level:1}).reason,'Reserve o vão da escada')
  return {save,route,lower,upper}
 }finally{w.dispose()}
}
const ref=await reference();writeFileSync(out+'/reference.json',JSON.stringify(ref,null,2))
if(process.env.VEREDAS_REFERENCE_ONLY==='1'){console.log('STAIRCASE REFERENCE PASS',JSON.stringify({lower:ref.lower,upper:ref.upper,player:ref.save.player}));process.exit(0)}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
const p=await browser.newPage({viewport:{width:1200,height:800},offline:true}),errors=[],network=[],receipts=[]
p.setDefaultTimeout(60000)
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await p.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save:ref.save})
const read=()=>p.evaluate(()=>veredas.state()),click=id=>pressControl(p,id,60000)
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,JSON.stringify({a,b}))
async function layer(level){
 const deck=level?ref.upper:ref.lower
 await p.waitForFunction(({level,deck})=>{
  const d=document.querySelector('#workshop').dataset
  return document.querySelector('#floorLevel').textContent===(level?'Pavimento 2':'Térreo')&&Math.abs(+d.planeY-deck)<1e-6
 },{level,deck})
 const receipt=await p.evaluate(()=>({grid:{...document.querySelector('#workshop').dataset},visible:veredas.visibility().parts.filter(p=>p.visible).map(p=>p.key),player:veredas.state().player}))
 near(+receipt.grid.planeY,deck);near(+receipt.grid.gridY,deck+.025)
 near(JSON.parse(receipt.grid.reference).deck,ref.lower)
 assert.equal(receipt.visible.includes('1/0/2/floor'),!!level)
 assert(receipt.player.grounded&&Math.abs(receipt.player.y-ref.upper)<.003)
 receipts.push({name:'layer-'+level,...receipt})
 await p.screenshot({path:out+'/layer-'+level+'.png'})
}
async function aim(q){
 const point=await p.evaluate(({x,z})=>veredas.screen(x,z),q)
 assert(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',point),'world target obstructed '+JSON.stringify(point))
 await p.mouse.move(point.x,point.y)
 return point
}
try{
 await p.goto(pathToFileURL(resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html')).href)
 await p.waitForFunction(()=>window.veredas?.state().player.grounded)
 const initial=await read();assert(Math.abs(initial.player.y-ref.upper)<.003);assert.deepEqual(initial.plan,ref.save.plan)
 await p.keyboard.press('b')
 await click('#overhead');await layer(0)
 // The same xz wall belongs to distinct authoritative floor levels.
 await click('[data-part="wall"]')
 let point=await aim(target)
 await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'))
 await p.mouse.click(point.x,point.y)
 await p.waitForFunction(()=>veredas.state().plan.parts.some(p=>p.kind==='wall'&&p.level===0&&p.x===0&&p.z===2))
 assert.equal((await read()).bag.board,1)
 await click('#floorLevel');await layer(1)
 // Keep the stair void truly protected even with corrected editor plane.
 await click('[data-part="floor"]');await aim({x:-.75,z:3.75})
 await p.waitForFunction(()=>document.querySelector('#estimate').classList.contains('invalid')&&document.querySelector('#estimate').textContent==='Reserve o vão da escada')
 const beforeVeto=await read()
 await p.screenshot({path:out+'/stair-veto.png'})
 point=await aim({x:-.75,z:3.75});await p.mouse.click(point.x,point.y)
 assert.deepEqual((await read()).plan,beforeVeto.plan);assert.deepEqual((await read()).bag,beforeVeto.bag)
 await click('[data-part="wall"]');point=await aim(target)
 await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'))
 await p.mouse.click(point.x,point.y)
 await p.waitForFunction(()=>veredas.state().plan.parts.some(p=>p.kind==='wall'&&p.level===1&&p.x===0&&p.z===2))
 const placed=await read();assert.equal(placed.bag.board??0,0)
 await click('#floorLevel');await layer(0);await click('#floorLevel');await layer(1)
 await p.keyboard.press('b');await click('#save');await p.reload();await p.waitForFunction(()=>window.veredas?.state().player.grounded)
 const reopened=await read();assert.deepEqual(reopened.plan,placed.plan);assert.deepEqual(reopened.bag,placed.bag);assert.deepEqual(reopened.matter,initial.matter)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(out+'/receipt.json',JSON.stringify({lower:ref.lower,upper:ref.upper,receipts,placed:placed.plan,reopened:reopened.plan,errors,network},null,2))
 console.log('CONSTRUCTION DATUM NATIVE PASS',JSON.stringify({lower:ref.lower,upper:ref.upper,groundAndUpperWalls:2,stairVeto:true,player:reopened.player}))
}finally{await browser.close()}
