// Actual production Studio + normal offline export. Native WebGL observers
// record uniforms, viewport and camera matrices after calling original APIs;
// no canvas writes, quality overrides, injected world state or fake optical effect.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blank,validate} from '../world.js'
import {environmentDefaults} from '../environment.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const out=resolve(process.env.FOCUS_OUT??'dist/manual-focus-proof');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
let page,stage='open'
const errors=[],network=[],receipts=[]
const rasterOnly=process.env.FOCUS_RASTER_ONLY==='1'
async function open(file,label){
 const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1200,height:800},deviceScaleFactor:1,reducedMotion:'no-preference'})
 p.setDefaultTimeout(45000);await traceFramebuffers(p,label)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{
   const proto=WebGL2RenderingContext.prototype,locations=new WeakMap(),programs=new WeakMap(),state=new WeakMap()
   const canvas=gl=>gl.canvas.id==='lab-canvas',prog=p=>{let r=programs.get(p);if(!r){r={};programs.set(p,r)}return r}
   const sample=gl=>{let r=state.get(gl);if(!r){r={program:null,viewport:null,postDraws:0,worldDraws:0};state.set(gl,r)}return r}
   const wrap=(name,observe)=>{const f=proto[name];proto[name]=function(...args){const value=f.apply(this,args);if(canvas(this))observe(this,args,value);return value}}
   wrap('getUniformLocation',(gl,[program,name],location)=>{if(location&&['manualFocus','optics','projectionMatrix','viewMatrix'].includes(name)){locations.set(location,{program,name});prog(program)}})
   const set=(loc,value)=>{const meta=locations.get(loc);if(meta)prog(meta.program)[meta.name]=value}
   wrap('uniform1f',(gl,[loc,value])=>set(loc,value))
   wrap('uniform4f',(gl,[loc,...values])=>set(loc,values))
   wrap('uniform4fv',(gl,[loc,values])=>{if(locations.has(loc))set(loc,Array.from(values).slice(0,4))})
   wrap('uniformMatrix4fv',(gl,[loc,transpose,values])=>{if(locations.has(loc))set(loc,Array.from(values).slice(0,16))})
   wrap('useProgram',(gl,[program])=>{sample(gl).program=program})
   wrap('viewport',(gl,args)=>{sample(gl).viewport=args})
   const draw=gl=>{
     const s=sample(gl),p=s.program&&programs.get(s.program)
     if(!p)return
     if(s.viewport?.[2]>100&&s.viewport?.[3]>100&&p.manualFocus!==undefined&&p.optics?.length===4){
       s.postDraws++;s.manualFocus=p.manualFocus;s.optics=p.optics;s.postViewport=s.viewport
     }
     if(p.viewMatrix?.length===16&&p.projectionMatrix?.[11]===-1){s.worldDraws++;s.view=p.viewMatrix;s.projection=p.projectionMatrix;s.worldViewport=s.viewport}
   }
   for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced'])wrap(name,draw)
   window.manualFocusReceipt=()=>{
     const c=document.getElementById('lab-canvas'),gl=c?.getContext('webgl2'),s=gl&&state.get(gl)
     if(!s)return null
     const {program,...rest}=s
     return {...rest,canvas:[c.width,c.height,c.clientWidth,c.clientHeight],position:document.querySelector('#lab-player-position')?.value,
       motion:{...document.querySelector('#lab-player-motion')?.dataset}}
   }
 })
 await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'})
 return p
}
const base=validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',hdr:true,weather:'clear',hour:10},
 entities:[{id:1,kind:'block',x:-1.4,y:.8,z:2.8,yaw:0,scale:1.25,solid:true},{id:2,kind:'block',x:3.6,y:.25,z:-5.5,yaw:0,scale:2.8,solid:true}],
 studioRecipes:{version:1,items:[{kind:'surface',key:'focus-stone',data:materialCatalogue['fractured-scree'].recipe}],
 links:[{key:'focus-stone',target:1,anchor:'root',loop:false},{key:'focus-stone',target:2,anchor:'root',loop:false}]}})
const save=async()=>JSON.parse(await readFile(await(await download('#lab-save')).path(),'utf8'))
const download=async selector=>(await Promise.all([page.waitForEvent('download'),page.click(selector)]))[0]
async function load(doc){await page.setInputFiles('#lab-file',{name:'focus-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await page.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function field(value){const f=page.locator('#lab-play-profile-focusDistance');await f.fill(String(value));await f.press('Tab')}
async function observed(){return page.evaluate(()=>manualFocusReceipt())}
async function post(expected,label,editor=false){
 stage=label
 const before=await observed()
 await page.waitForFunction(({previous,expected})=>{const s=manualFocusReceipt();return s?.postDraws>previous+4&&Math.abs(s.manualFocus-expected)<1e-7&&Math.abs(s.optics?.[0]-(expected===0?0:.7))<1e-6},{previous:before?.postDraws??0,expected})
 if(!editor)await page.waitForFunction(()=>{const s=manualFocusReceipt();return s?.motion?.grounded==='true'&&Number(s.motion.speed)===0})
 if(rasterOnly){
   // Let the native adaptive policy settle at its existing minimum, never
   // change it. Match the actual world framebuffer, not just canvas output.
   await page.waitForFunction(()=>{const s=manualFocusReceipt();return s?.worldViewport?.[2]===Math.round(s.canvas[0]*.75)&&s.worldViewport[3]===Math.round(s.canvas[1]*.75)},null,{timeout:25000})
   const stable=await observed()
   await page.waitForFunction(p=>manualFocusReceipt()?.postDraws>p+6,stable.postDraws)
 }
 const receipt=await observed()
 if(rasterOnly)assert.deepEqual(receipt.worldViewport.slice(2),receipt.canvas.slice(0,2).map(v=>Math.round(v*.75)))
 assert.ok(Math.abs(receipt.manualFocus-expected)<1e-7)
 assert.ok(Math.abs(receipt.optics[0]-(expected===0?0:.7))<1e-6);assert.equal(receipt.optics[2],0)
 await framebufferCheckpoint(page,label)
 await page.locator('#lab-canvas').screenshot({path:join(out,label+'.png'),animations:'allow'})
 receipts.push({label,...receipt});console.log('focus native',label,JSON.stringify({focus:receipt.manualFocus,optics:receipt.optics,viewport:receipt.postViewport,canvas:receipt.canvas,position:receipt.position}))
 return receipt
}
async function enter(){await page.click('#lab-play');await page.waitForSelector('#ws[data-play]');await page.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden)}
async function leave(){await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])')}
try{
 page=await open('dist/studio.html','manual-focus-editor');await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
 await load(base);await page.click('#ws-world');await page.locator('#lab-play-profile-mount summary').click()
 assert.equal(await page.inputValue('#lab-play-profile-focusDistance'),'0');assert.equal((await save()).playProfile,undefined)
 const savedBase=await save()
 if(rasterOnly){
   await post(0,'editor-warm',true)
   for(const m of [0,4,12]){
     if(m)await field(m)
     await enter();await post(m?1/m:0,'matched-focus-'+m);await leave()
   }
   const rows=receipts.filter(r=>r.label.startsWith('matched-focus'))
   for(const r of rows){
     assert.deepEqual(r.worldViewport,rows[0].worldViewport)
     assert.deepEqual(r.postViewport,rows[0].postViewport)
     assert.deepEqual(r.canvas,rows[0].canvas)
     assert.equal(r.position,rows[0].position)
     assert.ok(r.view?.length===16&&r.projection?.length===16)
     assert.ok(Math.max(...r.view.map((v,i)=>Math.abs(v-rows[0].view[i])))<=1e-4,'stationary native camera matrix')
     for(const i of [0,1,2,3,4,5,6,7,10,11,12,13,14,15])assert.equal(r.projection[i],rows[0].projection[i],'same perspective except existing TAA jitter')
   }
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
   await writeFile(join(out,'matched-receipts.json'),JSON.stringify({receipts,errors,network},null,2))
   console.log('matched native adaptive world/output dimensions PASS')
 }else{
 await post(0,'editor-neutral-before',true)
 await enter();await post(0,'hdr-focus-0');await leave()
 await field(4);assert.equal((await save()).playProfile.feedback.focusDistance,4)
 await page.click('#lab-undo');assert.deepEqual(await save(),savedBase);await page.click('#lab-redo');assert.equal((await save()).playProfile.feedback.focusDistance,4)
 await field(.1);assert.equal(await page.inputValue('#lab-play-profile-focusDistance'),'4');assert.match(await page.locator('#lab-play-profile-error').evaluate(e=>e.value),/Perfil/)
 const four=await save();await load(savedBase);await load(four);assert.deepEqual(await save(),four)
 await enter();await post(.25,'hdr-focus-4');await leave();await post(0,'editor-neutral-after-4',true)
 await field(12);const twelve=await save();await enter();await post(1/12,'hdr-focus-12')
 await page.emulateMedia({reducedMotion:'reduce'});await post(0,'hdr-focus-12-reduced')
 await page.emulateMedia({reducedMotion:'no-preference'});await post(1/12,'hdr-focus-12-restored')
 await leave();await post(0,'editor-neutral-after-12',true);assert.deepEqual(await save(),twelve)
 // HDR off is authored through the existing normal environment control.
 await page.getByText('Ambiente e iluminação',{exact:true}).click();await page.locator('#lab-env-hdr').uncheck()
 assert.equal((await save()).environment.hdr,false)
 assert.match(await page.locator('#lab-play-profile-device').evaluate(e=>e.value),/indisponível sem HDR ativo/)
 await enter();const start=await observed()
 await page.waitForFunction(p=>manualFocusReceipt()?.worldDraws>p+12,start.worldDraws)
 const off=await observed();assert.equal(off.postDraws,start.postDraws)
 await page.locator('#lab-canvas').screenshot({path:join(out,'hdr-off-focus-12.png')});receipts.push({label:'hdr-off-focus-12',...off})
 await leave();await page.locator('#lab-env-hdr').check();assert.deepEqual(await save(),twelve)
 const file=join(out,'manual-focus-12.html');await(await download('#lab-publish')).saveAs(file)
 await page.close();page=await open(file,'manual-focus-offline-export')
 assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
 assert.deepEqual(await page.locator('#travessia-world').evaluate(e=>JSON.parse(e.textContent)),twelve)
 await page.waitForFunction(()=>!document.querySelector('#lab-player-motion').hidden)
 await post(1/12,'offline-focus-12')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const rows=Object.fromEntries(receipts.map(r=>[r.label,r]))
 for(const label of ['hdr-focus-4','hdr-focus-12','hdr-focus-12-reduced','hdr-focus-12-restored']){
   assert.deepEqual(rows[label].canvas,rows['hdr-focus-0'].canvas)
   assert.deepEqual(rows[label].postViewport,rows['hdr-focus-0'].postViewport)
   assert.equal(rows[label].position,rows['hdr-focus-0'].position)
 }
 await writeFile(join(out,'receipts.json'),JSON.stringify({base,twelve,receipts,errors,network},null,2))
 console.log('actual manual focus authoring, history/reopen, native HDR, accessibility, HDR-off, normal offline export PASS')
 }
}catch(e){
 console.error('failed',stage,errors,await observed().catch(()=>null));await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw e
}finally{await browser.close()}
