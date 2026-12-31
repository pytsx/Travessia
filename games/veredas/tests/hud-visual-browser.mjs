// Actual offline game proof. Run from the repository root after building
// the base and HUD test HTMLs separately. Only real keyboard/pointer actions
// change game state. Example:
// HUD_A=/dev/shm/veredas-base.html HUD_B=/dev/shm/veredas-hud.html \
// HUD_EVIDENCE_DIR=/dev/shm/veredas-hud-proof CHROME_BIN=/usr/bin/google-chrome \
// node games/veredas/tests/hud-visual-browser.mjs
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pressControl,chopTree,pressResourceSequence} from './input.mjs'
const A=process.env.HUD_A,B=process.env.HUD_B,output=process.env.HUD_EVIDENCE_DIR
assert.ok(A&&B&&output,'Provide exact base, candidate test HTML and evidence directory')
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const results=[]
const sizes=[{width:1366,height:768},{width:1100,height:700},{width:390,height:844}]
try{
 for(const [variant,path] of [['A',A],['B',B]].filter(([variant])=>!process.env.HUD_VARIANT||process.env.HUD_VARIANT===variant))for(const viewport of sizes){
  const context=await browser.newContext({viewport,offline:true})
  const page=await context.newPage()
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  page.setDefaultTimeout(60000)
  const label=variant+'-'+viewport.width+'x'+viewport.height
  const state=()=>page.evaluate(()=>veredas.state())
  const click=id=>pressControl(page,'#'+id,60000)
  const pin=id=>pressControl(page,'[data-id="'+id+'"]',60000)
  async function frame(){
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  }
  async function capture(name,selectors){
   await frame()
   const snapshot=await state()
   const layout=await page.evaluate(selectors=>{
    const rect=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}}
    const grids={}
    for(const id of ['#tools','#parts','#craft','#stock']){
      const grid=document.querySelector(id)
      if(!grid||!grid.getBoundingClientRect().width||!grid.getBoundingClientRect().height)continue
      grids[id]={box:rect(grid),children:[...grid.children].map(rect).filter(b=>b.w>0&&b.h>0)}
    }
    const relations=[]
    for(const [child,parent] of [['#tools','.hotbar'],['#inventory','.hotbar'],['#parts','#desk']]){
      const a=document.querySelector(child),b=document.querySelector(parent)
      if(a&&b&&a.getBoundingClientRect().width&&a.getBoundingClientRect().height)relations.push({child,parent,a:rect(a),b:rect(b)})
    }
    return {viewport:[innerWidth,innerHeight],body:[document.body.scrollWidth,document.body.scrollHeight],grids,relations,elements:Object.fromEntries(selectors.map(id=>{
      const el=document.querySelector(id);return [id,el?rect(el):null]
    }))}
   },selectors)
   if(variant==='B'){
    for(const [id,box] of Object.entries(layout.elements)){
     assert.ok(box&&box.w>0&&box.h>0,label+' '+name+' '+id+' visible')
     assert.ok(box.x>=-1&&box.y>=-1&&box.right<=viewport.width+1&&box.bottom<=viewport.height+1,
       label+' '+name+' '+id+' inside viewport '+JSON.stringify(box))
    }
    const inside=(a,b)=>a.x>=b.x-1&&a.y>=b.y-1&&a.right<=b.right+1&&a.bottom<=b.bottom+1
    for(const {child,parent,a,b} of layout.relations)assert.ok(inside(a,b),label+' '+name+' '+child+' escapes '+parent)
    for(const [id,{box,children}] of Object.entries(layout.grids)){
     for(const [i,a] of children.entries()){
      assert.ok(inside(a,box),label+' '+name+' '+id+' child '+i+' escapes its slot grid')
      for(let j=i+1;j<children.length;j++){
       const b=children[j],overlapX=Math.min(a.right,b.right)-Math.max(a.x,b.x),
         overlapY=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)
       assert.ok(overlapX<=1||overlapY<=1,label+' '+name+' '+id+' children overlap '+i+'/'+j)
      }
     }
    }
    assert.ok(layout.body[0]<=viewport.width+1,'candidate must not horizontally overflow')
   }
   const file=resolve(output,label+'-'+name+'.png')
   await page.screenshot({path:file})
   results.push({variant,viewport,name,layout,tick:snapshot.tick,seed:snapshot.seed,bag:snapshot.bag,file})
  }
  try{
   await page.goto(pathToFileURL(resolve(path)).href+'?seed=4172')
   await page.waitForFunction(()=>window.veredas?.state().player.grounded)
   assert.equal((await state()).seed,4172)
   await capture('jogo',['header','footer','#inventory','#tools'])
   if(viewport.width>=1000){
    await pressResourceSequence(page,['0:0:0','0:0:1','0:0:2'],60000)
    await click('inventory')
    await click('craft-axe')
    await page.keyboard.press('Escape')
    await click('axe')
    if(await page.evaluate(()=>typeof veredas.workTreePreview==='function'))await chopTree(page,'0:0:3')
    else await pin('0:0:3') // Historical pre-action HUD baseline only.
    assert.ok((await state()).bag.wood>0)
    await click('inventory')
    await click('craft-board')
    assert.equal((await state()).bag.board,2)
   }else await page.keyboard.press('i')
   await page.waitForFunction(()=>!document.querySelector('#pack').hidden)
   await capture('mochila',['#pack','#stock','#cargo','#craft'])
   await page.keyboard.press('Escape')
   await page.keyboard.press('b')
   await page.waitForFunction(()=>!document.querySelector('#workshop').hidden)
   await capture('planta',['#workshop','#desk','#parts','#edits','#estimate'])
   if(viewport.width>=1000){
    await click('overhead')
    await page.waitForFunction(()=>document.querySelector('#overhead').classList.contains('active'))
    await capture('planta-superior',['#workshop','#parts','#estimate'])
   }
   await page.keyboard.press('Escape')
   await page.waitForFunction(()=>document.querySelector('#workshop').hidden)
   await page.keyboard.press('m')
   await page.waitForFunction(()=>!document.querySelector('#map').hidden)
   await capture('mapa',['#map','#chart','#readings'])
   assert.deepEqual(errors,[])
   assert.deepEqual(requests,[])
  }finally{await context.close()}
 }
 writeFileSync(resolve(output,'manifest.json'),JSON.stringify(results,null,2)+'\n')
 console.log('PASS actual local A/B HUD layouts',results.length,'screens')
}finally{await browser.close()}
