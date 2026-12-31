// Native resource lifecycle witness; production Studio, trusted Play,
// document, pointer/keyboard input. No private authoring state mutation.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
const out=resolve(process.env.ECO_LIFECYCLE_OUT??'dist/ecology-lifecycle')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const context=await browser.newContext({viewport:{width:1180,height:760},offline:true,acceptDownloads:true})
const p=await context.newPage(),errors=[],external=[],receipt={}
p.setDefaultTimeout(30000)
p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
// Record the actual two 896px cartographic backing stores; the bed is
// detached by design. Keep their real objects to verify reset/reuse.
await p.addInitScript(()=>{
 const get=HTMLCanvasElement.prototype.getContext,tracked=new Set()
 HTMLCanvasElement.prototype.getContext=function(kind,...args){
  if(kind==='2d'&&this.width===896&&this.height===896)tracked.add(this)
  return get.call(this,kind,...args)
 }
 window.ecologyBacking=()=>[...tracked].map(c=>({id:c.id,width:c.width,height:c.height,connected:c.isConnected}))
})
const click=id=>p.locator('#'+id).click()
const body=()=>p.locator('#ws-project-files button',{hasText:'Corpo inteiro'}).click()
const capture=label=>p.screenshot({path:join(out,label+'.png')})
const save=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),click('lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const scene=()=>p.locator('#ws-documents [data-document="scene"] button[role="tab"]').click()
const state=()=>p.evaluate(()=>({play:document.querySelector('#ws').hasAttribute('data-play'),doc:document.querySelector('#ws').getAttribute('data-document'),
 map:document.querySelector('#ws')?.hasAttribute('data-ecology'),plan:document.querySelector('#eco-plan')?.getAttribute('aria-pressed'),
 brush:document.querySelector('#eco-meadow')?.getAttribute('aria-pressed'),layer:document.querySelector('#eco-layer')?.value,radius:document.querySelector('#eco-radius')?.value,
 backing:window.ecologyBacking(),dom:[...document.querySelectorAll('#lab-panel canvas')].map(c=>c.id),mapVisible:!!document.querySelector('#eco-map')?.getBoundingClientRect().width}))
const zero=s=>{assert.equal(s.backing.length,2);assert(s.backing.every(c=>c.width===0&&c.height===0&&!c.connected));assert(!s.dom.includes('eco-map'));assert.equal(s.mapVisible,false)}
const open=s=>{assert.equal(s.backing.length,2);assert(s.backing.every(c=>c.width===896&&c.height===896));assert.equal(s.backing.filter(c=>c.connected).length,1);assert.equal(s.mapVisible,true)}
const samePrefs=(a,b)=>{for(const k of ['map','plan','brush','layer','radius'])assert.equal(a[k],b[k],k)}
try{
 await p.goto(pathToFileURL(resolve('dist/studio.html')).href)
 await p.waitForSelector('#ws:not([inert])')
 receipt.initial=await state();assert.equal(receipt.initial.backing.length,0);await click('ws-panels')
 await click('ws-ecology');await click('eco-meadow');await p.locator('#eco-layer').selectOption('moisture');await p.locator('#eco-radius').press('ArrowRight')
 const before=await save();receipt.map=await state();open(receipt.map);await capture('01-map')
 // Begin a native stroke, but leave through the focused Play button
 // before pointerup. The old captured pointer must not paint on return.
 const b=await p.locator('#eco-map').boundingBox()
 await p.mouse.move(b.x+b.width*.4,b.y+b.height*.4);await p.mouse.down();await p.mouse.move(b.x+b.width*.45,b.y+b.height*.45)
 await p.locator('#lab-play').press('Enter')
 await p.waitForSelector('#ws[data-play]');receipt.play=await state();zero(receipt.play);await capture('02-play')
 await p.mouse.up();await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
 receipt.exit=await state();open(receipt.exit);samePrefs(receipt.map,receipt.exit)
 assert.deepEqual(await save(),before)
 await body();await p.waitForSelector('#ws[data-document="body"]')
 receipt.body=await state();zero(receipt.body);await capture('03-body')
 await scene();await p.waitForSelector('#ws:not([data-document])')
 receipt.scene=await state();open(receipt.scene);samePrefs(receipt.map,receipt.scene);await capture('04-restored-map')
 assert.deepEqual(await save(),before)
 await click('eco-view');receipt.view3d=await state();zero(receipt.view3d)
 await body();await p.waitForSelector('#ws[data-document="body"]');await scene();await p.waitForSelector('#ws:not([data-document])')
 receipt.return3d=await state();zero(receipt.return3d);assert.equal(receipt.return3d.plan,'false')
 await click('eco-plan');open(await state());await click('eco-close');zero(await state())
 assert.deepEqual(await save(),before)
 assert.deepEqual(errors,[]);assert.deepEqual(external,[])
 console.log('PASS · two real backing stores reset on Play/document, restored only for map, no ghost or document mutation')
}catch(error){receipt.failure=String(error);receipt.last=await state().catch(()=>null);throw error}
finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,external},null,2));await browser.close()}
