// Diagnostic-only native journey: resumed cleared Selva bridge -> actual
// Aqueronte arrival -> progressive mount of the next destination Vendaval.
// Test build reads lab pose/route to steer trusted keyboard inputs; no writes
// to game, physics, player position, route, clock, renderer or sim state.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {bridgeCases,completedCampaignFixture} from './campaign-link-fixtures.mjs'
const from=Number(process.env.BRIDGE_CASE??0),quality=Number(process.env.BRIDGE_QUALITY??2),out=resolve(process.env.SNAP_DIR??'dist/bridge-preparation-profile')
assert(Number.isInteger(from)&&from>=0&&from<6&&Number.isInteger(quality)&&quality>=0&&quality<=2);mkdirSync(out,{recursive:true})
const link=bridgeCases[from],nextLink=bridgeCases[from+1],data=completedCampaignFixture(from)
// A valid persisted cleared checkpoint is deliberately supplied, not a claim
// this timing run replayed prior boss/bridge fights. No actor state injection
// after the normal menu loads the save. Seed N+2 to avoid random variations.
data.seeds[from+2]=234892+from;data.kills+=link.encounterIds.length;if(link.farewell)data.levels[from].farewell=true
data.connection={id:link.id,version:1,seeds:[data.seeds[from],data.seeds[from+1]],checkpoint:'cleared',defeated:[...link.encounterIds]}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true,acceptDownloads:true})
page.setDefaultTimeout(240000)
const errors=[],network=[],route=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
const pose=()=>page.evaluate(()=>{const g=lab.game,b=lab.view.campaignBridge,p=g.p;return{chapter:g.i,mode:g.mode,link:b?.link?.id,committed:b?.committed,origin:b?.origin,progress:b?.progress,target:b?.target,x:p.x,z:p.z,yaw:p.yaw,hp:p.hp,grounded:p.grounded,time:g.time,kills:g.data.kills,deaths:g.data.deaths,loading:!document.querySelector('#loading').hidden,pending:b?.lifecycle?.pending,quality:lab.settings.quality,arrivalTerrainPrepared:g.character?.terrainPrepared??null,arrivalTerrainTiming:b?.timing?.filter(t=>/^(amostras chegada|validar amostras chegada|preparar física chegada|criar física destino)$/.test(t.name)),pbrWorker:lab.view?.pbrWorkerFactory?.stats}})
const held=new Set()
async function key(k,state){if(state&&!held.has(k)){await page.keyboard.down(k);held.add(k)}else if(!state&&held.has(k)){await page.keyboard.up(k);held.delete(k)}}
const release=async()=>{for(const k of [...held])await key(k,false)}
try{
 await page.addInitScript(({data,quality})=>{localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.1.campanha.'+data.name.toLocaleLowerCase('pt-BR'),JSON.stringify(data));localStorage.setItem('comedia.settings',JSON.stringify({quality,vol:0,music:0,voices:false,third:false,postprocessing:true,motion:false,depthOfField:false,motionBlur:false}));Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})},{data,quality})
 const url=pathToFileURL(resolve(process.env.BRIDGE_HTML??'dist/test-index.html')).href+'?profile=1';await page.goto(url);assert.equal(new URL(page.url()).search,'?profile=1')
 await page.getByRole('button',{name:'Campanha',exact:true}).click();await page.getByRole('button',{name:'Continuar · '+link.region,exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden&&lab.game&&lab.view?.campaignBridge?.active)
 const start=await pose(),startWall=Date.now();assert.equal(start.chapter,from);assert.equal(start.link,link.id);assert.equal(start.quality,quality);route.push(start);console.log('N+2 native route start',JSON.stringify(start))
 // Real keyboard navigation. Route geometry is observed, never rewritten.
 // Steering releases forward on large heading errors to keep narrow deck safe.
 const deadline=Date.now()+600000;let lastLog=0
 while(Date.now()<deadline){
  const s=await pose();if(s.chapter===from+1){route.push(s);break}
  if(s.mode!=='play'||!s.target||s.loading||s.hp<=0)throw Error('Unexpected native traversal '+JSON.stringify(s))
  const desired=Math.atan2(s.target.x-s.x,s.z-s.target.z),delta=Math.atan2(Math.sin(desired-s.yaw),Math.cos(desired-s.yaw))
  await key('ArrowLeft',delta<-.10);await key('ArrowRight',delta>.10);await key('KeyW',Math.abs(delta)<.65);await key('ShiftLeft',true)
  if(route.length<1000)route.push(s)
  if(Date.now()-lastLog>10000){console.log('N+2 route',JSON.stringify({chapter:s.chapter,link:s.link,progress:s.progress,x:s.x,z:s.z,yaw:s.yaw,desired,delta,grounded:s.grounded,time:s.time,hp:s.hp}));lastLog=Date.now()}
  await page.waitForTimeout(220)
 }
 await release();const arrived=await pose(),arrivalWall=Date.now();console.log('N+2 arrival; waiting actual next-link',JSON.stringify(arrived));assert.equal(arrived.chapter,from+1);assert.equal(arrived.deaths,start.deaths);assert.equal(arrived.kills,start.kills)
 if(process.env.BRIDGE_ARRIVAL_ONLY==='1'){
  const arrivals=route.filter(s=>s.link===link.id&&s.arrivalTerrainTiming?.some(t=>t.name==='preparar física chegada'||t.name==='criar física destino'))
  if(arrived.link===link.id)arrivals.push(arrived)
  const stageTimes=arrivals.at(-1)?.arrivalTerrainTiming??[]
  assert(stageTimes.some(t=>t.name==='preparar física chegada'||t.name==='criar física destino'),'Missing actual arrival physics stage')
  if(process.env.BRIDGE_REQUIRE_REUSE==='1')assert.equal(arrived.arrivalTerrainPrepared,true,'Actual destination did not consume staged samples')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  // Capture the normal exported detailed F9 receipt after the timed arrival,
  // not additional draws, synthetic clock advancement or instrumentation.
  const pendingF9=page.waitForEvent('download');await page.keyboard.press('F9')
  const downloadF9=await pendingF9,reportFile=join(out,'f9-native-arrival.json');await downloadF9.saveAs(reportFile)
  const f9=JSON.parse(readFileSync(reportFile,'utf8'))
  const f9Stages=[...f9.stalls,f9.worst,f9.last].filter(r=>r&&Object.keys(r.systemsMs??{}).some(k=>/ponte: (preparar física chegada|criar física destino|amostras chegada|validar amostras chegada)/.test(k)))
  writeFileSync(join(out,'proof.json'),JSON.stringify({start,arrived,stageTimes,route,errors,network,arrivalReadiness:{wallMs:arrivalWall-startWall,simulationSeconds:arrived.time-start.time},f9Stages},null,2))
  console.log('Actual arrival heightfield receipt',JSON.stringify({prepared:arrived.arrivalTerrainPrepared,stageTimes}))
 }else{

 // Must wait for N+2 actual gameplay preparation. Existing entry-only test
 // and initial loading don't execute this progressive mount.
 await page.waitForFunction(id=>lab.view?.campaignBridge?.link?.id===id&&lab.game.i===lab.view.campaignBridge.link.from,nextLink.id,{timeout:Number(process.env.BRIDGE_PREPARE_TIMEOUT??420000)})
 const actual=await pose(),readyWall=Date.now();console.log('N+2 prepared',JSON.stringify(actual));assert.equal(actual.chapter,from+1);assert.equal(actual.link,nextLink.id);assert(!actual.loading);assert.equal(actual.quality,quality)
 const pending=page.waitForEvent('download');await page.keyboard.press('F9');const download=await pending,reportFile=join(out,'f9-native-next-link.json');await download.saveAs(reportFile)
 const report=JSON.parse(readFileSync(reportFile,'utf8')),matches=[...report.stalls,report.worst,report.last].filter(r=>r?.events?.ponteMontagemFilhosMs&&r.events.ponteMontagemContexto?.includes(nextLink.id+'/'+(from+2)+'/q'+quality)),rows=[...new Map(matches.map(r=>[r.frame,r])).values()]
 assert(rows.length>0,'No progressive next-link receipts on actual F9; do not claim initial loading as evidence')
 for(const row of rows){const e=row.events,total=Object.values(e.ponteMontagemFilhosMs).reduce((a,b)=>a+b,0),coarse=row.systemsMs['ponte: montar destino'];assert(Math.abs(total-e.ponteMontagemTotalMs)<.0001);assert(Number.isFinite(coarse)&&total<=coarse+.1);assert(e.ponteMontagemMaiorFilhoMs<=e.ponteMontagemMaiorFatiaMs&&e.ponteMontagemMaiorFatiaMs<=total+.0001)}
 const labels=new Set(rows.flatMap(row=>Object.keys(row.events.ponteMontagemFilhosMs)));for(const name of ['pbr-soil','pbr-trail','pbr-rock'])assert(labels.has(name),'Missing actual layer receipt '+name)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const top=rows.sort((a,b)=>b.events.ponteMontagemMaiorFilhoMs-a.events.ponteMontagemMaiorFilhoMs).slice(0,10).map(r=>({frame:r.frame,wallMs:r.ms,cpuMs:r.callbackMs,programsDelta:r.programsDelta,system:r.systemsMs['ponte: montar destino'],events:r.events}))
 writeFileSync(join(out,'proof.json'),JSON.stringify({start,arrived,actual,readiness:{wallMs:readyWall-arrivalWall,simulationSeconds:actual.time-arrived.time},route,top,rows:rows.length,errors,network},null,2));console.log('Actual normal N+2 F9 receipts',JSON.stringify(top,null,2))
 }
}finally{await release();await browser.close()}
