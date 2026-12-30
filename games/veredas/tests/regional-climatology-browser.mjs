// Actual normal renderer/controls, no live-state mutations. Dry/wet are test
// build diagnostics only. A/B starts from legal fixed-step CPU-created saves
// of identical seed and position, avoiding a 30-second software GPU idle.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
const seed=4172,dir=process.env.VEREDAS_PROOF??'dist/veredas-climatology',html=process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'
const oldSlot=`travessia:veredas:2:${seed}`,slot=key=>`travessia:veredas:3:${seed}:${key}`
const old=JSON.stringify(generate(seed)),url=key=>{const u=pathToFileURL(html);u.searchParams.set('seed',seed);u.searchParams.set('climatology',key);return u.href}
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader','--enable-webgl']})
async function legitimateSave(key,tick){
 const g=await farm(generate(seed,{climatologyKey:key}));try{await g.settle();while(g.world.data.tick<tick){g.update();assert(g.world.step(0,0))}return g.world.snapshot()}finally{g.world.dispose()}
}
async function session(key,save){
 const ctx=await browser.newContext({viewport:{width:960,height:540}}),p=await ctx.newPage(),errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await ctx.addInitScript(({oldSlot,old,slot,save})=>{if(localStorage.getItem(oldSlot)===null)localStorage.setItem(oldSlot,old);if(save&&localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{oldSlot,old,slot:slot(key),save})
 await p.goto(url(key));await p.waitForFunction(()=>window.veredas?.state().player.grounded,null,{timeout:120000})
 const read=()=>p.evaluate(()=>({state:veredas.state(),ecology:veredas.ecology(),view:veredas.visibility()}))
 return {p,ctx,read,errors,network}
}
try{
 const comparisons=[]
 for(const key of ['dry-v1','wet-v1']){
  const save=await legitimateSave(key,1800),s=await session(key,save)
  try{
   await s.p.waitForFunction(()=>veredas.state().tick>=1920,null,{timeout:120000})
   const r=await s.read();assert(r.state.tick>=1920&&r.state.tick<2100)
   assert(r.state.player.grounded&&r.state.colliders===9)
   assert.equal(r.state.climatologyKey,key);assert.equal(await s.p.evaluate(k=>localStorage.getItem(k),oldSlot),old)
   await s.p.screenshot({path:`${dir}/${key}.png`})
   const end=await s.read();assert(end.state.tick-r.state.tick<180)
   assert.deepEqual(s.errors,[]);assert.deepEqual(s.network,[])
   comparisons.push(r)
  }finally{await s.ctx.close()}
 }
 const [dry,wet]=comparisons
 assert(Math.abs(dry.state.tick-wet.state.tick)<=120)
 assert(Math.hypot(dry.state.player.x-wet.state.player.x,dry.state.player.z-wet.state.player.z)<.03)
 assert(Math.hypot(...dry.view.position.map((v,i)=>v-wet.view.position[i]))<.15)
 assert(dry.state.weather.rain<.05&&wet.state.weather.rain>.40)
 assert(wet.ecology.trees.length>dry.ecology.trees.length&&wet.state.climatology.precipitation[0]>.8)
 const s=await session('regional-v1',null)
 try{
  const start=await s.read();assert.equal(start.state.version,3)
  async function walk(key,condition){await s.p.keyboard.down(key);try{await s.p.waitForFunction(condition,null,{timeout:180000})}finally{await s.p.keyboard.up(key)}}
  await walk('w',()=>veredas.state().player.z < -31)
  await s.p.waitForFunction(()=>veredas.state().pending===0&&veredas.state().colliders===9)
  const away=await s.read();assert.notEqual(away.ecology.origin[1],start.ecology.origin[1]);assert(!away.state.active.includes('0,0'))
  await s.p.screenshot({path:`${dir}/regional-away.png`})
  await walk('s',()=>veredas.state().player.z>2.5)
  await s.p.waitForFunction(()=>veredas.state().pending===0&&veredas.state().colliders===9)
  const returned=await s.read();assert(returned.state.active.includes('0,0')&&returned.state.colliders===9)
  await s.p.screenshot({path:`${dir}/regional-returned.png`})
  await s.p.reload();await s.p.waitForFunction(()=>window.veredas?.state().player.grounded,null,{timeout:120000})
  const reopened=await s.read(),loaded=await s.p.evaluate(()=>veredas.loaded())
  assert.deepEqual(loaded.climatology,returned.state.climatology);assert.equal(loaded.climatologyKey,'regional-v1');assert(loaded.tick>=returned.state.tick)
  assert(Math.hypot(loaded.player.x-returned.state.player.x,loaded.player.z-returned.state.player.z)<.5)
  assert.deepEqual(loaded.matter,returned.state.matter);assert.equal(await s.p.evaluate(k=>localStorage.getItem(k),oldSlot),old)
  assert.deepEqual(s.errors,[]);assert.deepEqual(s.network,[])
  writeFileSync(`${dir}/proof.json`,JSON.stringify({comparisons,route:{start,away,returned,reopened,loaded},errors:s.errors,network:s.network},null,2)+'\n')
  console.log('Veredas climatology actual browser PASS',comparisons.map(x=>({key:x.state.climatologyKey,tick:x.state.tick,rain:x.state.weather.rain,trees:x.ecology.trees.length})),{start:start.state.player,away:away.state.player,returned:returned.state.player})
 }finally{await s.ctx.close()}
}finally{await browser.close()}
