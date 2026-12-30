// Short native replay of the authored, recorded campaign house. The existing
// journey still constructs it from resources and validates the same route.
// Here replay the real recorded "casa" checkpoint through the normal save
// loader, then only actual gameplay keys. No direct browser game writes.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {generate} from '../src/world.js'
import {interior} from './interior.mjs'
const evidence=JSON.parse(readFileSync(new URL('../evidence/v2/route.json',import.meta.url),'utf8'))
const entry=evidence.events.find(e=>e.name==='casa')
assert.equal(entry.parts,16);assert.equal(entry.beds.length,0);assert.equal(evidence.plan.parts.length,16)
const [x,y,z]=entry.position
const save={...generate(evidence.seed),tick:entry.tick,player:{x,y,z,vy:0,grounded:true},
  bag:entry.bag,removed:entry.removed,matter:entry.matter,beds:entry.beds,plan:evidence.plan}
const out=resolve(process.env.VEREDAS_CUTAWAY_PROOF??'dist/cutaway-proof');mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-unsafe-swiftshader','--enable-webgl','--disable-dev-shm-usage']})
const page=await browser.newPage({viewport:{width:1100,height:700},offline:true}),errors=[],network=[]
page.setDefaultTimeout(90000)
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
try {
 await page.addInitScript(({save,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save))},{save,key:'travessia:veredas:2:'+evidence.seed})
 await page.goto(pathToFileURL(resolve('dist/test-veredas.html')).href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const initial=await page.evaluate(()=>veredas.state())
 assert.deepEqual(initial.plan,save.plan);assert.deepEqual(initial.bag,save.bag);assert.deepEqual(initial.matter,save.matter)
 await page.mouse.move(3,3);await page.keyboard.press('v');await page.waitForTimeout(900)
 await interior(page,out)
 const after=await page.evaluate(()=>veredas.state())
 for(const k of ['bag','matter','plan','removed','buildings'])assert.deepEqual(after[k],initial[k],k)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(out+'/receipt.json',JSON.stringify({initial:initial.player,after:after.player,planParts:save.plan.parts.length,errors,network},null,2))
}finally{await browser.close()}
