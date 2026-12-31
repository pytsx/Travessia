// Real normal Veredas inputs; no resource grants or fabricated UI state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pressControl,pressPin} from './input.mjs'
const html=resolve(process.env.INVENTORY_HTML??'dist/test-veredas.html'),out=resolve(process.env.INVENTORY_PROOF??'dist/veredas-inventory-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const result=[]
try{
 for(const viewport of [{width:1366,height:768},{width:390,height:844}]){
  const context=await browser.newContext({viewport,offline:true}),p=await context.newPage();p.setDefaultTimeout(90000)
  const errors=[],network=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const state=()=>p.evaluate(()=>veredas.state())
  const click=selector=>pressControl(p,selector,90000)
  async function check(label){
   await p.waitForFunction(()=>!document.querySelector('#pack').hidden&&[...document.querySelectorAll('#pack img')].every(i=>i.complete&&i.naturalWidth>0))
   const a=await p.evaluate(()=>{
    const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}}
    const modal=document.querySelector('#pack'),stock=document.querySelector('#stock')
    return {modal:rect(modal),stock:rect(stock),slots:[...stock.children].map(rect),occupied:[...stock.querySelectorAll('[data-item]')].map(q=>({id:q.dataset.item,count:Number(q.querySelector('strong').textContent),selected:q.getAttribute('aria-pressed')})),
      images:[...modal.querySelectorAll('img')].map(i=>({width:i.naturalWidth,src:i.getAttribute('src').slice(0,26)})),role:modal.getAttribute('role'),focus:modal.contains(document.activeElement),backdrop:!document.querySelector('#packBackdrop').hidden,scroll:modal.scrollHeight-modal.clientHeight,bodyWidth:document.body.scrollWidth}
   })
   assert.equal(a.role,'dialog');assert(a.focus&&a.backdrop)
   assert(Math.abs(a.modal.x+a.modal.w/2-viewport.width/2)<1)
   assert(Math.abs(a.modal.y+a.modal.h/2-viewport.height/2)<1)
   assert(a.modal.x>=0&&a.modal.y>=0&&a.modal.right<=viewport.width+1&&a.modal.bottom<=viewport.height+1)
   assert(a.slots.length>=15&&a.occupied.length<=a.slots.length);assert(a.bodyWidth<=viewport.width+1)
   for(const slot of a.slots){assert(Math.abs(slot.w-slot.h)<2);assert(slot.x>=a.stock.x-1&&slot.right<=a.stock.right+1)}
   assert(a.images.length>=3);assert(a.images.every(i=>i.width>0&&i.src.startsWith('data:image/')))
   assert.deepEqual(Object.fromEntries(a.occupied.map(q=>[q.id,q.count])),(await state()).bag)
   await p.screenshot({path:out+'/'+viewport.width+'-'+label+'.png'})
   result.push({viewport,label,...a})
  }
  try{
   await p.goto(pathToFileURL(html).href+'?seed=4172');await p.waitForFunction(()=>window.veredas?.state().player.grounded)
   await p.keyboard.press('i');await check('empty')
   // A modal consumes movement and world-action keys rather than
   // gathering items from the hidden gameplay layer.
   const before=await state()
   await p.keyboard.down('w');await p.keyboard.press('e');await p.waitForTimeout(300);await p.keyboard.up('w')
   const after=await state();assert.deepEqual(after.bag,before.bag);assert(Math.hypot(after.player.x-before.player.x,after.player.z-before.player.z)<.01)
   await p.keyboard.press('Shift+Tab');assert(await p.evaluate(()=>document.querySelector('#pack').contains(document.activeElement)))
   await p.keyboard.press('Escape');await p.waitForFunction(()=>document.querySelector('#pack').hidden)
   assert(await p.evaluate(()=>document.querySelector('#packBackdrop').hidden))
   if(viewport.width>1000){
    for(const id of ['0:0:0','0:0:1','0:0:2'])await pressPin(p,id,90000)
    await p.keyboard.press('i');await check('resources')
    const stock=await state()
    // Inject a synchronous durable write failure, without changing resources or UI.
    assert.equal(await p.locator('#hand').getAttribute('aria-pressed'),'true')
    await p.evaluate(()=>{window.__restoreStore=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('injected durable write failure')}})
    try{
      await click('#craft-axe')
      await p.waitForFunction(()=>document.querySelector('#message').textContent.includes('Gravação falhou'))
      assert.deepEqual((await state()).bag,stock.bag)
      assert.equal(await p.locator('#hand').getAttribute('aria-pressed'),'true')
      assert.equal(await p.locator('#axe').getAttribute('aria-pressed'),'false')
      assert.equal(await p.locator('#axe').isDisabled(),true)
    }finally{await p.evaluate(()=>{Storage.prototype.setItem=window.__restoreStore;delete window.__restoreStore})}
    await click('#craft-axe')
    await p.waitForFunction(()=>veredas.state().bag.axe===1)
    const crafted=await state();assert.equal(crafted.bag.twig??0,(stock.bag.twig??0)-1);assert.equal(crafted.bag.stone??0,(stock.bag.stone??0)-1)
    assert.equal(await p.locator('[data-item="axe"]').getAttribute('aria-pressed'),'true')
    await check('equipped')
    await click('[data-item="axe"]');await p.waitForFunction(()=>document.querySelector('#pack').hidden)
    assert.equal(await p.locator('#axe').getAttribute('aria-pressed'),'true')
    await p.keyboard.press('i');await p.mouse.click(2,2);await p.waitForFunction(()=>document.querySelector('#pack').hidden)
   }
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  }finally{await context.close()}
 }
 await writeFile(out+'/receipt.json',JSON.stringify(result,null,2));console.log('PASS normal Veredas central modal',result.length,'screens')
}finally{await browser.close()}

