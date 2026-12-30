// Actual normal entry point, isolated browser storage. Prepared legacy saves
// are made by native world edit; no runtime game-state injection.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
const seed=4172,v1=`travessia:veredas:1:${seed}`,v2=`travessia:veredas:2:${seed}`,v3=`travessia:veredas:3:${seed}:regional-v1`
const dir=process.env.VEREDAS_PROOF??'dist/veredas-default-climatology',html=process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'
const url=opts=>{const u=pathToFileURL(html);u.searchParams.set('seed',seed);for(const [k,v] of Object.entries(opts??{}))u.searchParams.set(k,v);return u.href}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader','--enable-webgl']})
mkdirSync(dir,{recursive:true});const receipt={}
async function legitimateLegacy(){const g=await farm(generate(seed));try{await g.settle();const w=g.world;w.edit({center:w.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6});return w.snapshot()}finally{g.world.dispose()}}
async function session(entries,fn){
 const ctx=await browser.newContext({viewport:{width:960,height:540},offline:true}),p=await ctx.newPage(),errors=[],network=[]
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await ctx.addInitScript(entries=>{for(const [k,v] of entries)if(localStorage.getItem(k)===null)localStorage.setItem(k,v)},entries)
 const boot=async(opts)=>{await p.goto(url(opts));await p.waitForFunction(()=>window.veredas?.state().player.grounded,null,{timeout:120000});return p.evaluate(()=>veredas.loaded())}
 const stored=k=>p.evaluate(k=>localStorage.getItem(k),k)
 const save=async k=>{await p.locator('#save').click();await p.waitForFunction(k=>localStorage.getItem(k)!==null,k);return JSON.parse(await stored(k))}
 try{await fn({p,boot,stored,save});assert.deepEqual(errors,[]);assert.deepEqual(network,[])}finally{await ctx.close()}
}
try{
 await session([],async({p,boot,stored,save})=>{
  const fresh=await boot();assert.equal(fresh.version,3);assert.equal(fresh.climatologyKey,'regional-v1');assert.equal(await stored(v2),null)
  const saved=await save(v3);assert.equal(saved.climatologyKey,'regional-v1')
  await p.reload();await p.waitForFunction(()=>window.veredas?.state().player.grounded,null,{timeout:120000})
  const loaded=await p.evaluate(()=>veredas.loaded());assert.deepEqual(loaded.climatology,fresh.climatology);assert(loaded.tick>=saved.tick);assert.equal(await stored(v2),null)
  await p.screenshot({path:`${dir}/fresh-regional.png`});receipt.fresh={version:fresh.version,climatology:fresh.climatology,loadedTick:loaded.tick}
 })
 const legacy=await legitimateLegacy(),regional=generate(seed,{climatologyKey:'regional-v1'})
 await session([[v2,JSON.stringify(legacy)],[v3,JSON.stringify(regional)]],async({p,boot,stored,save})=>{
  const ordinary=await boot();assert.equal(ordinary.version,2);assert.equal(Object.hasOwn(ordinary,'climatology'),false);assert.deepEqual(ordinary.matter,legacy.matter);assert.equal(await stored(v3),JSON.stringify(regional))
  await p.screenshot({path:`${dir}/existing-legacy.png`})
  const explicit=await boot({climatology:'regional-v1'});assert.equal(explicit.version,3);assert.equal(explicit.climatologyKey,'regional-v1')
  const oldBytes=await stored(v2);assert.deepEqual(JSON.parse(oldBytes).matter,legacy.matter);await save(v3);assert.equal(await stored(v2),oldBytes)
  receipt.coexistence={ordinary:ordinary.version,explicit:explicit.version,legacyCargo:legacy.matter.carried.length}
 })
 const legacyV1={...legacy,version:1,matter:{...legacy.matter,version:1}};delete legacyV1.recipe;delete legacyV1.matter.recipeKey
 await session([[v1,JSON.stringify(legacyV1)]],async({boot,stored,save})=>{
  const imported=await boot({import:'v1'});assert.equal(imported.version,2);assert.equal(Object.hasOwn(imported,'climatology'),false)
  assert.deepEqual(imported.matter,legacy.matter);await save(v2);assert.equal(await stored(v1),JSON.stringify(legacyV1));assert.equal(await stored(v3),null);receipt.imported={version:imported.version,cargo:imported.matter.carried.length}
 })
 await session([[v2,'{broken']],async({p,stored})=>{
  await p.goto(url());await p.waitForFunction(()=>document.querySelector('#loading')?.textContent.includes('preservado'))
  assert.equal(await stored(v2),'{broken');assert.equal(await stored(v3),null);receipt.invalid='preserved'
 })
 writeFileSync(`${dir}/proof.json`,JSON.stringify(receipt,null,2)+'\n');console.log('Veredas default routing browser PASS',JSON.stringify(receipt))
}finally{await browser.close()}
