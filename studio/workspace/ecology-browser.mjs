// Run the production editor and its own published file, both offline.
// Only DOM input, actual WebGL calls and the public download controls.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {writeFile,readFile,mkdir} from 'node:fs/promises'
import {blank,makeWorld} from '../world.js'

const out='dist/ecology/'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const ctx=await browser.newContext({viewport:{width:1180,height:760},offline:true,acceptDownloads:true})
const report={browser:browser.version(),errors:[],external:[],actions:[],stats:{}}
async function open(path){
 const p=await ctx.newPage();p.setDefaultTimeout(165000)
 if(path.endsWith('Aguas.html')||path.endsWith('controle.html'))await p.setViewportSize({width:896,height:560})
 p.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,400))})
 p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){
  report.errors.push(m.text());console.error(m.text().slice(0,400))
 }})
 p.on('request',r=>{if(/^https?:/.test(r.url()))report.external.push(r.url())})
 await p.addInitScript(()=>{
  const gl=WebGL2RenderingContext.prototype,stats={draws:0,triangles:0,instances:0},series=[]
  const program=gl.useProgram,seen=new WeakSet(),create=gl.createTexture,retire=gl.deleteTexture,live=new WeakSet()
  const resources={textures:0,peakTextures:0,samplers:0,attributes:0}
  gl.useProgram=function(item){
   if(item&&this.canvas.id==='lab-canvas'&&!seen.has(item)){
    seen.add(item)
    const types=[this.SAMPLER_2D,this.SAMPLER_2D_ARRAY,this.SAMPLER_CUBE,this.SAMPLER_2D_SHADOW,this.SAMPLER_3D,this.SAMPLER_CUBE_SHADOW]
    let samplers=0,slots=0
    for(let i=0;i<this.getProgramParameter(item,this.ACTIVE_UNIFORMS);i++){
     const u=this.getActiveUniform(item,i)
     if(types.includes(u.type))samplers+=u.size
    }
    for(let i=0;i<this.getProgramParameter(item,this.ACTIVE_ATTRIBUTES);i++){
     const a=this.getActiveAttrib(item,i)
     slots+=a.size*(a.type===this.FLOAT_MAT4?4:a.type===this.FLOAT_MAT3?3:1)
    }
    resources.samplers=Math.max(resources.samplers,samplers)
    resources.attributes=Math.max(resources.attributes,slots)
   }
   return program.call(this,item)
  }
  gl.createTexture=function(){
   const t=create.call(this)
   if(t&&this.canvas.id==='lab-canvas'){live.add(t);resources.peakTextures=Math.max(resources.peakTextures,++resources.textures)}
   return t
  }
  gl.deleteTexture=function(t){
   if(live.delete(t))resources.textures--
   return retire.call(this,t)
  }
  for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
   const draw=gl[key]
   gl[key]=function(...args){
    if(this.canvas.id==='lab-canvas'){
     const count=key.includes('Elements')?args[1]:args[2],instances=key.endsWith('Instanced')?args.at(-1):1
     if(args[0]===this.TRIANGLES)stats.triangles+=count*instances/3
     stats.draws++;stats.instances+=instances
    }
    return draw.apply(this,args)
   }
  }
  let previous=0
  function sample(){
   const t=performance.now()
   if(stats.draws){
    series.push({...stats,...resources,ms:t-previous});previous=t
    if(series.length>240)series.shift()
    stats.draws=stats.triangles=stats.instances=0
   }
   requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  window.ecologyFrames=series
 })
 await p.goto(pathToFileURL(path).href)
 return p
}
let page
const snap=async name=>{
 await page.screenshot({path:out+name+'.png',timeout:165000})
 console.log('captured',name)
}
const state=async()=>page.evaluate(()=>['eco-message','eco-summary','eco-balance','lab-status'].map(k=>document.getElementById(k)?.textContent))
const click=async id=>page.locator('#'+id).click()
const change=async (k,v)=>page.locator('#eco-'+k).evaluate((e,v)=>{
 e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))
},v)
const settled=()=>page.waitForFunction(()=>!document.getElementById('eco-panel').hasAttribute('aria-busy'))
async function paint(kind,points,radius){
 await click('eco-'+kind)
 if(radius)await change('radius',radius)
 await change('soft',42)
 const b=await page.locator('#eco-map').boundingBox(),now=Date.now()
 for(const [i,[x,z]] of points.entries()){
  await page.mouse.move(b.x+(.5+x/64)*b.width,b.y+(.5+z/64)*b.height,{steps:i?6:1})
  if(!i)await page.mouse.down()
 }
 await page.mouse.up();await settled()
 const action={kind,elapsed:Date.now()-now,summary:await state()}
 console.log(action);report.actions.push(action)
}
const download=async id=>(await Promise.all([page.waitForEvent('download'),click(id)]))[0]
const save=async()=>JSON.parse(await readFile(await(await download('lab-save')).path(),'utf8'))
async function load(data){
 await page.setInputFiles('#lab-file',{name:'vale.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
 await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
 assert.equal(await page.locator('#lab-status').getAttribute('data-error'),null)
}
async function frames(label,total=6){
 await page.evaluate(()=>window.ecologyFrames.length=0)
 await page.waitForFunction(n=>window.ecologyFrames.length>=n+6,total)
 const list=await page.evaluate(()=>window.ecologyFrames.slice(6))
 report.stats[label]=list
 console.log('frame',label,list.length,list.at(-1))
}
const motion=()=>page.evaluate(()=>({...document.getElementById('lab-player-motion').dataset}))
const ready=()=>page.waitForFunction(()=>document.getElementById('lab-player-motion')?.dataset.carried!==undefined)
try{
 page=await open('dist/studio.html')
 await page.waitForSelector('#ws:not([inert])')
 const template={...blank(),relief:'hills',amplitude:1.85,playerSpawn:{version:1,x:-1.3,z:7,yaw:0},
  publicationProfile:{version:1,title:'Vale das Águas',mode:'clean',showControls:true}}
 await load(template)
 const canvasIds=()=>page.locator('#lab-panel canvas').evaluateAll(nodes=>nodes.map(n=>n.id).sort())
 assert.deepEqual(await canvasIds(),['lab-canvas'])
 await click('ws-ecology')
 assert.deepEqual(await canvasIds(),['eco-map','lab-canvas'])
 await click('eco-close')
 assert.deepEqual(await canvasIds(),['lab-canvas'])
 await click('ws-ecology')
 await snap('01-terreno')
 await paint('forest',[[-20,14],[-17,-10],[-14,-18],[12,-21],[21,-16],[21,4]],13)
 await snap('02-floresta')
 const before=await save()
 await paint('river',[[-1.3,7],[14,-10]],2.5)
 assert.match((await state())[0],/proteção/)
 assert.deepEqual(await save(),before)
 await paint('river',[[-30,-4],[-13,-2],[0,-6],[8,-4],[20,6],[31,8]],3)
 assert.match((await state())[0],/conectado/)
 await snap('03-curso')
 await paint('meadow',[[-4,13],[12,10],[17,2]],10)
 await paint('marsh',[[9,-5],[15,-1]],5)
 await paint('stone',[[-8,8],[-4,5],[-4,0]],3.5)
 await paint('mark',[[5,2]])
 await page.locator('#eco-biome').evaluate(e=>{e.closest('details').open=true})
 await change('biome','humid');await settled()
 await page.locator('#eco-biome').evaluate(e=>{e.closest('details').open=false})
 const authored=await save()
 assert.equal(authored.entities.length,1)
 assert.equal(authored.ecology.biome,'humid')
 assert.equal(authored.ecology.strokes.length,5)
 await click('lab-undo');assert.equal((await save()).ecology.biome,'temperate')
 await click('lab-redo');assert.deepEqual(await save(),authored)
 await snap('04-mapa')
 for(const layer of ['exposure','rock','slope','humidity','cover','moisture']){
  await change('layer',layer);await snap('05-'+layer)
 }
 for(const [regime,days] of [['dry',45],['rain',15]]){
  await change('weather',regime);await change('days',days);await click('eco-advance');await settled()
  report[regime]=await state()
  await snap('06-'+regime)
 }
 assert.notEqual(report.rain[2],report.dry[2])
 await change('weather','spring');await change('days',1);await click('eco-advance');await settled()
 const final=await save()
 assert.equal(final.ecology.history.length,3)
 assert.deepEqual(final.entities,authored.entities)
 await writeFile(out+'Vale-das-Aguas.json',JSON.stringify(final,null,2))
 await click('lab-undo')
 await load(final);assert.deepEqual(await save(),final)
 assert.equal(makeWorld(final).field.ecology.day,61)
 await change('layer','intent');await snap('07-reaberto')
 await (await download('lab-publish')).saveAs(out+'Vale-das-Aguas.html')
 const control=structuredClone(final)
 control.ecology.strokes=[]
 await load(control)
 await (await download('lab-publish')).saveAs(out+'controle.html')
 await load(final)
 assert.deepEqual(await save(),final)
 await click('eco-view')
 assert.deepEqual(await canvasIds(),['lab-canvas'])
 await click('eco-plan')
 assert.deepEqual(await save(),final)
 assert.deepEqual(await canvasIds(),['eco-map','lab-canvas'])
 await click('eco-view')
 await frames('vista',5)
 await snap('08-vista')
 await click('eco-bank');await frames('margem',5)
 await snap('09-margem')
 await page.close()
 page=await open(out+'controle.html')
 await ready()
 await frames('controle',24)
 await snap('10-controle')
 await page.close()
 page=await open(out+'Vale-das-Aguas.html')
 await ready()
 assert.deepEqual(await page.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent)),final)
 assert.equal(await page.locator('#ws').count(),0)
 assert.equal((await motion()).day,'61')
 await frames('pintado',24)
 await snap('10-jogo')
 await page.keyboard.press('h')
 await page.waitForFunction(()=>document.getElementById('lab-player-motion').dataset.carried==='1')
 report.taken=await motion()
 await page.reload();await ready()
 report.restored=await motion()
 assert.equal(report.restored.carried,'1')
 await page.keyboard.down('w')
 const start=await motion()
 await page.waitForFunction(z=>Number(document.getElementById('lab-player-motion').dataset.z)<z-1,Number(start.z))
 await page.keyboard.up('w')
 report.walk=await motion()
 await snap('11-caminhada')
 await frames('jogo',10)
 await page.keyboard.press('j')
 await page.waitForFunction(()=>document.getElementById('lab-player-motion').dataset.carried==='0',null,{timeout:30000})
 report.placed=await motion()
 await page.reload();await ready()
 report.reopened=await motion()
 assert.equal(report.reopened.carried,'0');assert.equal(report.reopened.removed,'1')
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[])
 console.log('PASS · round trip, offline ecology, persisted action, native movement')
}catch(error){
 report.failure=error.message.slice(0,500)
 console.error(report.failure)
 if(page&&!page.isClosed())console.error(await state().catch(()=>null))
 throw error
}finally{
 await writeFile(out+'browser.json',JSON.stringify(report,null,2));await browser.close()
}
