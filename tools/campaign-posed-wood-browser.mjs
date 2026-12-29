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
const out=resolve(process.env.SNAP_DIR??'dist/campaign-forest-owner-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 for(const chapter of ([0])){
  const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true,...(process.env.VEGETATION_VIDEO==='1'?{recordVideo:{dir:join(out,'video'),size:{width:768,height:480}}}:{})})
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
  let mouse={x:480,y:300};await p.mouse.move(mouse.x,mouse.y)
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
    if(mouse.x<240||mouse.x>720||mouse.y<150||mouse.y>450){mouse={x:480,y:300};await p.mouse.move(mouse.x,mouse.y)}else await p.mouse.move(mouse.x,mouse.y)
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

  // Observe the actual native wall query and compare a read-only shadow
  // cylinder query for this same paid projectile's exact live segments.
  // No shot, player, clock, response state or native result is changed.
  await p.evaluate(id=>{
   const g=lab.game,watch=g.forestVisit.manifest.trees.find(r=>r.id===id).obstacle,rt=g.projectileMotion,original=rt.sweep,oldEvent=g.onProjectileEvent
   window.gapProbe={segments:[],terminals:[],active:false}
   rt.sweep=function(frame,groups,...rest){
    const query=groups.wall.query
    const wrapped={...groups,wall:{...groups.wall,query(from,to,targets,radius){
     const start=performance.now(),result=query(from,to,targets,radius),elapsed=performance.now()-start
     if(window.gapProbe.active&&from.from===g.p){
      const shadow=lab.legacyWoodSweep(from,to,watch,radius)
      window.gapProbe.segments.push({start:{x:from.x,y:from.y,z:from.z},end:{...to},legacy:!!shadow,actual:result?.body===watch,other:result&&result.body!==watch?result.body.kind:null,candidates:targets.length,ms:elapsed})
     }
     return result
    }}}
    return original.call(this,frame,wrapped,...rest)
   }
   g.onProjectileEvent=e=>{oldEvent?.(e);if(window.gapProbe.active&&e.source===g.p)window.gapProbe.terminals.push({type:e.type,reason:e.reason,watch:e.target===watch,point:e.point,contactPoint:e.contactPoint??null,surfaceContact:e.surfaceContact??null})}
  },tree.id)
  let gap=null
  for(const [height,offset] of [[3.4,.76],[4.5,-.76],[2.8,-.84],[5.1,.88],[3.8,-.9]]){
   const cur=await snapshot(),dx=tree.x-cur.p.x,dz=tree.z-cur.p.z,d=Math.hypot(dx,dz),eye=await p.evaluate(()=>lab.game.eye(lab.game.p)-.1)
   const target={x:tree.x+dz/d*tree.r*offset,y:tree.y+height,z:tree.z-dx/d*tree.r*offset}
   let yaw=Math.atan2(target.x-cur.p.x,-(target.z-cur.p.z))
   while(yaw-cur.p.yaw>Math.PI)yaw-=2*Math.PI;while(yaw-cur.p.yaw<-Math.PI)yaw+=2*Math.PI
   await axis('yaw',yaw,'ArrowLeft','ArrowRight');await axis('pitch',Math.atan2(target.y-eye,Math.hypot(target.x-cur.p.x,target.z-cur.p.z)),'ArrowDown','ArrowUp')
   await p.waitForFunction(()=>lab.game.book.remaining('fire',lab.game.time)===0&&lab.game.p.mana>=12&&!lab.game.shots.some(s=>s.from===lab.game.p))
   const beforeGap=await snapshot(),paid=beforeGap.spells
   await p.evaluate(()=>{window.gapProbe.segments=[];window.gapProbe.terminals=[];window.gapProbe.active=true})
   await p.screenshot({path:join(out,'gap-aim.png')})
   await p.mouse.down();await p.mouse.up();await p.waitForFunction(n=>lab.game.data.spells===n+1,paid)
   await p.waitForFunction(()=>window.gapProbe.segments.length>0)
   await p.waitForFunction(()=>window.gapProbe.terminals.length>0||window.gapProbe.segments.length>=24,{},{timeout:25000})
   const observed=await p.evaluate(()=>{window.gapProbe.active=false;return {segments:window.gapProbe.segments,terminals:window.gapProbe.terminals}})
   const firstLegacy=observed.segments.findIndex(s=>s.legacy),lastLegacy=observed.segments.findLastIndex(s=>s.legacy)
   console.log('Trusted gap attempt',JSON.stringify({height,offset,firstLegacy,lastLegacy,steps:observed.segments.length,terminals:observed.terminals}))
   if(firstLegacy>=0&&lastLegacy+1<observed.segments.length&&!observed.segments.some(s=>s.actual)&&!observed.terminals.some(t=>t.watch)){
    const impactAfter=(await snapshot()).stats.lastImpact
    // A ray can pass the watched tree and then strike another tree further away.
    // Keep the stronger no-impact oracle, but select a ray that stayed clear
    // over the full observation window, not a valid gap followed by a real hit.
    if(JSON.stringify(beforeGap.stats.lastImpact)!==JSON.stringify(impactAfter)){
     console.log('Trusted gap continued into a different impact; trying another paid ray',impactAfter)
     continue
    }
    gap={height,offset,observed,firstLegacy,lastLegacy,paid:paid+1,impactBefore:beforeGap.stats.lastImpact,impactAfter};break
   }
  }
  assert.ok(gap,'No paid live segment crossed legacy cylinder without a native hit')
  assert.ok(gap.observed.segments.slice(0,gap.lastLegacy+2).every(s=>!s.actual));assert.deepEqual(gap.impactBefore,gap.impactAfter)
  writeFileSync(join(out,'gap-proof.json'),JSON.stringify(gap,null,2))
  console.log('Trusted paid gap PASS',JSON.stringify({height:gap.height,offset:gap.offset,legacy:gap.observed.segments.filter(s=>s.legacy).length,steps:gap.observed.segments.length,maxCandidates:Math.max(...gap.observed.segments.map(s=>s.candidates)),maxNativeMs:Math.max(...gap.observed.segments.map(s=>s.ms))}))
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
