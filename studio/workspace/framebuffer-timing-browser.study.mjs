// Standalone/private causal diagnostic. Run only when explicitly authorized;
// existing operation-vfx-browser.mjs and all CI gates remain unchanged.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {traceFramebuffers,framebufferCheckpoint} from './framebuffer-trace.mjs'
import {installFramebufferTiming,summarizeTiming} from './framebuffer-timing-study.mjs'
const effect={version:1,seed:29,components:[
 {type:'core',position:[0,.6,0],color:'#ffe6ff',size:.65,duration:3,fadeIn:.06,fadeOut:.5},
 {type:'halo',position:[0,.6,0],color:'#e850ff',size:1.65,opacity:.65,duration:3,fadeOut:.5},
 {type:'ring',position:[0,.1,0],color:'#e850ff',size:1.3,duration:3,fadeOut:.5}]}
const base={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[{id:1,kind:'block',x:0,z:5.4,y:0,scale:1,yaw:0,solid:true}],studioRecipes:{version:1,items:[{kind:'vfx',key:'marco',data:effect},{kind:'vfx',key:'mao',data:{version:1,components:[{type:'ring',socket:'hand_l',duration:1,size:.5}]}}],links:[]}}
const out=resolve(process.env.STUDIO_GL_TIMING_OUT??'dist/framebuffer-timing-study');await mkdir(out,{recursive:true})
const targets=[{name:'candidate',path:resolve(process.env.STUDIO_GL_TIMING_TARGET??'dist/studio.html')}]
if(process.env.STUDIO_GL_TIMING_BASELINE)targets.unshift({name:'baseline',path:resolve(process.env.STUDIO_GL_TIMING_BASELINE)})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const cases=[]
const expected=process.env.STUDIO_GL_TIMING_EXPECT_BROWSER
if(expected&&browser.version()!==expected){console.error(JSON.stringify({diagnostic:'inconclusive-browser-version-mismatch',expected,actual:browser.version()}));await browser.close();throw Error('Affected Chrome version not available; no diagnostic trial executed')}
const save=async p=>JSON.parse(await readFile(await (await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]))[0].path(),'utf8'))
const load=async p=>{await p.setInputFiles('#lab-file',{name:'operation-vfx.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(base))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function frames(p,n=12){const goal=await p.evaluate(n=>window.studioTimingStudy.frames()+n,n);await p.waitForFunction(goal=>window.studioTimingStudy.frames()>=goal,goal,{timeout:15000})}
async function mark(p,name){await p.evaluate(name=>window.studioTimingStudy.mark(name),name)}
async function trial(target,arm,index){
 const label=`${target.name}-${arm}${index}`,p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:860}});p.setDefaultTimeout(30000)
 const record={label,arm,target:target.name,errors:[],network:[],cdpRaw:[],checkpoints:[]};cases.push(record)
 let cdp
 try{
  await traceFramebuffers(p,label);await installFramebufferTiming(p,label)
  p.on('pageerror',e=>record.errors.push({kind:'page',message:e.message,receivedAt:Date.now()}))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))record.errors.push({kind:'console',message:m.text(),receivedAt:Date.now(),location:m.location()})})
  p.on('request',r=>{if(/^https?:/.test(r.url()))record.network.push(r.url())})
  // Browser log-entry timestamp when exposed; missing CDP raw event is not
  // evidence of no error. Console error collection above remains mandatory.
  cdp=await p.context().newCDPSession(p);await cdp.send('Log.enable');cdp.on('Log.entryAdded',({entry})=>{if(/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(entry.text))record.cdpRaw.push({text:entry.text,timestamp:entry.timestamp,source:entry.source,level:entry.level})})
  await p.goto(pathToFileURL(target.path).href,{waitUntil:'domcontentloaded'});await p.waitForSelector('#ws:not([inert])');await load(p)
  await p.locator('#ops-panel summary').click();const ops=id=>p.locator('#ops-'+id)
  await ops('kind').selectOption('interaction');await ops('entity').selectOption('1');await ops('label').fill('Confirmar marco')
  await frames(p);await mark(p,'idle');if(arm==='B')await p.evaluate(()=>window.studioTimingStudy.pressure(72));await frames(p)
  await mark(p,'no-op-save');const saved=await save(p);assert.equal(saved.operations,undefined);await frames(p)
  await mark(p,'accepted-add');await ops('add').click();await ops('status').filter({hasText:'Etapas salvas'}).waitFor();await frames(p)
  // Same accepted authored path and link eligibility as the existing strict VFX route.
  await mark(p,'bind');const catalog=p.locator('#recipe-library');if(!await catalog.evaluate(n=>n.open))await catalog.locator('summary').click()
  const recipe=id=>p.locator('#recipe-'+id);await recipe('key').selectOption('mao');assert.equal(await recipe('target').locator('option[value="operation:target-1"]').count(),0)
  await recipe('key').selectOption('marco');await recipe('target').selectOption('operation:target-1');assert.equal(await recipe('loop').isHidden(),true);await recipe('bind').click()
  const authored=await save(p);assert.deepEqual(authored.studioRecipes.links,[{key:'marco',target:'operation:target-1',anchor:'root',loop:false}]);assert.equal(authored.operations.targets.length,1);await frames(p)
  await mark(p,'denied-remove');await ops('remove').click();await ops('status').filter({hasText:'Alvo de operação inexistente'}).waitFor();await frames(p)
  await mark(p,'after-denial-save');assert.deepEqual(await save(p),authored);await frames(p)
  await p.evaluate(()=>window.studioTimingStudy.pressure(0));await framebufferCheckpoint(p,'timing study semantic path finished');record.semantic=true
 }catch(error){record.failure=String(error);record.semantic=false}
 finally{
  try{record.timing=await p.evaluate(()=>window.studioTimingStudy.read());record.renderer=record.timing.renderer;record.aa=record.timing.aa;record.summary=summarizeTiming(record.timing);const t=record.timing;record.rawTimeline=record.cdpRaw.map(r=>{const at=r.timestamp-t.timeOrigin;return {at,source:'CDP Log.entryAdded',near:t.records.filter(e=>Math.abs(e.at-at)<=150).slice(-30)}});record.hostTimeline=record.errors.map(r=>{const at=r.receivedAt-t.timeOrigin;return {at,source:'host console receipt; includes unknown delivery delay',near:t.records.filter(e=>Math.abs(e.at-at)<=150).slice(-30)}});record.pressureObserved=Object.values(record.summary).some(x=>x.pressureFrames>0);record.resizeObserved=Object.values(record.summary).some(x=>x.observedAdaptiveChange)}catch(error){record.timingError=String(error)}
  record.checkpoints.push(await p.evaluate(()=>window.studioFramebufferState?.()??[]).catch(error=>({error:String(error)})))
  // Persist each arm even when strict semantic/error checks failed.
  await writeFile(join(out,label+'.json'),JSON.stringify(record,null,2));await cdp?.detach().catch(()=>{});await p.close()
 }
}
try{
 for(const target of targets){target.sha256=createHash('sha256').update(await readFile(target.path)).digest('hex');for(const [index,arm] of ['A','B','A','B'].entries())await trial(target,arm,index+1)}
 const overview={browser:browser.version(),targets,cases:cases.map(({timing,...r})=>r),limitation:'JS submission/DOM/backing telemetry, not browser compositor or GPU completion. A/B is valid only when observed stable and adaptive evidence differ under same CSS/AA; pressure itself confounds scheduling.'}
 await writeFile(join(out,'overview.json'),JSON.stringify(overview,null,2));console.log(JSON.stringify(overview))
 assert.ok(cases.every(c=>c.semantic&&!c.timingError&&c.aa===true&&/SwiftShader/i.test(c.renderer??'')),'semantic/telemetry/actual native AA SwiftShader diagnostic failed')
 const validContrast=cases.some(c=>c.arm==='A'&&Object.values(c.summary??{}).some(p=>p.backingStable))&&cases.some(c=>c.arm==='B'&&c.pressureObserved&&c.resizeObserved)
 console.log(JSON.stringify({diagnosticContrast:validContrast?'observed stable and adaptive windows; association only':'inconclusive: stable/adaptive contrast not observed'}))
 // Explicitly do not treat a warning as success even when control reproduces it.
 assert.deepEqual(cases.flatMap(c=>c.errors),[]);assert.deepEqual(cases.flatMap(c=>c.network),[])
}finally{await browser.close()}
