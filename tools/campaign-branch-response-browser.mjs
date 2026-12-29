// Normal saved campaign, actual authored Selva/Jardim, user inputs only.
// Test build exposes read-only diagnostics; no assignment to gameplay state,
// camera, model, clock, weather, projectile, or plant. Saves seeded before boot.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/campaign-branch-response-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 for(const chapter of ([0])){
  const p=await newNativeAudioPage(browser,{viewport:process.env.VEGETATION_PROOF_LOW==="1"?{width:640,height:400}:{width:960,height:600},offline:true,...(process.env.VEGETATION_VIDEO==='1'?{recordVideo:{dir:join(out,'video'),size:{width:768,height:480}}}:{})})
  p.setDefaultTimeout(120000)
  const errors=[],requests=[],data={...fresh('Prova vegetal',false),chapter,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57}
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await p.addInitScript(({data,k})=>{
   localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
   localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false}))
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.trusted=0;for(const kind of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(kind,e=>{if(e.isTrusted)window.trusted++},true)
  },{data,k:key(data.name,data.free)})
  await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
  await p.getByRole('button',{name:'Campanha',exact:true}).click()
  await p.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game&&lab.game.vegetationResponse);console.log('Native loaded',chapter)
  if(await p.evaluate(()=>!!lab.film))await p.keyboard.press('Space')
  await p.waitForFunction(()=>lab.game.mode==='play'&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden)
  const snapshot=()=>p.evaluate(()=>{
   const g=lab.game,h=g.vegetationResponse,o=g.p,v=lab.view,d=v.display,tree=g.scenery.find(t=>Math.abs(t.x-4.7134246956557035)<1e-7&&Math.abs(t.z-41.56969305127859)<1e-7),id='t:'+g.scenery.indexOf(tree),sample=[0,0,0];h.state.sample(id,sample)
   const rows=h.inspectPressure().map(c=>{const x=[0,0,0];h.state.sample(c.id,x);return {...c,sample:x}})
   const treeMatrices=[],plantResources=[];v.scene.traverse(m=>{
     if(m.isInstancedMesh&&m.geometry.getAttribute('bend')){
       plantResources.push({mesh:m.uuid,geometry:m.geometry.uuid,material:m.material.uuid,matrixBytes:m.instanceMatrix.array.byteLength})
     }
     if(m.isInstancedMesh&&m.userData.campaignTree&&!m.userData.campaignTree.shadow)for(let i=0;i<m.count;i++){const a=m.instanceMatrix.array,b=i*16;if(Math.abs(a[b+12]-tree.x)<.001&&Math.abs(a[b+14]-tree.z)<.001)treeMatrices.push({kind:m.userData.campaignTree.kind,sector:m.userData.campaignTree.sector,matrix:Array.from(a.slice(b,b+16))})}})
   return {p:{x:o.x,z:o.z,y:o.y,yaw:o.yaw,pitch:o.pitch,grounded:o.grounded,energy:o.energy,mana:o.mana,hp:o.hp},tree:{x:tree.x,y:tree.y,z:tree.z,r:tree.r,h:tree.h,id},sample,rows,stats:h.stats,wind:g.climate.state.wind,windTravel:g.climate.state.windTravel,spatial:!!g.climate.state.spatial,spells:g.data.spells,kills:g.data.kills,
    camera:[...v.cam.position,...v.cam.quaternion],treeMatrices,plantResources,counts:{geometries:d.gl.info.memory.geometries,textures:d.gl.info.memory.textures,draws:d.gl.info.render.calls,triangles:d.gl.info.render.triangles},trusted:window.trusted}
  })
  const vp=p.viewportSize(),mid={x:vp.width/2,y:vp.height/2};let mouse={...mid};await p.mouse.move(mouse.x,mouse.y)
  const pose=()=>p.evaluate(()=>({x:lab.game.p.x,z:lab.game.p.z,yaw:lab.game.p.yaw,pitch:lab.game.p.pitch,grounded:lab.game.p.grounded}))
  async function axis(field,target,negative,positive){
   const get=()=>pose().then(s=>s[field])
   let current=await get()
   if(Math.abs(target-current)>.07){
    const direction=target>current?1:-1,k=direction>0?positive:negative;await p.keyboard.down(k)
    try{await p.waitForFunction(({field,target,direction})=>direction*(lab.game.p[field]-target)>=-.035,{field,target,direction})}finally{await p.keyboard.up(k)}
   }
   for(let i=0;i<12;i++){current=await get();const delta=target-current;if(Math.abs(delta)<.006)return
    const n=Math.sign(delta)*Math.max(1,Math.min(45,Math.round(Math.abs(delta)/.0023)))
    if(field==='yaw')mouse.x+=n;else mouse.y-=n
    if(mouse.x<vp.width*.25||mouse.x>vp.width*.75||mouse.y<vp.height*.25||mouse.y>vp.height*.75){mouse={...mid};await p.mouse.move(mouse.x,mouse.y)}else await p.mouse.move(mouse.x,mouse.y)
    await p.waitForTimeout(90)
   }
   assert.ok(Math.abs((await get())-target)<.025)
  }
  const ownerBefore=await p.evaluate(()=>{const g=lab.game,v=g.forestVisit;if(!g.posedWoodContact)throw Error('Expected production default');if(!v||v.reaction!==g.vegetationResponse||v.borrows!==1)throw Error('Missing Game-owned forest and single scene lease');window.ownerReceipt={visit:v,scene:lab.view.scene};return {tick:v.reaction.state.tick,borrows:v.borrows,rows:v.reaction.stats.packedRows}})
  const initial=await snapshot(),tree=initial.tree
  assert.equal(initial.spatial,true);assert.equal(initial.stats.appliedJ,0)
  let yaw=Math.atan2(tree.x-initial.p.x,-(tree.z-initial.p.z))
  while(yaw-initial.p.yaw>Math.PI)yaw-=2*Math.PI
  while(yaw-initial.p.yaw<-Math.PI)yaw+=2*Math.PI
  await axis('yaw',yaw,'ArrowLeft','ArrowRight');await axis('pitch',-.20,'ArrowDown','ArrowUp')
  await p.screenshot({path:join(out,chapter+'-01-approach.png')})
  await p.keyboard.down('KeyW')
  try{
   await p.waitForFunction(()=>lab.game.vegetationResponse.inspectPressure().some(c=>c.profile==='grass'||c.profile==='bush'))
   const pressure=await snapshot();assert.ok(pressure.p.grounded&&pressure.rows.some(c=>c.profile!=='tree'&&Math.hypot(...c.sample)>0))
   await p.screenshot({path:join(out,chapter+'-02-supported-pressure.png')})
   await p.waitForFunction(id=>{const v=[0,0,0],r=lab.game.vegetationResponse;r.state.sample(id,v);return Math.hypot(...v)>.01},tree.id)
   const pressed=await snapshot();assert.ok(pressed.p.grounded);assert.ok(pressed.stats.pressure>0)
   await p.screenshot({path:join(out,chapter+'-03-tree-contact.png')})
   results.push({chapter,initial,pressure,pressed});console.log('Native supported contact',chapter,pressed.sample,pressed.stats)
  } finally {await p.keyboard.up('KeyW')}
  await p.waitForFunction(id=>{const v=[0,0,0],r=lab.game.vegetationResponse;r.state.sample(id,v);return Math.hypot(...v)<.002},tree.id)
  const recovered=await snapshot();console.log('Native released recovery',chapter,recovered.sample);assert.ok(Math.hypot(...recovered.sample)<.002)
  await p.screenshot({path:join(out,chapter+'-04-recovery.png')})
  // Physical jumping disables pressure entirely; no proximity-only bending.
  await p.keyboard.press('Space');await p.waitForFunction(()=>!lab.game.p.grounded&&lab.game.vegetationResponse.stats.pressure===0)
  const airborne=await snapshot();console.log('Native airborne',chapter,airborne.stats.pressure);assert.equal(airborne.stats.pressure,0)
  await p.waitForFunction(()=>lab.game.p.grounded);console.log('Native landed')
  const prior=await pose();await p.keyboard.down('KeyS')
  try{await p.waitForFunction(({x,z})=>Math.hypot(lab.game.p.x-x,lab.game.p.z-z)>1.6,prior)}finally{await p.keyboard.up('KeyS')}
  console.log('Native retreated',await pose());await p.keyboard.press('Digit2');await p.waitForFunction(()=>lab.game.p.equipped==='fire'&&lab.game.p.switchTime===0);console.log('Native equipped Brasa')
  await p.waitForFunction(()=>Math.hypot(lab.game.p.vx,lab.game.p.vz)<.03)
  const before=await snapshot(),attempts=[]
  let impacted
  for(let i=0;i<2;i++){
    const current=await snapshot(),eye=await p.evaluate(()=>lab.game.eye(lab.game.p)-.1)
    let desiredYaw=Math.atan2(tree.x-current.p.x,-(tree.z-current.p.z))
    while(desiredYaw-current.p.yaw>Math.PI)desiredYaw-=2*Math.PI
    while(desiredYaw-current.p.yaw<-Math.PI)desiredYaw+=2*Math.PI
    const desiredPitch=Math.atan2(tree.y+1.65-eye,Math.hypot(tree.x-current.p.x,tree.z-current.p.z))
    await axis('yaw',desiredYaw,'ArrowLeft','ArrowRight');await axis('pitch',desiredPitch,'ArrowDown','ArrowUp')
    await p.waitForFunction(()=>lab.game.book.remaining('fire',lab.game.time)===0&&lab.game.p.mana>=12)
    const aimed=await pose(),paid=await p.evaluate(()=>lab.game.data.spells);console.log('Real tree aim',JSON.stringify({aimed,desiredYaw,desiredPitch,tree}))
    await p.mouse.down();await p.mouse.up();await p.waitForFunction(n=>lab.game.data.spells===n+1,paid)
    try{await p.waitForFunction(id=>lab.game.vegetationResponse.stats.lastImpact?.id===id&&lab.game.vegetationResponse.stats.lastImpact.status==='committed',tree.id,{timeout:18000})}catch{}
    const result=await snapshot(),hit=result.stats.lastImpact?.id===tree.id&&result.stats.lastImpact.status==='committed'
    attempts.push({aimed,paid,after:result.spells,hit});writeFileSync(join(out,'tree-attempts.json'),JSON.stringify(attempts,null,2))
    if(hit){impacted=result;break}
  }
  assert.ok(impacted,'No actual paid tree terminal in two trusted aimed attempts')
  console.log('Native paid Brasa',chapter,JSON.stringify({sample:impacted.sample,impact:impacted.stats.lastImpact,attempts}))
  assert.equal(impacted.spells,before.spells+attempts.length);assert.equal(impacted.kills,before.kills);assert.ok(impacted.stats.appliedJ>0&&impacted.stats.appliedJ<=500)
  await p.screenshot({path:join(out,chapter+'-05-brasa-contact.png')})
  await p.waitForFunction(id=>{const v=[0,0,0],r=lab.game.vegetationResponse;r.state.sample(id,v);return Math.hypot(...v)<.002},tree.id)
  const rest=await snapshot();console.log('Native owner recovery settled',JSON.stringify({sample:rest.sample,tick:rest.stats.tick}))
  // Total GL memory is lazy scene visibility/VFX dependent; compare actual
  // complete authored vegetation graph (including invisible instances) instead.
  assert.ok(rest.trusted>10&&rest.windTravel!==initial.windTravel)
  for(const row of [recovered,airborne,before,impacted,rest])assert.deepEqual(row.plantResources,initial.plantResources)
  for(const row of [results.at(-1).pressed,impacted])if(row.treeMatrices.length>1){
   const m=row.treeMatrices[0].matrix
   for(const other of row.treeMatrices.slice(1))assert.deepEqual(other.matrix,m,'wood/canopy share actual matrix')
  }

  // Select actual authored branch triangles from the same canonical model.
  // This only reads descriptors; the actual cast is produced by trusted inputs.
  // First candidate is the exact branch witness observed in prior trusted play.
  // Follow with diverse actual nearby authored limb triangles, not fabricated hits.
  const targets=await p.evaluate(id=>{
   const g=lab.game,v=g.forestVisit,rows=[]
   for(const row of v.manifest.trees){
    if(!row.obstacle||Math.hypot(row.source.x-g.p.x,row.source.z-g.p.z)>16)continue
    const {model,descriptor}=v.tree(row.index),[data,indices,m]=model.wood[0],mat=descriptor.m.elements
    for(let i=0;i<indices.length;i+=3){
     const a=indices[i],b=indices[i+1],c=indices[i+2],group=m.limbGroups[a]
     if(!group||m.limbGroups[b]!==group||m.limbGroups[c]!==group)continue
     const weight=(m.limbFlex[4*a+3]+m.limbFlex[4*b+3]+m.limbFlex[4*c+3])/3;if(weight<.40)continue
     const x=(data[5*a]+data[5*b]+data[5*c])/3,y=(data[5*a+1]+data[5*b+1]+data[5*c+1])/3,z=(data[5*a+2]+data[5*b+2]+data[5*c+2])/3
     const q={id:row.id,x:mat[0]*x+mat[4]*y+mat[8]*z+mat[12],y:mat[1]*x+mat[5]*y+mat[9]*z+mat[13],z:mat[2]*x+mat[6]*y+mat[10]*z+mat[14],weight,group}
     const d=Math.hypot(q.x-g.p.x,q.z-g.p.z),h=q.y-(g.eye(g.p)-.1)
     if(d>2&&d<12&&h>0&&h<7&&Math.atan2(h,d)<1.15)rows.push({...q,score:d+Math.abs(h)*.3-weight})
    }
   }
   rows.sort((a,b)=>a.score-b.score);const picked=[],keys=new Set()
   for(const q of rows){const k=q.id+':'+q.group;if(keys.has(k))continue;keys.add(k);picked.push(q);if(picked.length>=24)break}
   const own=rows.filter(q=>q.id===id&&q.group===1).sort((a,b)=>Math.hypot(a.x+1.6373986916481478,a.y-7.679418760001138,a.z-40.80863416873194)-Math.hypot(b.x+1.6373986916481478,b.y-7.679418760001138,b.z-40.80863416873194))
   const fixtures=[["t:16",2,4.681064157016483,6.864114848474921,39.35084407025065],["t:178",4,5.341347084373532,9.566474251211062,42.44974185911959],["t:16",7,3.6923750987823754,9.578699312435454,45.30101211254357],["t:16",2,2.2274098152462694,7.363282545677263,40.245481888417615],["t:16",2,3.2962900300233215,7.217545018913496,39.35040327338329],["t:16",2,1.7749267996275444,7.7055710419463495,39.67101921921954],["t:16",7,4.26714134005711,9.43095353913119,45.3283780698266],["t:16",2,3.558387784069179,6.0460508472917205,44.21337348488128],["t:16",2,2.136398310631897,7.560674054946562,39.21523339807797],["t:16",2,3.7373287552703456,5.9913098675218865,44.26398982540745],["t:16",2,4.132007087396575,5.90622362133468,44.35097766143106],["t:16",2,1.7277952075348537,7.695520706552452,38.95867597599043],["t:16",2,4.1570504382924325,6.004573781343188,44.73374144418896],["t:16",7,4.060078513667229,9.379791183176392,44.85489982405048],["t:16",2,5.3726387288176465,6.232709503954277,39.11087612785816],["t:178",4,5.792023049823566,9.294089622861783,42.08076464708094],["t:16",2,5.6619493384226,6.647881259329823,39.52909735117319],["t:178",4,6.047575959901939,9.077876191725698,42.29102734395552],["t:16",7,4.683681229401823,9.284101972782892,45.31399919675521],["t:16",2,1.6054460078344794,7.738987555730553,39.726895730664154]];fixtures.sort((a,b)=>Number(!(a[0]==="t:16"&&Math.abs(a[2]-2.2274098152462694)<.001))-Number(!(b[0]==="t:16"&&Math.abs(b[2]-2.2274098152462694)<.001)));if(g.p.x>2)fixtures.unshift(...[["t:16",2,2.766533441311072,7.279466720146527,39.84722531363365],["t:16",2,1.6054460078344794,7.738987555730553,39.726895730664154],["t:16",2,3.8122852610612705,6.146528912014048,45.136441993128365],["t:16",2,1.779428685982258,7.708803918323946,39.67243825245743],["t:16",2,3.2962900300233215,7.217545018913496,39.35040327338329],["t:16",2,3.74165498286383,7.105130438846031,39.34247985299319],["t:16",7,4.708888726356236,9.287101121153226,45.286630720127114],["t:16",2,1.7247473870995913,7.695996792749307,38.96497618367793]]);const preflight=fixtures.map(([id,group,x,y,z])=>rows.filter(q=>q.id===id&&q.group===group).sort((a,b)=>Math.hypot(a.x-x,a.y-y,a.z-z)-Math.hypot(b.x-x,b.y-y,b.z-z))[0]);return [own[0],...preflight,...picked].filter(Boolean)
  },tree.id)
  console.log('Actual branch candidate positions',targets);const branchHits=[], tried=[]
  for(const target of targets){
   if(branchHits.length>=2)break;if(tried.length>=15||branchHits.some(h=>h.group===target.group))continue
   const current=await snapshot(),eye=await p.evaluate(()=>lab.game.eye(lab.game.p)-.1);let desiredYaw=Math.atan2(target.x-current.p.x,-(target.z-current.p.z))
   while(desiredYaw-current.p.yaw>Math.PI)desiredYaw-=2*Math.PI;while(desiredYaw-current.p.yaw<-Math.PI)desiredYaw+=2*Math.PI
   const desiredPitch=Math.atan2(target.y-eye,Math.hypot(target.x-current.p.x,target.z-current.p.z))
   await axis('yaw',desiredYaw,'ArrowLeft','ArrowRight');await axis('pitch',desiredPitch,'ArrowDown','ArrowUp')
   await p.waitForFunction(()=>lab.game.book.remaining('fire',lab.game.time)===0&&lab.game.p.mana>=12&&!lab.game.shots.some(s=>s.from===lab.game.p),{},{timeout:60000})
   const prior=await snapshot(),paid=prior.spells;await p.mouse.down();await p.mouse.up();await p.waitForFunction(n=>lab.game.data.spells===n+1,paid)
   await p.waitForFunction(()=>!lab.game.shots.some(s=>s.from===lab.game.p),{},{timeout:120000})
   const hit=await p.evaluate(()=>{const g=lab.game,r=g.vegetationResponse,s=r.stats.lastImpact,a=r.branchPose;return {impact:s,active:a?.active,owner:a?.owner(s?.rootId)?.values&&Array.from(a.owner(s.rootId).values),tick:a?.tick,revision:a?.revision}})
   tried.push({target,hit});writeFileSync(join(out,'branch-attempts.json'),JSON.stringify(tried,null,2));console.log('Native branch attempt',JSON.stringify({target,hit}))
   if(!hit.impact||hit.impact.contactId===prior.stats.lastImpact?.contactId||!hit.impact.rootId||hit.impact.status!=='committed')continue
   const group=+hit.impact.id.split(':').at(-1)
   assert.ok(hit.impact.appliedJ>0&&hit.impact.appliedJ<=hit.impact.allocatedJ&&hit.impact.unappliedTotalJ>=0)
   assert.ok(hit.owner.slice(4*group,4*group+3).some(x=>x));assert.ok(hit.owner.every((x,i)=>Math.floor(i/4)===group||x===0));assert.equal(hit.active,1)
   if(!branchHits.some(h=>h.group===group)){branchHits.push({group,...hit});await p.screenshot({path:join(out,'branch-hit-'+group+'.png')})}
   try{await p.waitForFunction(()=>lab.game.vegetationResponse.branchPose.active===0,{},{timeout:300000})}catch(e){console.log("Recovery timeout diagnostic",await p.evaluate(id=>({mode:lab.game.mode,time:lab.game.time,hp:lab.game.p.hp,tick:lab.game.vegetationResponse.state.tick,active:lab.game.vegetationResponse.branchPose.active,owner:Array.from(lab.game.vegetationResponse.branchPose.owner(id).values)}),hit.impact.rootId));throw e}
   const settled=await p.evaluate(id=>Array.from(lab.game.vegetationResponse.branchPose.owner(id).values),hit.impact.rootId);assert.ok(settled.every(x=>x===0));console.log('Native branch settled',hit.impact.id,await p.evaluate(()=>lab.game.vegetationResponse.branchPose.tick))
  }
  writeFileSync(join(out,'branch-proof.json'),JSON.stringify({targets,tried,branchHits},null,2));assert.ok(new Set(branchHits.map(h=>h.group)).size>=2,'Need two genuine localized paid branch hits');console.log('NATIVE BRANCH IMPACT PASS',JSON.stringify(branchHits.map(h=>({group:h.group,impact:h.impact}))));
  await p.keyboard.press('KeyP');console.log('Native pause requested');await p.getByRole('button',{name:'Opções',exact:true}).click();console.log('Native options opened')
  const paused=await p.evaluate(()=>({tick:lab.game.forestVisit.reaction.state.tick,rev:lab.game.forestVisit.reaction.state.revision,applied:lab.game.forestVisit.reaction.stats.appliedJ}))
  const quality=p.locator('label.row').filter({hasText:'Gráficos'}).locator('select');await quality.focus();console.log('Native quality initial',await quality.inputValue());await quality.press('ArrowUp');console.log('Native quality changed',await quality.inputValue())
  await p.waitForFunction(()=>lab.view.scene!==ownerReceipt.scene&&lab.view.settings.quality===0)
  const rebuilt=await p.evaluate(()=>{const v=lab.game.forestVisit;return {same:v===ownerReceipt.visit,sameReaction:v.reaction===lab.game.vegetationResponse,borrows:v.borrows,tick:v.reaction.state.tick,rev:v.reaction.state.revision,applied:v.reaction.stats.appliedJ,retired:v.retired,disposed:v.reaction.state.disposed}})
  assert.deepEqual(rebuilt,{same:true,sameReaction:true,borrows:1,...paused,retired:false,disposed:false})
  console.log('Native owner quality rebuild PASS',JSON.stringify({ownerBefore,paused,rebuilt}))
  await p.locator('button.btn.primary').filter({hasText:/^Voltar$/}).click();console.log('Native options closed')
  await p.getByRole('button',{name:'Voltar ao menu',exact:true}).click()
  await p.getByRole('button',{name:'Campanha',exact:true}).waitFor()
  const retired=await p.evaluate(()=>{const v=ownerReceipt.visit;return {retired:v.retired,tick:v.reaction.state.tick,borrows:v.borrows,disposed:v.reaction.state.disposed}})
  assert.equal(retired.retired,true);assert.equal(retired.tick,paused.tick)
  await p.getByRole('button',{name:'Campanha',exact:true}).click()
  await p.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game?.forestVisit&&lab.game.forestVisit!==ownerReceipt.visit)
  const reentered=await p.evaluate(()=>({oldDisposed:ownerReceipt.visit.reaction.state.disposed,oldBorrows:ownerReceipt.visit.borrows,newBorrows:lab.game.forestVisit.borrows,newRetired:lab.game.forestVisit.retired,newApplied:lab.game.forestVisit.reaction.stats.appliedJ}))
  assert.deepEqual(reentered,{oldDisposed:true,oldBorrows:0,newBorrows:1,newRetired:false,newApplied:0})
  console.log('Native owner home/reentry PASS',JSON.stringify({retired,reentered}))
  Object.assign(results.at(-1),{ownerBefore,paused,rebuilt,retired,reentered})
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  Object.assign(results.at(-1),{recovered,airborne,before,impacted,rest,errors,requests});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2))
  console.log('Native actual campaign vegetation PASS',chapter,JSON.stringify({pressure:results.at(-1).pressure.rows,impact:impacted.stats.lastImpact,recovered:recovered.sample,airborne:airborne.stats.pressure,wind:[initial.windTravel,rest.windTravel]}))
  const video=p.video();await p.close();if(video)console.log('Native recording',await video.path())
 }
}finally{await browser.close()}
