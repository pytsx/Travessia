// Real production Studio, same UI routes and native WebGL contexts. Observe
// backing-store writes and context retirement without draining errors or
// changing GL state. Baseline mode is for causal comparison, not CI waiver.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
const legacy=process.env.STUDIO_GL_EXPECT_LEGACY==='1'
const out=process.env.STUDIO_GL_PROOF_DIR??'dist/studio-gl-lifecycle'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1120,height:760},deviceScaleFactor:1.25})
const errors=[],network=[],images={}
page.setDefaultTimeout(90000)
await traceFramebuffers(page,'studio-gl-lifecycle')
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await page.addInitScript(()=>{
 const canvases=new WeakMap(),contexts=new WeakMap(),rows=[]
 const label=canvas=>canvas.id||canvas.closest('[id]')?.id||''
 function get(canvas){let r=canvases.get(canvas);if(!r){r={id:rows.length+1,label:label(canvas),writes:0,repeats:0,draws:0,losses:[],afterLoss:0};canvases.set(canvas,r);rows.push(r)}return r}
 function mark(canvas,r){r.label=label(canvas)||r.label;r.attached=canvas.isConnected;r.width=canvas.width;r.height=canvas.height}
 const p=HTMLCanvasElement.prototype,ctx=p.getContext
 p.getContext=function(type,...args){const gl=ctx.call(this,type,...args);if(type==='webgl2'&&gl&&!contexts.has(gl)){const r=get(this);contexts.set(gl,r);r.aa=gl.getContextAttributes()?.antialias;r.preserve=gl.getContextAttributes()?.preserveDrawingBuffer;mark(this,r)}return gl}
 for(const k of ['width','height']){const d=Object.getOwnPropertyDescriptor(p,k);Object.defineProperty(p,k,{...d,set(v){const r=canvases.get(this);if(r){r.writes++;if(+v===d.get.call(this))r.repeats++}d.set.call(this,v);if(r)mark(this,r)}})}
 const g=WebGL2RenderingContext.prototype,oldExt=g.getExtension,extensions=new WeakSet()
 g.getExtension=function(name){const e=oldExt.call(this,name);if(name==='WEBGL_lose_context'&&e&&!extensions.has(e)){extensions.add(e);const lose=e.loseContext,gl=this;e.loseContext=function(){const r=contexts.get(gl);if(r){mark(gl.canvas,r);r.losses.push({attached:gl.canvas.isConnected,at:performance.now()})}return lose.call(e)}}return e}
 for(const k of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){const draw=g[k];g[k]=function(...args){const r=contexts.get(this);if(r){if(!r.label||r.draws===0)mark(this.canvas,r);r.draws++;if(r.losses.length)r.afterLoss++}return draw.apply(this,args)}}
 window.glLifecycle=()=>structuredClone(rows)
})
const snapshot=()=>page.evaluate(()=>glLifecycle())
const find=(rows,name)=>rows.filter(r=>r.label===name).at(-1)
const save=async()=>JSON.parse(await readFile(await (await Promise.all([page.waitForEvent('download'),page.click('#lab-save')]))[0].path(),'utf8'))
const scene=async()=>{await page.click('[data-document=scene] [role=tab]');await page.waitForSelector('#ws:not([data-document]) #lab-canvas')}
const open=async name=>page.locator('#ws-project-files button',{hasText:name}).click()
async function shot(name,selector){const png=await page.locator(selector).screenshot({path:out+'/'+name+'.png'});images[name]=createHash('sha256').update(png).digest('hex')}
try{
 await page.goto(pathToFileURL(process.env.STUDIO_GL_TARGET??'dist/studio.html').href)
 await page.waitForSelector('#ws:not([inert]) #lab-canvas')
 await page.click('#ws-content');await page.click('[data-insert=block]');await page.click('#lab-canvas');await page.waitForSelector('[data-entity="1"][aria-current]')
 const document=await save();assert.equal(document.entities[0].kind,'block')
 const sceneStart=find(await snapshot(),'lab-canvas');assert.ok(sceneStart?.draws>0)
 await shot('scene','#lab-canvas')
 // Native portrait has CSS size distinct from backing pixels at this DPR.
 await open('Expressões');await page.waitForSelector('#ws[data-document=face] #face-screen canvas');await page.waitForFunction(()=>document.querySelector('#face-editor-support').textContent.includes('rígidas'))
 // First input establishes the visible panel's final CSS layout.
 await page.press('#face-editor-angle','ArrowRight');await page.press('#face-editor-angle','ArrowLeft')
 const faceRows=await snapshot(),faceBefore=find(faceRows,'face-screen'),worldWhileFace=find(faceRows,'lab-canvas');assert.ok(faceBefore?.draws>0&&faceBefore.aa)
 const dims=await page.locator('#face-screen canvas').evaluate(c=>({css:[c.clientWidth,c.clientHeight],pixels:[c.width,c.height],ratio:devicePixelRatio}))
 assert.notDeepEqual(dims.css,dims.pixels,'must exercise non-unit physical backing dimensions')
 // Use real keyboard input on the existing angle slider; final angle remains
 // identical. No extra rendering clock or GL readback introduced by the probe.
 for(let i=0;i<4;i++){await page.press('#face-editor-angle','ArrowRight');await page.press('#face-editor-angle','ArrowLeft')}
 const faceEndRows=await snapshot(),faceAfter=find(faceEndRows,'face-screen');assert.ok(faceAfter.draws>faceBefore.draws)
 assert.equal(find(faceEndRows,'lab-canvas').draws,worldWhileFace.draws,'world must remain inactive in face editor')
 assert.deepEqual([faceAfter.width,faceAfter.height],[faceBefore.width,faceBefore.height])
 assert.equal(await page.inputValue('#face-editor-angle'),'0')
 const faceWrites=faceAfter.writes-faceBefore.writes,faceRepeats=faceAfter.repeats-faceBefore.repeats
 if(legacy)assert.ok(faceWrites>=16&&faceRepeats>=16,'baseline reproduces backing writes at unchanged size')
 else assert.equal(faceWrites,0,'same CSS size and DPR must not reallocate on portrait redraw')
 await shot('face','#face-screen canvas');await scene()
 const afterFaceRows=await snapshot(),faceRetired=afterFaceRows.find(r=>r.id===faceBefore.id),worldAfterFace=find(afterFaceRows,'lab-canvas')
 // Existing hand stage owns a transient canvas and explicitly loses context.
 await open('Novo gesto');await page.waitForSelector('#ws[data-document=hands] #hand-screen canvas');await page.waitForFunction(()=>glLifecycle().some(r=>r.label==='hand-screen'&&r.draws>0))
 const handsBefore=find(await snapshot(),'hand-screen');assert.ok(handsBefore.aa)
 await shot('hands','#hand-screen canvas')
 await page.click('#hand-play');await page.waitForFunction(({id,draws})=>glLifecycle().find(r=>r.id===id).draws>draws,handsBefore)
 await scene()
 const afterHandRows=await snapshot(),handsAfter=afterHandRows.find(r=>r.id===handsBefore.id),worldAfterHands=find(afterHandRows,'lab-canvas');assert.equal(handsAfter.losses.length,1)
 assert.deepEqual([worldAfterHands.width,worldAfterHands.height],[worldAfterFace.width,worldAfterFace.height])
 const worldWrites=worldAfterHands.writes-worldAfterFace.writes
 if(legacy)assert.ok(worldWrites>=2,'baseline reassigns same world surface when returning from hands tab')
 else assert.equal(worldWrites,0,'same world surface must survive tab switch without backing reallocation')
 assert.equal(handsAfter.losses[0].attached,legacy,'retire only detached transient canvas')
 assert.equal(handsAfter.afterLoss,0)
 // Two document stages remain real, without any draw to the retired hand
 // context, and the inactive world resumes the same scene/context.
 await open('Corpo inteiro');await page.waitForSelector('#ws[data-document=body] #body-timeline .hs-clip');await page.waitForFunction(()=>glLifecycle().some(r=>r.label==='body-screen'&&r.draws>0))
 const bodyBefore=find(await snapshot(),'body-screen');assert.ok(bodyBefore.aa&&bodyBefore.preserve)
 await shot('body','#body-screen canvas');await scene()
 const bodyRetired=(await snapshot()).find(r=>r.id===bodyBefore.id)
 await open('Efeito');await page.waitForSelector('#ws[data-document=vfx] #fx-panel');await page.selectOption('#fx-recipe','dust');await scene()
 assert.deepEqual(await save(),document)
 await page.setInputFiles('#lab-file',{name:'mapa.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))})
 await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')
 assert.deepEqual(await save(),document)
 const final=await snapshot(),world=find(final,'lab-canvas'),hand=final.find(r=>r.id===handsBefore.id),body=final.find(r=>r.id===bodyBefore.id)
 assert.equal(world.id,sceneStart.id);assert.equal(world.aa,sceneStart.aa);assert.ok(world.draws>sceneStart.draws)
 assert.equal(hand.draws,handsAfter.draws);assert.equal(hand.afterLoss,0)
 assert.equal(body.draws,bodyRetired.draws,'inactive body stage may not draw after switching')
 assert.equal(final.find(r=>r.id===faceBefore.id).draws,faceRetired.draws,'inactive face stage may not draw after switching')
 await framebufferCheckpoint(page,'final-scene')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const result={legacy,chromium:browser.version(),dims,faceWrites,faceRepeats,worldWrites,sceneStart,worldAfterFace,faceBefore,faceAfter,handsBefore,handsAfter,bodyBefore,final,images,errors,network}
 await writeFile(out+'/report.json',JSON.stringify(result,null,2));console.log('Studio GL lifecycle PASS',JSON.stringify({legacy,dims,faceWrites,faceRepeats,worldWrites,handAttachedAtLoss:handsAfter.losses[0].attached,sameWorldContext:world.id,images}))
}finally{await browser.close()}
