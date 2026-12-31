// Exact authored building and paid recipe transaction produced by the real
// Game. All camera changes below use trusted keys/wheel, not test-state writes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1',key='0/1/1/edge1',recipe=materialCatalogue['split-oak'].recipe
const html=resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html'),out=resolve(process.env.VEREDAS_PROOF??'dist/material-detail-residency')
const hash=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex')
const pool=surfacePool({budgetBytes:surfaceBytes(0)+surfaceBytes(2)}),low=pool.acquire(recipe,0),high=pool.acquire(recipe,2)
const expected=[hash(low.material.map.image.data),hash(high.material.map.image.data)];low.release();high.release();pool.dispose()
const game=await farm(generate(seed,{climatologyKey:'regional-v1'})),world=game.world
let save
try{
 await game.settle();for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
 game.craft('axe');game.gather('0:0:3','axe');for(let i=0;i<4;i++)game.craft('board')
 const r=game.previewPlan({kind:'room',from:{x:.75,z:2.25}});assert.equal(r.reason,null);game.construct(r)
 const piece=game.pieces().find(p=>p.key===key);assert(piece?.finishSlots.includes('wall'))
 const paint=game.previewPlan({kind:'finish',key,level:piece.level,slot:'wall',recipe});assert.equal(paint.reason,null);game.construct(paint)
 save=world.snapshot()
}finally{world.dispose()}
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
const results={}
try{
 for(const adaptive of [false,true]){
  const label=adaptive?'B':'A',context=await browser.newContext({offline:true,viewport:{width:1100,height:700},deviceScaleFactor:1}),p=await context.newPage(),errors=[],network=[]
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await context.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save})
  const receipt=()=>p.evaluate(key=>({r:veredas.constructionFinishReceipt(key,true),state:veredas.state(),visibility:veredas.visibility()}),key)
  const mesh=r=>r.r.piece.meshes.find(m=>m.slot==='wall')
  async function expectWidth(width){await p.waitForFunction(({key,width})=>veredas.constructionFinishReceipt(key)?.piece?.meshes.find(m=>m.slot==='wall')?.width===width,{key,width},{timeout:90000})}
  async function frames(n){return p.evaluate(n=>new Promise(resolve=>{const samples=[];let last=performance.now();function frame(now){samples.push(now-last);last=now;if(samples.length<n)requestAnimationFrame(frame);else resolve(samples)}requestAnimationFrame(frame)}),n)}
  async function boot(){await p.goto(pathToFileURL(html).href+(adaptive?'?finishDetail=1':''));await p.waitForFunction(()=>window.veredas?.state().player.grounded&&veredas.state().pending===0);await expectWidth(128)}
  await boot();const far=await receipt();assert.equal(hash(mesh(far).albedo),expected[0]);await p.screenshot({path:out+'/'+label+'-far.png'})
  await p.keyboard.press('v');await p.mouse.move(550,350);await p.mouse.wheel(0,-500)
  // Same trusted observer transition. The adaptive arm must really request
  // and publish, never merely leave the original resolution in place.
  await expectWidth(adaptive?512:128);const timings=await frames(24);const close=await receipt();assert.equal(hash(mesh(close).albedo),expected[adaptive?1:0]);await p.screenshot({path:out+'/'+label+'-near.png'})
  await p.keyboard.press('v');await p.mouse.wheel(0,500)
  await expectWidth(128);await frames(8);const back=await receipt();assert.equal(mesh(back).material,mesh(far).material);assert.equal(hash(mesh(back).albedo),expected[0])
  for(const x of [close,back]){
   assert.equal(mesh(x).geometry,mesh(far).geometry);assert.equal(x.r.piece.root,far.r.piece.root);assert.deepEqual(x.r.terrain,far.r.terrain)
   assert.deepEqual(x.state.plan,far.state.plan);assert.deepEqual(x.state.bag,far.state.bag);assert.deepEqual(x.state.matter,far.state.matter);assert.equal(x.state.colliders,far.state.colliders)
  }
  if(adaptive){assert.equal(close.r.piece.detailPool.bytes,surfaceBytes(2));assert.equal(close.r.piece.detail.committed,1);assert.equal(back.r.piece.detailPool.bytes,0)}
  else assert.equal(close.r.piece.detail,undefined)
  await p.screenshot({path:out+'/'+label+'-returned.png'})
  await p.reload();await p.waitForFunction(()=>window.veredas?.state().player.grounded&&veredas.state().pending===0);await expectWidth(128);const reopened=await receipt();assert.deepEqual(reopened.state.plan,save.plan);assert.equal(hash(mesh(reopened).albedo),expected[0])
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results[label]={expected,far:far.r.piece.detail,close:close.r.piece.detail,back:back.r.piece.detail,camera:[far.visibility.position,close.visibility.position,back.visibility.position],widths:[mesh(far).width,mesh(close).width,mesh(back).width],timings,errors,network}
  await context.close()
 }
 writeFileSync(out+'/receipt.json',JSON.stringify(results,null,2));console.log('MATERIAL DETAIL RESIDENCY NATIVE PASS',JSON.stringify(results))
}finally{await browser.close()}
