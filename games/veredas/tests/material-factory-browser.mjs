// Offline normal Veredas editor: valid earned construction checkpoint,
// native UI only, actual PBR Canvas2D swatch versus actual mesh albedo bytes.
// The fixture does not set game state or renderer quality after navigation.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {pressControl} from './input.mjs'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const target={x:.75,z:2.25},key='0/0/1/floor'
const out=resolve(process.env.VEREDAS_PROOF??'dist/material-factory-proof')
const html=resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html')
const finishId=process.env.VEREDAS_FINISH_ID??'polished-walnut'
const authored=surfaceRecipe({...materialCatalogue[finishId].recipe,seed:713,color:'#976844',roughness:.65,normal:1.2,scale:1.5})
async function reference(){
 const game=await farm(generate(seed,{climatologyKey:'regional-v1'})),w=game.world
 try{
  await game.settle();for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
  game.craft('axe');game.gather('0:0:3','axe');for(let i=0;i<4;i++)game.craft('board')
  const r=game.previewPlan({kind:'room',from:target});assert.equal(r.reason,null,r.reason);game.construct(r)
  assert.equal(w.data.bag.board,2);assert(game.pieces().some(p=>p.key===key&&p.finishSlots.includes('wood')))
  return w.snapshot()
 }finally{w.dispose()}
}
const save=await reference()
if(process.env.VEREDAS_REFERENCE_ONLY==='1'){console.log('MATERIAL FACTORY REFERENCE PASS');process.exit(0)}
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
const context=await browser.newContext({viewport:{width:1100,height:700},offline:true,deviceScaleFactor:1}),p=await context.newPage(),errors=[],network=[]
p.setDefaultTimeout(90000)
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await context.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save})
const read=()=>p.evaluate(()=>veredas.state()),receipt=()=>p.evaluate(key=>veredas.constructionFinishReceipt(key,true),key)
const storedPlan=()=>p.evaluate(slot=>JSON.parse(localStorage.getItem(slot)??'null')?.plan??null,slot)
const click=selector=>pressControl(p,selector,90000)
let projected=null
const mesh=r=>r.piece.meshes.find(m=>m.slot==='wood')
const hash=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex')
// Observe native event delivery without delaying or retrying the click.
await p.addInitScript(()=>{
 const snapshot=(includeState=false)=>{
  const el=id=>document.getElementById(id),button=id=>({pressed:el(id)?.getAttribute('aria-pressed'),hidden:el(id)?.hidden,disabled:el(id)?.disabled})
  const s=includeState?window.veredas?.state():null,visible=window.veredas?.visibility()
  return {time:performance.now(),tick:s?.tick,player:s?.player,design:document.body?.classList.contains('design'),
   architect:button('architect'),overhead:button('overhead'),roofs:button('roofs'),finishMode:button('finishMode'),
   workshop:el('workshop')?.dataset?{...el('workshop').dataset}:null,finishPanel:el('finishPanel')?.hidden,finishControls:el('finishControls')?.hidden,
   target:el('finishTarget')?.textContent,slot:el('finishSlot')?.value,slots:[...(el('finishSlot')?.options??[])].map(o=>o.value),
   status:el('finishStatus')?.textContent,applyDisabled:el('finishApply')?.disabled,visible}
 }
 const rows=[];window.__materialFactoryFixture={snapshot,rows,flatFrame:null}
 for(const type of ['pointerdown','pointerup','click'])window.addEventListener(type,e=>{
  if(rows.length>=60)rows.shift()
  rows.push({type,trusted:e.isTrusted,id:e.target?.id,closest:e.target?.closest?.('button')?.id,point:[e.clientX,e.clientY],...snapshot()})
 },true)
})
async function boot(){
 await p.waitForFunction(()=>window.veredas?.state().player.grounded&&veredas.state().pending===0)
 await p.waitForFunction(key=>veredas.constructionFinishReceipt(key).piece?.meshes.some(m=>m.slot==='wood'),key)
}
try{
 await p.goto(pathToFileURL(html).href);await boot()
 const initial=await read(),base=await receipt()
 assert.equal(base.bakeCache.entries,0);assert.equal(initial.plan.version,1);assert.equal(initial.bag.board,2);assert(!mesh(base).albedo)
 await click('#architect');await click('#overhead');await click('#roofs');await click('#finishMode')
 // Button state changes synchronously, but the camera, cutaway, and
 // renderedLevel become authoritative on the next draw. Admit exactly
 // one native click only after two stable actual flat-camera observations.
 await p.waitForFunction(({key,target})=>{
  const by=id=>document.getElementById(id),pressed=id=>by(id)?.getAttribute('aria-pressed')
  const v=veredas.visibility(),plane=Number(by('workshop').dataset.planeY),[x,y,z]=v.position
  const center=veredas.screen(x,z),at=veredas.screen(target.x,target.z)
  const valid=document.body.classList.contains('design')&&pressed('architect')==='true'&&pressed('overhead')==='true'&&
   pressed('roofs')==='false'&&pressed('finishMode')==='true'&&by('floorLevel').textContent==='Térreo'&&
   Number.isFinite(plane)&&Math.abs(y-plane-14)<1e-5&&Math.abs(center.x-innerWidth/2)<1&&Math.abs(center.y-innerHeight/2)<1&&
   v.parts.some(p=>p.key===key&&p.visible)&&v.parts.some(p=>p.kind==='roof')&&v.parts.filter(p=>p.kind==='roof').every(p=>!p.visible)&&
   at.x>0&&at.x<innerWidth&&at.y>0&&at.y<innerHeight
  const prior=window.__materialFactoryFixture.flatFrame
  window.__materialFactoryFixture.flatFrame=valid?{x,y,z,px:at.x,py:at.y}:null
  return valid&&prior&&Math.hypot(x-prior.x,y-prior.y,z-prior.z)<.001&&Math.hypot(at.x-prior.px,at.y-prior.py)<.1
 },{key,target})
 const at=await p.evaluate(({x,z})=>veredas.screen(x,z),target);projected=at
 assert(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',at),'native projected floor target unobscured '+JSON.stringify(at))
 await p.mouse.click(at.x,at.y)
 await p.waitForFunction(()=>!document.querySelector('#finishControls').hidden&&[...document.querySelector('#finishSlot').options].some(o=>o.value==='wood'))
 await p.selectOption('#finishSlot','wood')
 await p.selectOption('#finishCatalogue',finishId)
 for(const [id,value] of Object.entries({finishSeed:'713',finishColor:'#976844',finishRoughness:'.65',finishNormal:'1.2',finishScale:'1.5'}))await p.locator('#'+id).fill(value)
 assert(await p.locator('#finishApply').isDisabled())
 await click('#finishGenerate')
 await p.waitForFunction(()=>!document.querySelector('#finishApply').disabled&&document.querySelector('#finishImage').complete&&document.querySelector('#finishImage').naturalWidth===128)
 const preview=await p.evaluate(()=>{
  const image=document.querySelector('#finishImage'),canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight
  const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data)
 })
 const generation1=(await receipt()).bakeCache
 assert.equal(generation1.writes,1);assert.equal(generation1.hits,0);assert.equal(generation1.bytes,196608)
 assert.deepEqual((await read()).plan,initial.plan,'preview must not commit')
 assert.deepEqual((await read()).bag,initial.bag)
 await p.screenshot({path:out+'/01-preview.png'})
 // A changed parameter invalidates rather than silently applying old image.
 await p.locator('#finishSeed').fill('714');assert(await p.locator('#finishApply').isDisabled())
 await p.locator('#finishSeed').fill('713');await click('#finishGenerate')
 await p.waitForFunction(()=>!document.querySelector('#finishApply').disabled)
 const generation2=(await receipt()).bakeCache
 // Regenerating identical input hits the existing PNG LRU, so no bake or
 // CPU-cache lookup is needed until the actual Apply transaction.
 assert.deepEqual(generation2,generation1)
 await click('#finishApply')
 await p.waitForFunction(key=>veredas.state().plan.version===2&&veredas.constructionFinishReceipt(key).piece?.meshes.some(m=>m.slot==='wood'&&m.hasAlbedo),key)
 const painted=await read(),next=await receipt()
 assert.deepEqual(await storedPlan(),painted.plan,'Apply commits the actual save synchronously')
 const floor=painted.plan.parts.find(q=>q.kind==='floor'),recipeId=floor.finish.wood
 assert.deepEqual(painted.plan.surfaces[recipeId],authored)
 assert.equal(next.bakeCache.writes,1);assert.equal(next.bakeCache.hits,1);assert.equal(next.bakeCache.bytes,196608)
 assert.equal(hash(mesh(next).albedo),hash(preview),'actual rendered surface map equals visible swatch source')
 assert.equal(next.piece.root,base.piece.root);assert.equal(mesh(next).geometry,mesh(base).geometry);assert.notEqual(mesh(next).material,mesh(base).material)
 assert.deepEqual(next.terrain,base.terrain);assert.equal(next.structural,base.structural);assert.equal(next.worldRevision,base.worldRevision)
 assert.deepEqual(painted.bag,initial.bag);assert.deepEqual(painted.matter,initial.matter);assert.equal(painted.colliders,initial.colliders)
 await p.screenshot({path:out+'/02-painted.png'})
 await click('#undo');await p.waitForFunction(key=>veredas.state().plan.version===1&&!veredas.constructionFinishReceipt(key).piece.meshes.find(m=>m.slot==='wood').hasAlbedo,key)
 assert.deepEqual(await storedPlan(),initial.plan,'Undo commits the actual save synchronously')
 const undone=await receipt();assert.equal(undone.bakeCache.writes,1);assert.equal(undone.bakeCache.hits,1);assert.equal(undone.piece.pool.bytes,0);assert.equal(undone.piece.root,base.piece.root);assert.equal(mesh(undone).material,mesh(base).material);assert.deepEqual(undone.terrain,base.terrain)
 await click('#redo');await p.waitForFunction(key=>veredas.state().plan.version===2&&veredas.constructionFinishReceipt(key).piece.meshes.find(m=>m.slot==='wood').hasAlbedo,key)
 assert.deepEqual((await read()).plan,painted.plan);assert.deepEqual((await read()).bag,initial.bag)
 assert.deepEqual(await storedPlan(),painted.plan,'Redo commits the actual save synchronously')
 const redone=await receipt();assert.equal(redone.bakeCache.writes,1);assert.equal(redone.bakeCache.hits,2)
 await click('#save')
 // A trusted click dispatch alone does not certify the save handler.
 await p.waitForFunction(()=>document.querySelector('#message').textContent==='Propriedade salva',null,{timeout:15000})
 assert.deepEqual(await storedPlan(),painted.plan,'explicit Save preserves the exact painted document before reload')
 await p.reload();await boot()
 assert.deepEqual(await storedPlan(),painted.plan,'reloaded persistent document equals the exact painted plan')
 const reopened=await read(),restored=await receipt()
 assert.deepEqual(reopened.plan,painted.plan);assert.deepEqual(reopened.bag,initial.bag);assert.deepEqual(reopened.matter,initial.matter)
 assert.equal(hash(mesh(restored).albedo),hash(preview));assert.equal(restored.bakeCache.writes,1);assert.equal(restored.bakeCache.hits,0)
 await p.screenshot({path:out+'/03-reopened.png'})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const summary={seed,key,recipe:authored,albedo:hash(preview),geometry:[mesh(base).geometry,mesh(next).geometry],material:[mesh(base).material,mesh(next).material],terrain:base.terrain,colliders:initial.colliders,bag:initial.bag,painted:painted.plan,reopened:reopened.plan,bakeCache:[base.bakeCache,generation1,generation2,next.bakeCache,undone.bakeCache,redone.bakeCache,restored.bakeCache],errors,network}
 writeFileSync(out+'/receipt.json',JSON.stringify(summary,null,2));console.log('MATERIAL FACTORY NATIVE PASS',JSON.stringify({seed,key,albedo:summary.albedo,geometry:summary.geometry,material:summary.material,bag:summary.bag}))
}catch(error){
 const diagnostic={error:String(error?.stack??error),projected,errors,network}
 try{diagnostic.observed=await p.evaluate(()=>({snapshot:window.__materialFactoryFixture?.snapshot(true),events:window.__materialFactoryFixture?.rows}))}catch(e){diagnostic.readError=String(e)}
 try{await p.screenshot({path:out+'/failure.png',timeout:10000})}catch(e){diagnostic.screenshotError=String(e)}
 writeFileSync(out+'/failure.json',JSON.stringify(diagnostic,null,2));console.error('MATERIAL FACTORY NATIVE FAILURE',JSON.stringify(diagnostic))
 throw error
}finally{await browser.close()}
