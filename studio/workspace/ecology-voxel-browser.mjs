// The authoritative edit is committed through the native volume and reopened in the shipping Studio.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {voxelPreset} from '../voxel-terrain.js'
import {createVoxelField} from '@travessia/engine/voxel-world'
import {blank} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {readFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
await mkdir('dist/ecology',{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const p=await browser.newPage({viewport:{width:1120,height:720},offline:true})
p.setDefaultTimeout(120000)
const errors=[]
p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
p.on('pageerror',e=>{console.log(e.stack.slice(0,400));errors.push(e.message)})
p.on('console',e=>{if(e.type()==='error'){console.log(e.text().slice(0,260));errors.push(e.text())}})
try{
 const recipe=voxelPreset(),v=createVoxelField(recipe)
 v.prepare({revision:0,mode:'dig',center:[8,7,8],radius:2,material:0,workBudget:1e9}).commit()
 const doc={...blank(),voxelTerrain:{version:1,recipe,snapshot:v.snapshot()},environment:{...environmentDefaults,mode:'outdoor',surface:'plain'}}
 await p.goto(pathToFileURL('dist/studio.html').href)
 await p.waitForSelector('#ws:not([inert])')
 await p.setInputFiles('#lab-file',{name:'volume.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
 await p.click('#ws-ecology')
 await p.click('#eco-forest');await p.click('#eco-map')
 await p.waitForFunction(()=>!document.getElementById('eco-panel').hasAttribute('aria-busy'))
 console.log(await p.locator('#eco-summary').textContent(),await p.locator('#eco-message').textContent(),await p.locator('#lab-status').textContent())
 await p.screenshot({path:'dist/ecology/12-volume.png'})
 const saved=JSON.parse(await readFile(await(await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]))[0].path(),'utf8'))
 assert.ok(saved.ecology.strokes.length)
 assert.deepEqual(saved.voxelTerrain.snapshot,doc.voxelTerrain.snapshot)
 await p.click('#eco-view');await p.waitForTimeout(2000)
 await p.screenshot({path:'dist/ecology/13-volume.png'})
 assert.deepEqual(errors,[])
 console.log('PASS voxel revised and painted + persisted deltas')
}finally{await browser.close()}
