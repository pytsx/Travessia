// Actual offline playable preview. Every resource, tool, field, water and
// travel operation uses trusted native pointer/key input. The diagnostic
// artifact exposes existing read-only snapshots; no mutation or time jump.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {triangleLevelAt} from '@travessia/engine/surface-basin'
import {advanceBed} from '../src/farming.js'
import {pressControl,pressPin,workCell} from './input.mjs'
const dir=resolve(process.env.VEREDAS_PROOF??'dist/research-cultivation-proof');mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await browser.newPage({viewport:{width:1366,height:768},offline:true,...(process.env.VEREDAS_RECORD==='1'?{recordVideo:{dir,size:{width:1366,height:768}}}:{})})
const errors=[],network=[],events=[],edges=[];let stage='boot'
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await page.addInitScript(()=>{window.__waterProofInput=[];document.addEventListener('click',e=>window.__waterProofInput.push({trusted:e.isTrusted,button:e.button,pointerType:e.pointerType??null,id:e.target?.closest?.('button')?.id??e.target?.id??null,x:e.clientX,y:e.clientY}),{capture:true,passive:true})})
const state=()=>page.evaluate(()=>veredas.state()),basin=()=>page.evaluate(()=>veredas.basin()),cultivation=()=>page.evaluate(()=>veredas.cultivationWater())
const wait=(fn,arg=null,timeout=180000)=>page.waitForFunction(fn,arg,{timeout,polling:100})
async function bootReady(probes=true){
 if(errors.length)throw Error('Native boot: '+errors.join('; '))
 let rejectBoot;const failure=new Promise((_,reject)=>{rejectBoot=reject})
 const onPageError=e=>rejectBoot(Error('Native boot: '+e.message)),onConsole=m=>{if(m.type()==='error')rejectBoot(Error('Native boot: '+m.text()))}
 page.on('pageerror',onPageError);page.on('console',onConsole)
 try{
  const handle=await Promise.race([failure,wait(probes=>{
   const loading=document.querySelector('#loading'),message=loading?.textContent??''
   if(loading&&!loading.hidden&&message.includes('O save anterior foi preservado'))return {failure:message}
   if(loading?.hidden&&(!probes||window.veredas?.state().player.grounded&&!veredas.state().pending))return {ready:true}
   return false
  },probes)]);const result=await handle.jsonValue();await handle.dispose()
  if(result.failure||errors.length)throw Error('Native boot: '+(result.failure??errors.join('; ')))
 }finally{page.off('pageerror',onPageError);page.off('console',onConsole)}
}
const click=id=>pressControl(page,'#'+id,60000)
const shot=async label=>{
 events.push({label,s:await state(),water:await basin(),crop:await cultivation(),message:await page.locator('#message').textContent(),balance:await page.locator('#water-vessel-balance').textContent()})
 await page.screenshot({path:dir+'/'+label+'.png'})
 console.log('Cultivation native '+label,JSON.stringify({tick:events.at(-1).s.tick,water:events.at(-1).water.stats,crop:events.at(-1).crop,message:events.at(-1).message}))
}
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<e,`${a} != ${b}`)
const normalSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('travessia:veredas:')).sort(([a],[b])=>a.localeCompare(b)))
const formerSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('research:water-vessel:')).sort(([a],[b])=>a.localeCompare(b)))
const waterSlot='research:water-cultivation:v1:travessia:veredas:3:4172:regional-v1'
const save=()=>page.evaluate(slot=>JSON.parse(localStorage.getItem(slot)??'null'),waterSlot)
const checkMass=r=>{const s=r.stats;if(s){near(s.volumeM3+s.cargoM3+s.soilM3+s.evaporatedM3+s.surfaceEvaporatedM3+s.drainedM3+s.uptakeM3,s.sourceM3);near(s.totalM3,s.sourceM3)}}
function wetPoint(record){
 const keys=JSON.parse(record.bedKey)[1],choices=[]
 for(let i=0;i<keys.length;i++)if(record.volumes[i]>0){
  const p=keys[i].split(';').map(s=>JSON.parse(s)),[a,b,c]=p
  const area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))*.5
  const y=p.map(q=>q[1]).sort((a,b)=>a-b),level=triangleLevelAt({area,y,mean:y.reduce((a,b)=>a+b,0)/3},record.volumes[i])
  for(const a0 of [.025,.05,.1,.2,.4,.6,.8,.9,.95])for(const b0 of [.025,.05,.1,.2,.4,.6,.8,.9,.95])if(a0+b0<.99){
   const [x,g,z]=p.reduce((q,r,j)=>q.map((v,k)=>v+r[k]*[a0,b0,1-a0-b0][j]),[0,0,0]);if(level-g>.003)choices.push({x,z,depth:level-g})
  }
 }
 choices.sort((a,b)=>b.depth-a.depth);assert(choices.length,'no genuinely wet polygon available for capture');return choices[0]
}
async function target(x,z){
 const q=await page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
 assert(q&&q.x>=0&&q.x<=1366&&q.y>=0&&q.y<=768)
 const px=Math.round(q.x),py=Math.round(q.y)
 assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[px,py]),'world','projected target must be actual scene hit')
 await page.mouse.move(px,py)
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
 await page.mouse.click(px,py)
}
async function travelX(key,x){
 await page.keyboard.down('Shift');await page.keyboard.down(key)
 try{await wait(([x,sign])=>sign*(veredas.state().player.x-x)>=0,[x,key==='d'?1:-1],120000)}
 finally{await page.keyboard.up(key);await page.keyboard.up('Shift')}
 await wait(()=>veredas.state().player.grounded&&!veredas.state().pending)
}
async function settleFeet(){
 await page.evaluate(()=>{window.__waterPriorFeet=null})
 await page.waitForFunction(()=>{const p=veredas.state().player,prior=window.__waterPriorFeet;window.__waterPriorFeet=p;return prior&&p.grounded&&Math.abs(p.vy)<.01&&Math.hypot(p.x-prior.x,p.z-prior.z,p.y-prior.y)<.002})
 return (await state()).player
}
// Under video encoding a short wall-clock pulse may end before the next
// simulated frame. Keep real keys down only until read-only KCC evidence
// confirms actual progress. No assignment or repeated game operation.
async function route(x,z,tolerance=.30,check=null){
 let player=await settleFeet(),stride=.30
 const reached=p=>check?check(p):Math.hypot(x-p.x,z-p.z)<=tolerance
 const dirs=[[-1,0,['KeyA']],[1,0,['KeyD']],[0,-1,['KeyW']],[0,1,['KeyS']],[-1,-1,['KeyA','KeyW']],[-1,1,['KeyA','KeyS']],[1,-1,['KeyD','KeyW']],[1,1,['KeyD','KeyS']]]
 for(let i=0;i<48&&!reached(player);i++){
  const prior=player
  let best=null,queue=[{x:player.x,z:player.z,first:null}],seen=new Set()
  for(let depth=0;depth<3;depth++){
   const next=[]
   for(const a of queue)for(const d of dirs){
    const n=Math.hypot(d[0],d[1]),q={x:a.x+d[0]*stride/n,z:a.z+d[1]*stride/n,first:a.first??d}
    const key=[q.x,q.z].map(v=>Math.round(v/.03)).join(',')
    if(seen.has(key))continue;seen.add(key)
    const score=Math.hypot(x-q.x,z-q.z)+(depth*.01)
    if(!best||reached(q)&&!best.reached||reached(q)===best.reached&&score<best.score)best={d:q.first,score,reached:reached(q)}
    next.push(q)
   }
   queue=next;if(best?.reached)break
  }
  const keys=best.d[2]
  for(const key of keys)await page.keyboard.down(key)
  try{await page.waitForFunction(({x,z})=>{const p=veredas.state().player;return Math.hypot(p.x-x,p.z-z)>.075},{x:prior.x,z:prior.z},{timeout:3000})}
  catch(error){if(error.name!=='TimeoutError')throw error}
  finally{for(const key of keys)await page.keyboard.up(key)}
  player=await settleFeet()
  const moved=Math.hypot(player.x-prior.x,player.z-prior.z)
  if(moved>.015)stride=Math.max(.12,Math.min(.70,moved))
  console.log('Native KCC route',JSON.stringify({keys,moved,player:[player.x,player.z],target:[x,z]}))
 }
 assert(reached(player),'trusted KCC route did not reach target '+JSON.stringify({x,z,player}));return player
}
const url=pathToFileURL(resolve(process.env.VEREDAS_WATER_TEST_HTML??'dist/test-water-cultivation-veredas.html')).href
let report=null
try{
 await page.goto(url);await bootReady();assert.equal(await page.evaluate(()=>typeof veredas.chargeBasin),'undefined')
 const initial=await state(),normal=await normalSlots(),former=await formerSlots()
 assert.deepEqual(normal,[]);assert.deepEqual(former,[]);assert.equal(initial.surfaceBasinPilot,null)
 stage='dry-denial';await click('water-vessel-collect');await target(3,3)
 assert.equal((await state()).surfaceBasinPilot,null);assert.equal((await basin()).water.poured,0)
 assert.match(await page.locator('#message').textContent(),/Não há água/);await shot('01-dry-denied')
 stage='paid-tool-and-pit'
 for(const id of ['0:0:0','0:0:1','0:0:2'])await pressPin(page,id,60000)
 assert.deepEqual((await state()).bag,{twig:3,stone:3,seed:3})
 await click('inventory');await click('craft-hoe');await page.keyboard.press('Escape');await click('hoe')
 const workStance=p=>{const dx=Math.abs(3-p.x),dz=Math.abs(4.5-p.z),d=Math.hypot(dx,dz);return d>1.035&&d<1.24&&Math.hypot(Math.max(0,dx-.32),Math.max(0,dz-.32))<.73}
 await route(3.83,3.8,.30,workStance)
 await workCell(page,3,4.5,'hoe')
 assert.equal((await state()).matter.revision,1);assert.equal((await state()).matter.carried.length,1)
 await shot('02-paid-native-pit')
 stage='real-bed'
 await route(3.9,3.2,.30);await settleFeet();await click('till')
 await target(3,3.725)
 await wait(()=>veredas.state().beds.length===1)
 const first=(await state()).beds[0]
 assert(first.material==='dry-loam'&&!first.planted)
 assert(Math.hypot(first.x-3,first.z-3.725)<.15)
 await shot('03-real-dry-cultivation')
 stage='river-one-litre'
 await route(5.7,3.2,.30);await settleFeet()
 const sourceX=Number(process.env.VESSEL_RIVER_X??'8.12063825618735'),sourceZ=Number(process.env.VESSEL_RIVER_Z??'3.2')
 await click('water-vessel-collect');await target(sourceX,sourceZ)
 await wait(()=>veredas.basin().water?.cargoM3>.00099)
 let r=await basin();near(r.water.cargoM3,.001);near(r.stats.volumeM3,0);near(r.water.poured,.001);near(r.stats.soilM3,0)
 assert.deepEqual(r.water.receipts,[['river-inflow-1',.001]]);checkMass(r)
 await shot('04-real-river-one-litre')
 stage='sow'
 await route(3.75,3.46,.30);await settleFeet();await click('seed')
 await pressControl(page,'#pins [data-id="bed0"]',60000)
 await wait(()=>veredas.state().beds[0]?.planted)
 const before=await state(),dryOracle=structuredClone(before.beds[0]),beforeCrop=(await cultivation())[0]
 near(beforeCrop.baseline,beforeCrop.effective);await shot('05-sown-before-water')
 stage='pond-deposit'
 await click('water-vessel-deposit');await target(3.4912500381469727,4.508749961853027)
 await wait(()=>veredas.basin().water?.transfers?.at(-1)?.[1]==='deposit'&&veredas.basin().presentation.draws>0)
 r=await basin();near(r.water.cargoM3,0);near(r.water.transfers.at(-1)[2],.001);near(r.water.poured,.001);checkMass(r)
 assert(r.stats.volumeM3>0)
 const depositedAt=r.water.transfers.at(-1)[3]
 await shot('06-native-water-in-pit')
 stage='empty-denial'
 const priorTransfers=r.water.transfers.length
 await target(3.4912500381469727,4.508749961853027)
 await wait(()=>document.querySelector('#message').textContent.includes('Recipiente vazio'))
 assert.equal((await basin()).water.transfers.length,priorTransfers);await shot('07-empty-vessel-denied')
 stage='physical-infiltration'
 await wait(t=>{const s=veredas.state(),r=veredas.basin(),b=veredas.cultivationWater()[0];return s.tick>=t+180&&r.stats?.soilM3>0&&r.stats.volumeM3>0&&b?.effective>b.baseline},depositedAt)
 const hydrated=await state(),wetCrop=(await cultivation())[0]
 r=await basin();assert(r.stats.infiltratedM3>0&&r.stats.soilM3>0&&r.stats.volumeM3>0)
 assert(r.stats.evaporatedM3>0&&r.stats.surfaceEvaporatedM3>0&&r.stats.uptakeM3>0);checkMass(r)
 advanceBed(hydrated.seed,dryOracle,hydrated.tick,hydrated.climatology)
 near(hydrated.beds[0].moisture,dryOracle.moisture);assert(hydrated.beds[0].growth>dryOracle.growth,'finite water must improve actual growth at same weather and tick')
 const growthComparison={tick:hydrated.tick,dry:dryOracle.growth,watered:hydrated.beds[0].growth,baseline:wetCrop.baseline,effective:wetCrop.effective}
 await shot('08-infiltration-and-growth')
 stage='finite-recapture'
 await click('water-vessel-collect');const wet=wetPoint(r.water);await target(wet.x,wet.z)
 await wait(()=>veredas.basin().water?.transfers?.at(-1)?.[1]==='collect')
 r=await basin();const recap=r.water.transfers.at(-1)[2];assert(recap>0&&recap<.001);near(r.water.cargoM3,recap);assert.equal(r.water.receipts.length,1);checkMass(r)
 await shot('09-recaptured-only-free-water')
 stage='top-up'
 await route(5.7,3.2,.30);await settleFeet();await click('water-vessel-collect');await target(sourceX,sourceZ)
 await wait(()=>veredas.basin().water?.receipts?.length===2)
 r=await basin();near(r.water.receipts[1][1],.001-recap);near(r.water.cargoM3,.001);checkMass(r)
 await route(3.75,3.46,.30);await settleFeet()
 stage='direct-irrigation'
 await click('water-vessel-deposit');await pressControl(page,'#pins [data-id="bed0"]',60000)
 await wait(()=>veredas.basin().water?.transfers?.at(-1)?.[1]==='irrigate')
 r=await basin();const direct=r.water.transfers.at(-1);assert(direct[2]>0&&direct[2]<.001);checkMass(r)
 const remaining=r.water.cargoM3,transactions=r.water.transfers.length
 assert((await cultivation())[0].effective>.998)
 assert(r.stats.soilM3>0&&r.stats.volumeM3>0);await shot('10-direct-root-saturation')
 stage='saturation-denial'
 await pressControl(page,'#pins [data-id="bed0"]',60000)
 await wait(()=>document.querySelector('#message').textContent.includes('Solo já está totalmente irrigado'))
 r=await basin();assert.equal(r.water.transfers.length,transactions);near(r.water.cargoM3,remaining);checkMass(r)
 await shot('11-saturated-no-waste')
 stage='away-save'
 await travelX('d',18.6);await wait(()=>veredas.basin().paused)
 const away=await basin(),awayState=await state(),awayWater=away.water
 await wait(slot=>{const s=JSON.parse(localStorage.getItem(slot));return s?.player?.x>=18.6&&s.surfaceBasinPilot?.water?.transfers?.length>=5},waterSlot)
 const archived=await save();assert.deepEqual(archived.surfaceBasinPilot.water,awayWater)
 assert.equal(archived.flask,initial.flask)
 edges.push(...await page.evaluate(()=>window.__waterProofInput))
 await page.reload();await bootReady()
 const reopened=await basin();assert.deepEqual(reopened.water,awayWater);assert(reopened.paused)
 await shot('12-save-reopened-while-away')
 stage='return'
 await travelX('a',4.5);await wait(()=>!veredas.basin().paused)
 await route(3.75,3.46,.30);await settleFeet()
 const returned=await basin();checkMass(returned);assert.equal(returned.water.receipts.length,2)
 const final=await state();assert.equal(final.flask,initial.flask);assert.equal(final.matter.revision,1)
 assert.deepEqual(final.removed,awayState.removed);assert.equal(final.beds.length,1)
 await shot('13-returned-conserved')
 assert.deepEqual(await normalSlots(),normal);assert.deepEqual(await formerSlots(),former)
 edges.push(...await page.evaluate(()=>window.__waterProofInput))
 assert(edges.some(e=>e.id==='water-vessel-collect'&&e.trusted)&&edges.some(e=>e.id==='water-vessel-deposit'&&e.trusted)&&edges.some(e=>e.id==='world'&&e.trusted))
 assert(edges.every(e=>e.trusted),'all native intent clicks are trusted')
 // Release entry point is a real standalone build, not an instrumented
 // test-only application; the old preview and normal slot stay distinct.
 stage='release-smoke'
 await page.goto(pathToFileURL(resolve('dist/veredas.html')).href+'?waterCultivation=1')
 await bootReady(false);assert.equal(await page.locator('#water-vessel-panel').count(),0);assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
 await page.goto(pathToFileURL(resolve('dist/water-preview-veredas.html')).href)
 await bootReady(false);assert.equal(await page.locator('#water-vessel-panel').count(),1);assert.equal(await page.locator('#water-vessel-balance').count(),0)
 await page.goto(pathToFileURL(resolve('dist/water-cultivation-veredas.html')).href)
 await bootReady(false);assert.equal(await page.locator('#water-vessel-panel').count(),1);assert.equal(await page.locator('#water-vessel-balance').count(),1)
 assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
 await page.screenshot({path:dir+'/14-public-preview-no-probes.png'})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 report={status:'PASS',growthComparison,recap,direct,remaining,events,edges,errors,network}
 console.log('CONSERVATION CULTIVATION NATIVE PASS',JSON.stringify({growthComparison,recap,direct,remaining,final:returned.stats}))
}catch(error){
 await page.screenshot({path:dir+'/failure.png'}).catch(()=>{})
 let s=null,water=null;try{s=await state();water=await basin()}catch{}
 report={status:'FAIL',stage,error:String(error),events,edges,errors,network,s,water,message:await page.locator('#message').textContent().catch(()=>null)}
 throw error
}finally{
 if(report)writeFileSync(dir+'/receipt.json',JSON.stringify(report,null,2))
 const video=page.video()
 await page.close().catch(()=>{});await browser.close()
 if(video)try{const path=await video.path();copyFileSync(path,dir+'/native-playthrough.webm')}catch(e){console.log('Video unavailable:',e.message)}
}
