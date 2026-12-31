// Mobile portrait normal Veredas editor: valid earned construction checkpoint,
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
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const target={x:.75,z:2.25},key='0/0/1/floor'
const out=resolve(process.env.VEREDAS_PROOF??'dist/material-factory-mobile-proof')
const html=resolve(process.env.VEREDAS_TEST_HTML??'dist/test-veredas.html')
const authored=surfaceRecipe({...materialCatalogue['polished-walnut'].recipe,seed:713,color:'#976844',roughness:.65,normal:1.2,scale:1.5})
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
const context=await browser.newContext({viewport:{width:390,height:844},screen:{width:390,height:844},offline:true,deviceScaleFactor:1,isMobile:true,hasTouch:true}),p=await context.newPage(),errors=[],network=[]
p.setDefaultTimeout(90000)
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await context.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save})
const read=()=>p.evaluate(()=>veredas.state()),receipt=()=>p.evaluate(key=>veredas.constructionFinishReceipt(key,true),key)
const storedPlan=()=>p.evaluate(slot=>JSON.parse(localStorage.getItem(slot)??'null')?.plan??null,slot)
// Actual trusted touch taps. Do not auto-scroll buttons hidden behind the
// panel: a user must be able to see and hit the fixed action footer.
async function click(selector){
 const handle=await p.waitForFunction(query=>{
  const b=document.querySelector(query)
  if(!b||b.disabled)return
  const r=b.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  if(r.width>0&&r.height>0&&x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&b.contains(document.elementFromPoint(x,y)))return [x,y]
 },selector,{timeout:15000}).catch(async e=>{
  console.error('Mobile control unavailable',selector,await p.evaluate(query=>{
   const b=document.querySelector(query),r=b?.getBoundingClientRect(),hit=r&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)
   return {viewport:[innerWidth,innerHeight],target:r?.toJSON(),disabled:b?.disabled,hit:hit?.id||hit?.className,panel:document.querySelector('#finishPanel')?.getBoundingClientRect().toJSON()}
  },selector))
  await p.screenshot({path:out+'/failure-control.png'});throw e
 })
 try{const [x,y]=await handle.jsonValue();await p.touchscreen.tap(x,y)}finally{await handle.dispose()}
}
const touchLayout=()=>p.evaluate(()=>{
 const panel=document.querySelector('#finishPanel'),scroller=panel.querySelector('.finish-scroll'),b=document.querySelector('#finishApply'),r=b.getBoundingClientRect()
 return {viewport:[innerWidth,innerHeight],hasTouch:navigator.maxTouchPoints>0,panel:panel.getBoundingClientRect().toJSON(),apply:r.toJSON(),visible:b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),scroll:{client:scroller.clientHeight,height:scroller.scrollHeight,top:scroller.scrollTop}}
})
const mesh=r=>r.piece.meshes.find(m=>m.slot==='wood')
const hash=bytes=>createHash('sha256').update(Buffer.from(bytes)).digest('hex')
async function boot(){
 await p.waitForFunction(()=>window.veredas?.state().player.grounded&&veredas.state().pending===0)
 await p.waitForFunction(key=>veredas.constructionFinishReceipt(key).piece?.meshes.some(m=>m.slot==='wood'),key)
}
try{
 await p.goto(pathToFileURL(html).href);await boot()
 const initial=await read(),base=await receipt()
 assert.equal(initial.plan.version,1);assert.equal(initial.bag.board,2);assert(!mesh(base).albedo)
 await click('#architect');await click('#overhead');await click('#roofs');await click('#finishMode')
 // The narrower aspect clips the centre of the original floor by one pixel.
 // Choose a visible interior point of the SAME 1.5m square, not a
 // different piece or a moved player/camera. The exact recipe target below
 // continues to require key 0/0/1/floor.
 const at=await p.evaluate(({x,z})=>{
  for(const dx of [0,.375,-.375,.55,-.55])for(const dz of [0,.3,-.3]){
   const q=veredas.screen(x+dx,z+dz)
   if(q.x>8&&q.x<innerWidth-8&&q.y>8&&q.y<innerHeight-8&&document.elementFromPoint(q.x,q.y)?.id==='world')return q
  }
  return null
 },target)
 if(!at)await p.screenshot({path:out+'/failure-target.png'})
 assert(at,'no visible interior point of the actual original floor in portrait')
 await p.touchscreen.tap(at.x,at.y)
 await p.waitForFunction(()=>!document.querySelector('#finishControls').hidden&&[...document.querySelector('#finishSlot').options].some(o=>o.value==='wood'))
 await p.selectOption('#finishSlot','wood')
 await p.selectOption('#finishCatalogue','polished-walnut')
 for(const [id,value] of Object.entries({finishSeed:'713',finishColor:'#976844',finishRoughness:'.65',finishNormal:'1.2',finishScale:'1.5'}))await p.locator('#'+id).fill(value)
 assert(await p.locator('#finishApply').isDisabled())
 await click('#finishGenerate')
 await p.waitForFunction(()=>!document.querySelector('#finishApply').disabled&&document.querySelector('#finishImage').complete&&document.querySelector('#finishImage').naturalWidth===128)
 const preview=await p.evaluate(()=>{
  const image=document.querySelector('#finishImage'),canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight
  const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data)
 })
 assert.deepEqual((await read()).plan,initial.plan,'preview must not commit')
 assert.deepEqual((await read()).bag,initial.bag)
 const layout=await touchLayout()
 assert.equal(layout.hasTouch,true);assert.deepEqual(layout.viewport,[390,844]);assert(layout.visible,'actual Apply footer must be hit-test visible in mobile portrait')
 assert(layout.apply.y>=0&&layout.apply.bottom<=844&&layout.scroll.client>0,'usable scrolling parameters and footer')
 await p.screenshot({path:out+'/01-preview.png'})
 // A changed parameter invalidates rather than silently applying old image.
 await p.locator('#finishSeed').fill('714');assert(await p.locator('#finishApply').isDisabled())
 await p.locator('#finishSeed').fill('713');await click('#finishGenerate')
 await p.waitForFunction(()=>!document.querySelector('#finishApply').disabled)
 await click('#finishApply')
 await p.waitForFunction(key=>veredas.state().plan.version===2&&veredas.constructionFinishReceipt(key).piece?.meshes.some(m=>m.slot==='wood'&&m.hasAlbedo),key)
 const painted=await read(),next=await receipt()
 assert.deepEqual(await storedPlan(),painted.plan,'Apply commits the actual save synchronously')
 const floor=painted.plan.parts.find(q=>q.kind==='floor'),recipeId=floor.finish.wood
 assert.deepEqual(painted.plan.surfaces[recipeId],authored)
 assert.equal(hash(mesh(next).albedo),hash(preview),'actual rendered surface map equals visible swatch source')
 assert.equal(next.piece.root,base.piece.root);assert.equal(mesh(next).geometry,mesh(base).geometry);assert.notEqual(mesh(next).material,mesh(base).material)
 assert.deepEqual(next.terrain,base.terrain);assert.equal(next.structural,base.structural);assert.equal(next.worldRevision,base.worldRevision)
 assert.deepEqual(painted.bag,initial.bag);assert.deepEqual(painted.matter,initial.matter);assert.equal(painted.colliders,initial.colliders)
 await p.screenshot({path:out+'/02-painted.png'})
 await click('#finishClose');await p.waitForFunction(()=>document.querySelector('#finishPanel').hidden&&document.querySelector('#finishMode').getAttribute('aria-pressed')==='false',null,{timeout:15000});await click('#undo');await p.waitForFunction(key=>veredas.state().plan.version===1&&!veredas.constructionFinishReceipt(key).piece.meshes.find(m=>m.slot==='wood').hasAlbedo,key)
 assert.deepEqual(await storedPlan(),initial.plan,'Undo commits the actual save synchronously')
 const undone=await receipt();assert.equal(undone.piece.root,base.piece.root);assert.equal(mesh(undone).material,mesh(base).material);assert.deepEqual(undone.terrain,base.terrain)
 await click('#redo');await p.waitForFunction(key=>veredas.state().plan.version===2&&veredas.constructionFinishReceipt(key).piece.meshes.find(m=>m.slot==='wood').hasAlbedo,key)
 assert.deepEqual((await read()).plan,painted.plan);assert.deepEqual((await read()).bag,initial.bag)
 assert.deepEqual(await storedPlan(),painted.plan,'Redo commits the actual save synchronously')
 await click('#save')
 // A trusted tap dispatch alone does not certify completion of the save
 // handler. Observe its unique success status before initiating navigation.
 await p.waitForFunction(()=>document.querySelector('#message').textContent==='Propriedade salva',null,{timeout:15000})
 assert.deepEqual(await storedPlan(),painted.plan,'explicit Save preserves the exact painted document before reload')
 await p.reload();await boot()
 assert.deepEqual(await storedPlan(),painted.plan,'reloaded persistent document equals the exact painted plan')
 const reopened=await read(),restored=await receipt()
 assert.deepEqual(reopened.plan,painted.plan);assert.deepEqual(reopened.bag,initial.bag);assert.deepEqual(reopened.matter,initial.matter)
 assert.equal(hash(mesh(restored).albedo),hash(preview))
 await p.screenshot({path:out+'/03-reopened.png'})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const summary={seed,key,layout,recipe:authored,albedo:hash(preview),geometry:[mesh(base).geometry,mesh(next).geometry],material:[mesh(base).material,mesh(next).material],terrain:base.terrain,colliders:initial.colliders,bag:initial.bag,painted:painted.plan,reopened:reopened.plan,errors,network}
 writeFileSync(out+'/receipt.json',JSON.stringify(summary,null,2));console.log('MATERIAL FACTORY MOBILE TOUCH PASS',JSON.stringify({seed,key,albedo:summary.albedo,geometry:summary.geometry,material:summary.material,bag:summary.bag}))
}finally{await browser.close()}
