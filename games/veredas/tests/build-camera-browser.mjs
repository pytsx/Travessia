// Trusted desktop mouse and keyboard on the offline game, not a camera mock.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {pressControl} from './input.mjs'
const seed=4172,slot='travessia:veredas:3:4172:regional-v1'
const out=resolve(process.env.VEREDAS_PROOF??'dist/build-camera-proof')+'/build-camera'
mkdirSync(out,{recursive:true})
const game=await farm(generate(seed,{climatologyKey:'regional-v1'}))
let save
try{
 await game.settle()
 for(const i of [0,1,2,4,5])game.gather('0:0:'+i)
 game.craft('axe');game.gather('0:0:3','axe')
 for(let i=0;i<4;i++)game.craft('board')
 save=game.world.snapshot()
 assert.equal(save.bag.board,8)
}finally{game.world.dispose()}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const context=await browser.newContext({viewport:{width:1366,height:768},offline:true})
const p=await context.newPage(),errors=[]
p.setDefaultTimeout(60000)
p.on('pageerror',e=>errors.push(e.message))
p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
const pos=()=>p.evaluate(()=>veredas.visibility().position)
const state=()=>p.evaluate(()=>veredas.state())
const click=s=>pressControl(p,s,60000)
const spin=async(dx,dy)=>{
 await p.mouse.move(680,320);await p.mouse.down({button:'right'})
 try{await p.mouse.move(680+dx,320+dy,{steps:5})}finally{await p.mouse.up({button:'right'})}
 await p.waitForTimeout(250)
}
const same=(a,b,eps=.001)=>a.every((v,i)=>Math.abs(v-b[i])<eps)
try{
 await context.addInitScript(({slot,save})=>{if(localStorage.getItem(slot)===null)localStorage.setItem(slot,JSON.stringify(save))},{slot,save})
 await p.goto(pathToFileURL(resolve('dist/test-veredas.html')).href)
 await p.waitForFunction(()=>window.veredas?.state().player.grounded)
 await p.waitForTimeout(500)
 // Camera shortcuts must respect text input and OS/browser shortcuts.
 // Use the real map seed field rather than a synthetic keyboard target.
 const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
 const cameraShortcuts=[]
 await p.locator('#mapBtn').click()
 await p.waitForFunction(()=>!document.querySelector('#map').hidden)
 await p.locator('#newSeed').focus()
 assert.equal(await p.evaluate(()=>document.activeElement.id),'newSeed')
 const seedCamera=await pos()
 for(const key of ['v','Control+v','Meta+v','Alt+v']){
  await p.keyboard.press(key);await p.waitForTimeout(350)
  const current=await pos()
  assert(distance(seedCamera,current)<.2,'seed field must not switch camera: '+key)
  cameraShortcuts.push({focus:'newSeed',key,delta:distance(seedCamera,current)})
 }
 assert.equal(await p.evaluate(()=>document.activeElement.id),'newSeed')
 await p.keyboard.press('Escape')
 await p.waitForFunction(()=>document.querySelector('#map').hidden)
 await p.evaluate(()=>document.activeElement.blur())
 const worldCamera=await pos()
 for(const key of ['Control+v','Meta+v','Alt+v']){
  await p.keyboard.press(key);await p.waitForTimeout(350)
  const current=await pos()
  assert(distance(worldCamera,current)<.2,'modified V must not switch camera: '+key)
  cameraShortcuts.push({focus:'world',key,delta:distance(worldCamera,current)})
 }
 await p.keyboard.down('v')
 await p.waitForFunction(before=>Math.hypot(...veredas.visibility().position.map((value,i)=>value-before[i]))>1,worldCamera)
 await p.waitForTimeout(600)
 const nearCamera=await pos()
 await p.keyboard.down('v') // native repeated keydown must not toggle back
 await p.waitForTimeout(350)
 assert(distance(nearCamera,await pos())<.2,'held V must not switch camera a second time')
 await p.keyboard.up('v')
 await p.keyboard.press('v')
 await p.waitForFunction(before=>Math.hypot(...veredas.visibility().position.map((value,i)=>value-before[i]))<.2,worldCamera)
 await p.waitForTimeout(500)
 cameraShortcuts.push({focus:'world',key:'v',delta:distance(worldCamera,nearCamera),restored:distance(worldCamera,await pos())})
 writeFileSync(out+'/camera-shortcut-receipt.json',JSON.stringify(cameraShortcuts,null,2))
 console.log('CAMERA SHORTCUT NATIVE PASS')
 const normal=await pos()
 await click('#architect');await p.waitForTimeout(400)
 const initial=await pos(),before=await state()
 await p.screenshot({path:out+'/initial.png'})
 await spin(0,-90)
 const low=await pos()
 assert.ok(low[1]<initial[1]-2,'vertical drag must lower construction camera')
 await p.screenshot({path:out+'/low.png'})
 await spin(0,180)
 const high=await pos()
 assert.ok(high[1]>initial[1]+1,'opposite drag must raise construction camera')
 await p.screenshot({path:out+'/high.png'})
 // A real yaw drag still affects only the horizontal direction.
 await spin(65,0)
 const rotated=await pos()
 assert.ok(Math.hypot(rotated[0]-high[0],rotated[2]-high[2])>.5)
 assert.ok(Math.abs(rotated[1]-high[1])<.01)
 // WASD moves the view, not the character, with the raised angle maintained.
 await p.keyboard.down('w');await p.waitForTimeout(450);await p.keyboard.up('w')
 await p.waitForTimeout(250)
 const moved=await pos(),panned=await state()
 assert.ok(Math.hypot(moved[0]-rotated[0],moved[2]-rotated[2])>.2)
 assert.ok(Math.abs(moved[1]-rotated[1])<.03)
 assert.ok(Math.hypot(panned.player.x-before.player.x,panned.player.z-before.player.z)<.001)
 await click('#overhead');await p.waitForTimeout(250)
 const flat=await pos()
 await spin(0,-130)
 const flatAfter=await pos()
 assert.ok(same(flat,flatAfter),'orthographic view stays top-down')
 await click('#overhead');await p.waitForTimeout(250)
 assert.ok(same(await pos(),moved),'return to perspective retains its angle')
 // Reset viewport by closing and reopening; normal camera must not inherit build pitch.
 await click('#architect');await p.waitForTimeout(1200)
 const afterNormal=await pos()
 assert.ok(Math.abs(afterNormal[1]-normal[1])<.15,'normal camera pitch must remain unchanged')
 await click('#architect');await p.waitForTimeout(250)
 // Place an exact known floor cell in the angled view through real mouse input.
 await click('[data-part="floor"]')
 const target=await p.evaluate(()=>veredas.screen(.75,2.25))
 assert.equal(await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,target),'world')
 await p.mouse.move(target.x,target.y)
 await p.waitForFunction(()=>veredas.estimate()===1&&!document.querySelector('#estimate').classList.contains('invalid'))
 await p.mouse.click(target.x,target.y)
 await p.waitForFunction(()=>veredas.state().plan?.parts.length===1)
 const placed=await state()
 assert.equal(placed.bag.board,before.bag.board-1)
 assert.deepEqual([placed.plan.parts[0].x,placed.plan.parts[0].z],[0,1])
 assert.deepEqual(placed.matter,before.matter)
 assert.deepEqual(errors,[])
 await p.screenshot({path:out+'/placed.png'})
 writeFileSync(out+'/receipt.json',JSON.stringify({normal,cameraShortcuts,initial,low,high,rotated,moved,flat,flatAfter,afterNormal,part:placed.plan.parts[0],errors},null,2))
 console.log('BUILD CAMERA NATIVE PASS')
}finally{await browser.close()}
