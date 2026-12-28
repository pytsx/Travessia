// Separate backend diagnostic against exact production Studio. The original
// affected operation fixture is lab/direct rendering (HDR off by authored
// default). Do not force HDR there. Check it separately with real authored
// outdoor HDR after the same route. Never change a production or required gate.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {affectedChrome,backendArms,backendArguments,assessBackend,classifyBackendTrials} from './framebuffer-backend-study.mjs'
const effect={version:1,seed:29,components:[
 {type:'core',position:[0,.6,0],color:'#ffe6ff',size:.65,duration:3,fadeIn:.06,fadeOut:.5},
 {type:'halo',position:[0,.6,0],color:'#e850ff',size:1.65,opacity:.65,duration:3,fadeOut:.5},
 {type:'ring',position:[0,.1,0],color:'#e850ff',size:1.3,duration:3,fadeOut:.5}]}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[{id:1,kind:'block',x:0,z:5.4,y:0,scale:1,yaw:0,solid:true}],studioRecipes:{version:1,items:[{kind:'vfx',key:'marco',data:effect},{kind:'vfx',key:'mao',data:{version:1,components:[{type:'ring',socket:'hand_l',duration:1,size:.5}]}}],links:[]}}
const environment={mode:'outdoor',weather:'clear',hour:10,ground:0x657949,hdr:true,surface:'plain',surfaceScale:5,surfaceBump:.19,surfaceFinish:'legacy'}
const target=resolve('dist/studio.html'),out=resolve('dist/framebuffer-backend-study');await mkdir(out,{recursive:true})
const save=async p=>JSON.parse(await readFile(await (await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]))[0].path(),'utf8'))
const load=async(p,doc)=>{await p.setInputFiles('#lab-file',{name:'operation-vfx.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function observe(page){
 await page.addInitScript(()=>{
  let context=null,frames=0,draws=0,postDraws=0,lastProgram=null,viewport=null,phase='open'
  const programs=new WeakMap(),events=[],p=WebGL2RenderingContext.prototype,canvas=HTMLCanvasElement.prototype
  const getContext=canvas.getContext
  canvas.getContext=function(type,...args){const gl=Reflect.apply(getContext,this,[type,...args]);if(type==='webgl2'&&this.id==='lab-canvas'&&gl)context=gl;return gl}
  const wrap=(name,fn)=>{const old=p[name];p[name]=function(...args){const result=Reflect.apply(old,this,args);if(this===context)fn(args,result);return result}}
  wrap('getUniformLocation',([program,name],loc)=>{if(loc&&['manualFocus','optics'].includes(name)){let names=programs.get(program);if(!names){names=new Set();programs.set(program,names)}names.add(name)}})
  wrap('useProgram',([program])=>{lastProgram=program})
  wrap('viewport',args=>{viewport=args})
  for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])wrap(name,()=>{draws++;const names=lastProgram&&programs.get(lastProgram);if(viewport?.[2]>100&&viewport?.[3]>100&&names?.has('manualFocus')&&names.has('optics'))postDraws++})
  const raf=window.requestAnimationFrame
  window.requestAnimationFrame=function(fn){return Reflect.apply(raf,this,[function(t){const before=draws;try{return Reflect.apply(fn,this,[t])}finally{if(draws>before)frames++}}])}
  for(const name of ['click','change','keydown'])addEventListener(name,e=>{if(e.isTrusted&&events.length<128)events.push({name,phase,target:e.target?.closest?.('[id]')?.id??null,at:performance.now()})},true)
  window.studioBackendStudy=Object.freeze({mark(name){phase=name},frames(){return frames},read(){if(!context)return null;const ext=context.getExtension('WEBGL_debug_renderer_info'),c=context.canvas
   return {renderer:ext?context.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,aa:context.getContextAttributes()?.antialias,colorBufferFloat:context.getSupportedExtensions()?.includes('EXT_color_buffer_float')===true,frames,draws,postDraws,size:[c.width,c.height,c.clientWidth,c.clientHeight,devicePixelRatio],events:structuredClone(events),phase}}})
 })
}
const waitFrames=async(p,count=12)=>{const goal=await p.evaluate(n=>window.studioBackendStudy.frames()+n,count);await p.waitForFunction(n=>window.studioBackendStudy.frames()>=n,goal,{timeout:15000})}
const mark=async(p,name)=>p.evaluate(name=>window.studioBackendStudy.mark(name),name)
async function receipt(p,browser){return {...(await p.evaluate(()=>window.studioBackendStudy.read())),version:browser.version()}}
const cases=[]
for(const [index,arm] of backendArms.entries()){
 const label=arm+'-'+(index+1),record={arm,label,semantic:false,errors:[],network:[],cdpRaw:[]};cases.push(record)
 let browser,p,cdp
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:backendArguments(arm)})
  if(browser.version()!==affectedChrome)throw Error('INCONCLUSIVE: actual browser version mismatch '+browser.version())
  async function openNative(route){
   const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}});page.setDefaultTimeout(30000)
   await traceFramebuffers(page,label+'-'+route);await observe(page)
   page.on('pageerror',e=>record.errors.push({kind:'page',route,message:e.message}))
   page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))record.errors.push({kind:'console',route,message:m.text()})})
   page.on('request',r=>{if(/^https?:/.test(r.url()))record.network.push({route,url:r.url()})})
   const session=await page.context().newCDPSession(page);await session.send('Log.enable');session.on('Log.entryAdded',({entry})=>{if(/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(entry.text))record.cdpRaw.push({route,message:entry.text,timestamp:entry.timestamp,source:entry.source})})
   await page.goto(pathToFileURL(target).href,{waitUntil:'domcontentloaded'});await page.waitForSelector('#ws:not([inert])')
   return {page,session}
  }
  {const native=await openNative('lab');p=native.page;cdp=native.session}
  await load(p,base);await waitFrames(p)
  record.lab=await receipt(p,browser)
  if(!assessBackend(arm,record.lab).valid)throw Error('INCONCLUSIVE: no actual required backend/AA/float support')
  assert.equal(record.lab.postDraws,0,'affected lab direct route must not be changed to HDR')
  await p.locator('#ops-panel summary').click();const ops=id=>p.locator('#ops-'+id)
  await ops('kind').selectOption('interaction');await ops('entity').selectOption('1');await ops('label').fill('Confirmar marco')
  await waitFrames(p);await mark(p,'idle');await waitFrames(p)
  await mark(p,'no-op-save');const saved=await save(p);assert.equal(saved.operations,undefined);await waitFrames(p)
  await mark(p,'accepted-add');await ops('add').click();await ops('status').filter({hasText:'Etapas salvas'}).waitFor();await waitFrames(p)
  await mark(p,'bind');const catalog=p.locator('#recipe-library');if(!await catalog.evaluate(n=>n.open))await catalog.locator('summary').click()
  const recipe=id=>p.locator('#recipe-'+id);await recipe('key').selectOption('mao');assert.equal(await recipe('target').locator('option[value="operation:target-1"]').count(),0)
  await recipe('key').selectOption('marco');await recipe('target').selectOption('operation:target-1');assert.equal(await recipe('loop').isHidden(),true);await recipe('bind').click()
  const authored=await save(p);assert.deepEqual(authored.studioRecipes.links,[{key:'marco',target:'operation:target-1',anchor:'root',loop:false}]);assert.equal(authored.operations.targets.length,1);await waitFrames(p)
  await mark(p,'denied-remove');await ops('remove').click();await ops('status').filter({hasText:'Alvo de operação inexistente'}).waitFor();await waitFrames(p)
  await mark(p,'after-denial-save');assert.deepEqual(await save(p),authored);await waitFrames(p)
  await mark(p,'lab-reopen');await load(p,authored);assert.deepEqual(await save(p),authored);await waitFrames(p)
  record.lab=await receipt(p,browser);assert.equal(record.lab.postDraws,0)
  await p.screenshot({path:join(out,label+'-lab.png'),timeout:30000})
  await framebufferCheckpoint(p,label+' lab semantic route complete')
  record.labFramebuffers=await p.evaluate(()=>window.studioFramebufferState?.()??[])
  await cdp.detach();cdp=undefined;await p.close();p=undefined
  // A fresh page within the same backend process keeps delayed lab console
  // events attributable to their real page, rather than to an HDR phase.
  {const native=await openNative('hdr');p=native.page;cdp=native.session}
  await mark(p,'outdoor-hdr');await load(p,{...authored,environment})
  const hdrDoc=await save(p);assert.deepEqual(hdrDoc.environment,environment)
  await p.waitForFunction(()=>window.studioBackendStudy.read()?.postDraws>4,undefined,{timeout:30000})
  record.hdr=await receipt(p,browser);assert.ok(assessBackend(arm,record.hdr).valid&&record.hdr.postDraws>4,'INCONCLUSIVE: actual HDR finish not observed')
  await waitFrames(p);await p.screenshot({path:join(out,label+'-hdr.png'),timeout:30000})
  await framebufferCheckpoint(p,label+' actual HDR receipt');record.semantic=true
 }catch(error){record.failure=String(error)}
 finally{
  if(p)record.last=await p.evaluate(()=>window.studioBackendStudy?.read()).catch(()=>null)
  if(p)record.framebuffers=await p.evaluate(()=>window.studioFramebufferState?.()??[]).catch(()=>null)
  await writeFile(join(out,label+'.json'),JSON.stringify(record,null,2));await cdp?.detach().catch(()=>{});await browser?.close()
 }
}
const classification=classifyBackendTrials(cases),overview={targetSha256:createHash('sha256').update(await readFile(target)).digest('hex'),expectedChrome:affectedChrome,cases,classification,limitation:'Browser/backend contrast only, no compositor causality. The affected lab direct route remains identical; HDR is separately authored and observed on fresh pages. Four fresh serial processes, no injected pressure, quality override or required-gate changes.'}
await writeFile(join(out,'overview.json'),JSON.stringify(overview,null,2));console.log(JSON.stringify(overview))
assert.ok(classification.strictPass,'Backend diagnostic did not pass strict native checks: '+classification.result)
