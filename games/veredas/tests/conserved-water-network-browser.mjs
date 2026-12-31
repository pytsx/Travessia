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
const dir=resolve(process.env.VEREDAS_PROOF??'dist/research-water-network-proof');mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await browser.newPage({viewport:{width:1366,height:768},offline:true,...(process.env.VEREDAS_RECORD==='1'?{recordVideo:{dir,size:{width:1366,height:768}}}:{})})
const errors=[],network=[],events=[],edges=[];let stage='boot'
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
await page.addInitScript(()=>{window.__waterProofInput=[];document.addEventListener('click',e=>window.__waterProofInput.push({trusted:e.isTrusted,button:e.button,pointerType:e.pointerType??null,id:e.target?.closest?.('button')?.id??e.target?.id??null,x:e.clientX,y:e.clientY}),{capture:true,passive:true})})
const state=()=>page.evaluate(()=>veredas.state()),basin=()=>page.evaluate(()=>veredas.basin()),cultivation=()=>page.evaluate(()=>veredas.cultivationWater())
const wait=(fn,arg=null,timeout=40000)=>page.waitForFunction(fn,arg,{timeout,polling:100})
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
 console.log('Network native '+label,JSON.stringify({tick:events.at(-1).s.tick,water:events.at(-1).water.stats,crop:events.at(-1).crop,message:events.at(-1).message}))
}
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<e,`${a} != ${b}`)
const normalSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('travessia:veredas:')).sort(([a],[b])=>a.localeCompare(b)))
const formerSlots=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('research:water-vessel:')).sort(([a],[b])=>a.localeCompare(b)))
const waterSlot='research:water-network:v1:travessia:veredas:3:4172:regional-v1'
const save=()=>page.evaluate(slot=>JSON.parse(localStorage.getItem(slot)??'null'),waterSlot)
const checkMass=r=>{const s=r.stats;near(s.freeM3+s.cargoM3+s.retainedM3+s.evaporatedM3+s.drainedM3+s.uptakeM3,s.sourceM3);near(s.totalM3,s.sourceM3);near(s.importedM3-s.exportedM3,s.sourceM3-s.cargoM3)}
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
// The world-ray hit, not its projected mathematical target, determines
// whether a few-millimetre column is actually collectible. Integer native
// pixels (especially steep pits) can land on the dry neighboring triangle.
// Read only the already-presented gameplay point and actual ledger; never
// select a cell or commit through diagnostics.
function checkpointDepth(record,point){
 if(!point)return -Infinity
 const keys=JSON.parse(record.bedKey)[1]
 for(let i=0;i<keys.length;i++){
  const p=keys[i].split(';').map(s=>JSON.parse(s)),[a,b,c]=p
  const den=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2])
  if(Math.abs(den)<1e-14)continue
  const u=((b[2]-c[2])*(point.x-c[0])+(c[0]-b[0])*(point.z-c[2]))/den
  const v=((c[2]-a[2])*(point.x-c[0])+(a[0]-c[0])*(point.z-c[2]))/den,w=1-u-v
  if(Math.min(u,v,w)<-1e-8)continue
  const ground=u*a[1]+v*b[1]+w*c[1]
  if(Math.abs(ground-point.y)>.025)return -Infinity
  const area=Math.abs(den)*.5,y=p.map(q=>q[1]).sort((x,z)=>x-z)
  if(record.volumes[i]<=0)return 0
  return triangleLevelAt({area,y,mean:y.reduce((n,x)=>n+x,0)/3},record.volumes[i])-ground
 }
 return -Infinity
}
async function aimWet(id){
 const entry=(await basin()).basins.find(e=>e.id===id),q=wetPoint(entry.water)
 const screen=await page.evaluate(([x,z])=>veredas.screen(x,z),[q.x,q.z])
 const pixels=[]
 for(let dx=-4;dx<=4;dx++)for(let dy=-4;dy<=4;dy++)pixels.push({x:Math.round(screen.x)+dx,y:Math.round(screen.y)+dy,d:dx*dx+dy*dy})
 pixels.sort((a,b)=>a.d-b.d)
 const attempts=[]
 for(const p of pixels){
  if(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[p.x,p.y])!=='world')continue
  await page.mouse.move(p.x,p.y)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const aim=await page.evaluate(()=>veredas.waterAim())
  const latest=(await basin()).basins.find(e=>e.id===id)
  const depth=checkpointDepth(latest.water,aim.presented),queuedDepth=checkpointDepth(latest.water,aim.queued)
  attempts.push({pixel:p,aim,depth,queuedDepth})
  if(depth>.0025&&queuedDepth>.0025&&Math.hypot(aim.presented.x-aim.queued.x,aim.presented.z-aim.queued.z)<.004&&Math.abs(aim.presented.y-aim.queued.y)<.003){
   console.log('Native wet pixel',JSON.stringify({id,desired:q,attempts:attempts.slice(-3)}))
   return {p,aim,depth,queuedDepth}
  }
 }
 throw Error('No physically wet native pixel: '+JSON.stringify({id,desired:q,attempts}))
}
async function captureWet(id){
 const aim=await aimWet(id)
 await page.mouse.click(aim.p.x,aim.p.y)
 await wait(id=>{const op=veredas.basin().water?.operations?.at(-1);return op?.[1]==='collect'&&op[7]===id},id,5000)
}
async function depositInNativePit(x,z,knownY){
 // Candidate center is in the actual excavated home; project and verify
 // the full shown/queued hit and the existing pure clearance authority.
 const screen=await page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
 const pixels=[]
 for(let dx=-4;dx<=4;dx++)for(let dy=-4;dy<=4;dy++)pixels.push({x:Math.round(screen.x)+dx,y:Math.round(screen.y)+dy,d:dx*dx+dy*dy})
 pixels.sort((a,b)=>a.d-b.d)
 const attempts=[]
 for(const p of pixels){
  if(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[p.x,p.y])!=='world')continue
  await page.mouse.move(p.x,p.y)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const aim=await page.evaluate(()=>veredas.waterAim()),valid=q=>q&&Math.abs(q.x-x)<.24&&Math.abs(q.z-z)<.24&&q.y<knownY
  attempts.push({p,aim})
  if(valid(aim.presented)&&valid(aim.queued)&&!aim.depositClear.presented&&!aim.depositClear.queued&&
    Math.hypot(aim.presented.x-aim.queued.x,aim.presented.z-aim.queued.z)<.004&&Math.abs(aim.presented.y-aim.queued.y)<.003){
   console.log('Native clear pit pixel',JSON.stringify({desired:[x,z],attempts:attempts.slice(-3)}))
   await page.mouse.click(p.x,p.y);return
  }
 }
 throw Error('No clear pit click: '+JSON.stringify({x,z,attempts}))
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
// KCC cannot cross a tree/rock simply because its target is near. The
// western and eastern dry approaches of the second pit are both real,
// but an exact pose can be rejected. Route north around the obstacle,
// qualify a stance through real keys, then let the native work oracle
// choose a face. Only a failed *preflight* may try the other approach.
async function excavateSecondPit(){
 const x=18.75,z=4.5,targets=[
  {x:17.80,z:3.95,minX:17.67,maxX:17.97,minZ:3.78,maxZ:4.09},
  {x:19.28,z:3.60,minX:19.08,maxX:19.43,minZ:3.52,maxZ:3.68}
 ]
 const prior=await state(),record=await page.evaluate(()=>veredas.workRecord()?.startTick??-1),rejections=[]
 for(const stance of targets){
  const p=(await state()).player
  try{
   await route(p.x,2.65,.27);await route(stance.x,2.65,.22)
   await route(stance.x,stance.z,.17,p=>{
    const dx=Math.abs(x-p.x),dz=Math.abs(z-p.z),d=Math.hypot(dx,dz)
    return p.x>=stance.minX&&p.x<=stance.maxX&&p.z>=stance.minZ&&p.z<=stance.maxZ&&
      d>1.035&&d<1.24&&Math.hypot(Math.max(0,dx-.32),Math.max(0,dz-.32))<.73
   })
  }catch(error){
   // No gameplay action was attempted on a route failure.
   rejections.push({stance,reason:String(error)});continue
  }
  try{
   await workCell(page,x,z,'hoe',{stance})
   console.log('Native second pit approach',JSON.stringify({stance,rejections}))
   return
  }catch(error){
   // Never repeat a paid or started work action. Only a denied
   // preflight with no actual face permits a different physical stance.
   const next=await state(),now=await page.evaluate(()=>veredas.workRecord()?.startTick??-1)
   if(!String(error).includes('no presented reachable face')||next.matter.revision!==prior.matter.revision||
      now!==record||JSON.stringify(next.bag)!==JSON.stringify(prior.bag))throw error
   rejections.push({stance,reason:String(error)})
  }
 }
 throw Error('No physically reachable unstarted second pit gesture: '+JSON.stringify(rejections))
}
const url=pathToFileURL(resolve(process.env.VEREDAS_WATER_TEST_HTML??'dist/test-water-network-veredas.html')).href

let report=null
try{
 await page.goto(url);await bootReady();assert.equal(await page.evaluate(()=>typeof veredas.chargeBasin),'undefined')
 const initial=await state(),normal=await normalSlots(),former=await formerSlots()
 assert.deepEqual(normal,[]);assert.deepEqual(former,[]);assert.equal((await basin()).water,null)
 stage='dry-denial';await click('water-vessel-collect');await target(3,3)
 assert.equal((await basin()).water,null);assert.match(await page.locator('#message').textContent(),/Não há água/)
 await shot('01-dry-denied')
 stage='paid-tool-and-pit'
 for(const id of ['0:0:0','0:0:1','0:0:2'])await pressPin(page,id,60000)
 assert.deepEqual((await state()).bag,{twig:3,stone:3,seed:3})
 await click('inventory');await click('craft-hoe');await page.keyboard.press('Escape');await click('hoe')
 const stance=(x,z)=>p=>{const dx=Math.abs(x-p.x),dz=Math.abs(z-p.z),d=Math.hypot(dx,dz);return d>1.035&&d<1.24&&Math.hypot(Math.max(0,dx-.32),Math.max(0,dz-.32))<.73}
 await route(3.83,3.8,.30,stance(3,4.5));await workCell(page,3,4.5,'hoe')
 assert.equal((await state()).matter.revision,1);await shot('02-paid-native-pit-A')
 stage='A-bed'
 await route(3.9,3.2,.30);await settleFeet();await click('till');await target(3,3.725)
 await wait(()=>veredas.state().beds.length===1)
 assert((await state()).beds[0].material==='dry-loam')
 await route(5.7,3.2,.30);await settleFeet();await click('water-vessel-collect')
 stage='river-source';await target(8.12063825618735,3.2)
 await wait(()=>veredas.basin().water?.cargoM3>.00099)
 let r=await basin();near(r.water.cargoM3,.001);assert.equal(r.basins.length,0);checkMass(r);await shot('03-one-litre-no-basin')
 await route(3.75,3.46,.30);await settleFeet();await click('seed');await pressControl(page,'#pins [data-id="bed0"]',60000)
 await wait(()=>veredas.state().beds[0]?.planted)
 const dryOracle=structuredClone((await state()).beds[0])
 stage='A-deposit';await click('water-vessel-deposit');await target(3.4912500381469727,4.508749961853027)
 await wait(()=>veredas.basin().water?.operations?.at(-1)?.[1]==='deposit'&&veredas.basin().presentation.draws>0)
 r=await basin();near(r.stats.sourceM3,.001);near(r.stats.cargoM3,0);assert.equal(r.basins.length,1);checkMass(r)
 const A=r.basins[0].id;await shot('04-A-created-on-deposit')
 await wait(t=>veredas.state().tick>=t+180&&veredas.basin().stats.retainedM3>0,r.water.operations.at(-1)[3])
 r=await basin();const hydrated=await state();advanceBed(hydrated.seed,dryOracle,hydrated.tick,hydrated.climatology)
 assert(hydrated.beds[0].growth>dryOracle.growth);checkMass(r);await shot('05-A-infiltrated')
 stage='A-recapture';await click('water-vessel-collect');await captureWet(A)
 r=await basin();const recap=r.stats.cargoM3;assert(recap>0&&recap<.001);assert.equal(r.water.operations.filter(o=>o[1]==='source').length,1);checkMass(r)
 await shot('06-A-recapture')
 stage='B-travel';await travelX('d',18.6);await wait(id=>veredas.basin().basins.find(e=>e.id===id).paused,A)
 r=await basin();near(r.stats.cargoM3,recap);await shot('07-A-paused-B-resident')
 stage='B-dig'
 await click('hoe');await excavateSecondPit()
 assert.equal((await state()).matter.revision,2);await shot('08-paid-native-pit-B')
 stage='B-bed';await route(19.6,3.2,.30);await settleFeet();await click('till');await target(18.75,3.725)
 await wait(()=>veredas.state().beds.length===2)
 await route(19.50,3.46,.30);await settleFeet();await click('seed');await pressControl(page,'#pins [data-id="bed1"]',60000)
 await wait(()=>veredas.state().beds[1]?.planted)
 stage='B-deposit';await click('water-vessel-deposit');await depositInNativePit(18.75,4.52,3.12)
 await wait(()=>veredas.basin().basins.length===2&&veredas.basin().presentation.domains.length===1,null,6000)
 r=await basin();const B=r.basins.find(e=>e.id!==A).id;assert(r.basins.find(e=>e.id===A).paused);assert(!r.basins.find(e=>e.id===B).paused)
 near(r.stats.cargoM3,0);near(r.water.operations.at(-1)[2],recap);near(r.stats.sourceM3,.001);checkMass(r);await shot('09-B-created-same-water')
 stage='B-recapture-and-irrigate';await click('water-vessel-collect');await captureWet(B)
 r=await basin();const recapB=r.stats.cargoM3;assert(recapB>0&&recapB<=recap);checkMass(r)
 await click('water-vessel-deposit');await pressControl(page,'#pins [data-id="bed1"]',60000)
 await wait(()=>veredas.basin().water?.operations?.at(-1)?.[1]==='irrigate')
 r=await basin();near(r.stats.cargoM3,0);near(r.water.operations.at(-1)[2],recapB);checkMass(r)
 await wait(()=>veredas.cultivationWater()[1]?.effective>veredas.cultivationWater()[1]?.baseline)
 await shot('10-B-root-irrigated')
 stage='save-B';const before=await basin()
 await wait(slot=>JSON.parse(localStorage.getItem(slot))?.waterNetwork?.operations?.length===6,waterSlot)
 const archived=await save();assert.equal(archived.flask,initial.flask);assert.deepEqual(archived.waterNetwork.operations,before.water.operations)
 edges.push(...await page.evaluate(()=>window.__waterProofInput))
 await page.reload();await bootReady()
 const reopened=await basin();assert.deepEqual(reopened.water.operations,archived.waterNetwork.operations);checkMass(reopened)
 assert(reopened.basins.find(e=>e.id===A).paused);assert.deepEqual(reopened.basins.find(e=>e.id===A).water,archived.waterNetwork.basins.find(e=>e[0]===A)[2]);assert.equal(reopened.basins.length,2);await shot('11-reopened-B-with-A-preserved')
 stage='return-A';await travelX('a',4.5);await wait(id=>!veredas.basin().basins.find(e=>e.id===id).paused,A)
 await route(3.75,3.46,.30);await settleFeet()
 const returned=await basin();checkMass(returned);assert(returned.basins.find(e=>e.id===B).paused);assert(returned.basins.find(e=>e.id===A).stats.freeM3>0)
 assert.equal(returned.water.operations.filter(o=>o[1]==='source').length,1);assert.equal((await state()).matter.revision,2)
 await shot('12-return-A-two-conserved')
 assert.deepEqual(await normalSlots(),normal);assert.deepEqual(await formerSlots(),former)
 edges.push(...await page.evaluate(()=>window.__waterProofInput))
 assert(edges.every(e=>e.trusted));assert(edges.some(e=>e.id==='world'&&e.trusted))
 stage='release-smoke'
 await page.goto(pathToFileURL(resolve('dist/water-network-veredas.html')).href);await bootReady(false)
 assert.equal(await page.locator('#water-vessel-panel').count(),1);assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
 await page.screenshot({path:dir+'/13-public-network.png'})
 await page.goto(pathToFileURL(resolve('dist/water-network-veredas.html')).href+'?seed=5189');await bootReady(false)
 assert.equal(await page.locator('#water-vessel-panel').count(),1);assert.equal(await page.evaluate(()=>typeof window.veredas),'undefined')
 assert.match(await page.locator('#water-vessel-volume').textContent(),/0,000 L/)
 await page.screenshot({path:dir+'/14-public-independent-seed.png'})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 report={status:'PASS',recap,recapB,A,B,events,edges,errors,network}
 console.log('NETWORK NATIVE PASS',JSON.stringify({recap,recapB,A,B,final:returned.stats}))
}catch(error){
 await page.screenshot({path:dir+'/failure.png'}).catch(()=>{})
 let s=null,water=null;try{s=await state();water=await basin()}catch{}
 edges.push(...await page.evaluate(()=>window.__waterProofInput).catch(()=>[]))
 report={status:'FAIL',stage,error:String(error),events,edges,errors,network,s,water,aim:await page.evaluate(()=>veredas.waterAim()).catch(()=>null),message:await page.locator('#message').textContent().catch(()=>null)}
 throw error
}finally{
 if(report)writeFileSync(dir+'/receipt.json',JSON.stringify(report,null,2))
 const video=page.video();await page.close().catch(()=>{});await browser.close()
 if(video)try{const path=await video.path();copyFileSync(path,dir+'/native-playthrough.webm')}catch(e){console.log('Video unavailable:',e.message)}
}
