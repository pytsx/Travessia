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
const out=resolve(process.env.SNAP_DIR??'dist/commit8-integrated-contact-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 for(const chapter of [0]){
  const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true,...(process.env.VEGETATION_VIDEO==='1'?{recordVideo:{dir:join(out,'video'),size:{width:768,height:480}}}:{})})
  p.setDefaultTimeout(120000)
  const errors=[],requests=[],data={...fresh('Prova vegetal',false),chapter,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57}
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await p.addInitScript(({data,k})=>{
   if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))}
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
   const r=g.materialRegion,mat=g.materialState,crate=g.crate
   return {material:r&&mat?{receiver:r.receiverId,thermal:mat.thermal.sample(r.receiverId),receipts:mat.receipts,moisture:mat.moisture.moistureAt(o.x+r.originX,o.z+r.originZ),weather:r.weatherAt(o),crateWeather:crate?r.weatherAt(crate):null,crateMoisture:crate?r.port.moistureAt(crate):null,tick:mat.thermal.tick,crate:crate?{x:crate.x,z:crate.z,y:g.field.height(crate.x,crate.z),strength:crate.strength,heat:crate.heat}:null}:null,p:{x:o.x,z:o.z,y:o.y,yaw:o.yaw,pitch:o.pitch,grounded:o.grounded,energy:o.energy,mana:o.mana,hp:o.hp},tree:{x:tree.x,y:tree.y,z:tree.z,r:tree.r,h:tree.h,id},sample,rows,stats:h.stats,wind:g.climate.state.wind,windTravel:g.climate.state.windTravel,spatial:!!g.climate.state.spatial,spells:g.data.spells,kills:g.data.kills,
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
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   }
   for(let i=0;i<24;i++){current=await get();const delta=target-current;if(Math.abs(delta)<.006)return
    const n=Math.sign(delta)*Math.max(1,Math.min(45,Math.round(Math.abs(delta)/.0023)))
    if(field==='yaw')mouse.x+=n;else mouse.y-=n
    if(mouse.x<240||mouse.x>720||mouse.y<150||mouse.y>450){mouse={x:480,y:300};await p.mouse.move(mouse.x,mouse.y)}else await p.mouse.move(mouse.x,mouse.y)
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
   }
   assert.ok(Math.abs((await get())-target)<.025)
  }
  const initial=await snapshot(),tree=initial.tree
  assert.ok(initial.material?.crate?.strength&&initial.material.thermal.heatJ===0)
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
  await p.waitForFunction(()=>lab.game.p.grounded)
  const prior=await pose();await p.keyboard.down('KeyS')
  try{await p.waitForFunction(({x,z})=>Math.hypot(lab.game.p.x-x,lab.game.p.z-z)>1.6,prior)}finally{await p.keyboard.up('KeyS')}
  await p.keyboard.press('Digit2');await p.waitForFunction(()=>lab.game.p.equipped==='fire'&&lab.game.p.switchTime===0)
  await p.waitForFunction(()=>Math.hypot(lab.game.p.vx,lab.game.p.vz)<.03)
  const before=await snapshot(),treeAttempts=[]
  let impacted
  for(let attempt=0;attempt<2;attempt++){
   const current=await snapshot(),eye=await p.evaluate(()=>lab.game.eye(lab.game.p)-.1)
   let targetYaw=Math.atan2(tree.x-current.p.x,-(tree.z-current.p.z))
   while(targetYaw-current.p.yaw>Math.PI)targetYaw-=2*Math.PI
   while(targetYaw-current.p.yaw<-Math.PI)targetYaw+=2*Math.PI
   const targetPitch=Math.atan2(tree.y+1.65-eye,Math.hypot(tree.x-current.p.x,tree.z-current.p.z))
   await axis('yaw',targetYaw,'ArrowLeft','ArrowRight');await axis('pitch',targetPitch,'ArrowDown','ArrowUp')
   await p.waitForFunction(()=>lab.game.book.remaining('fire',lab.game.time)===0&&lab.game.p.mana>=12)
   const aimed=await pose();console.log('Real tree aim',JSON.stringify({aimed,targetYaw,targetPitch,tree}))
   const paid=await p.evaluate(()=>lab.game.data.spells);await p.mouse.down();await p.mouse.up()
   await p.waitForFunction(n=>lab.game.data.spells===n+1,paid)
   let result
   try{await p.waitForFunction(id=>lab.game.vegetationResponse.stats.lastImpact?.id===id&&lab.game.vegetationResponse.stats.lastImpact.status==='committed',tree.id,{timeout:18000});result=await snapshot()}
   catch{result=await snapshot()}
   const hit=result.stats.lastImpact?.id===tree.id&&result.stats.lastImpact.status==='committed'
   treeAttempts.push({aimed,targetYaw,targetPitch,paidBefore:paid,paidAfter:result.spells,hit});writeFileSync(join(out,'tree-attempts.json'),JSON.stringify(treeAttempts,null,2))
   if(hit){impacted=result;break}
  }
  assert.ok(impacted,'No true paid tree terminal despite two trusted aimed attempts')
  console.log('Native paid Brasa',chapter,JSON.stringify({sample:impacted.sample,impact:impacted.stats.lastImpact,treeAttempts}))
  assert.equal(impacted.spells,before.spells+treeAttempts.length);assert.equal(impacted.kills,before.kills);assert.ok(impacted.stats.appliedJ>0&&impacted.stats.appliedJ<=500)
  await p.screenshot({path:join(out,chapter+'-05-brasa-contact.png')})
  await p.waitForFunction(id=>{const v=[0,0,0],r=lab.game.vegetationResponse;r.state.sample(id,v);return Math.hypot(...v)<.002},tree.id)
  const rest=await snapshot()
  // Total GL memory is lazy scene visibility/VFX dependent; compare actual
  // complete authored vegetation graph (including invisible instances) instead.
  assert.ok(rest.trusted>10&&rest.windTravel!==initial.windTravel)
  for(const row of [recovered,airborne,before,impacted,rest])assert.deepEqual(row.plantResources,initial.plantResources)
  for(const row of [results.at(-1).pressed,impacted])if(row.treeMatrices.length>1){
   const m=row.treeMatrices[0].matrix
   for(const other of row.treeMatrices.slice(1))assert.deepEqual(other.matrix,m,'wood/canopy share actual matrix')
  }

  // Same live normal campaign, actual second paid Brasa on existing crate.
  const c=rest.material.crate,cp=rest.p
  let cyaw=Math.atan2(c.x-cp.x,-(c.z-cp.z))
  while(cyaw-cp.yaw>Math.PI)cyaw-=2*Math.PI
  while(cyaw-cp.yaw<-Math.PI)cyaw+=2*Math.PI
  const eye=await p.evaluate(()=>lab.game.eye(lab.game.p)-.1)
  const cpitch=Math.atan2(c.y+.55-eye,Math.hypot(c.x-cp.x,c.z-cp.z))
  await axis('yaw',cyaw,'ArrowLeft','ArrowRight');await axis('pitch',cpitch,'ArrowDown','ArrowUp')
  await p.waitForFunction(()=>lab.game.book.remaining('fire',lab.game.time)===0&&lab.game.p.mana>=12)
  const cold=await snapshot();console.log('Real crate aim',JSON.stringify({aimed:cold.p,crate:cold.material.crate,yaw:cyaw,pitch:cpitch}));assert.equal(cold.material.thermal.heatJ,0);await p.screenshot({path:join(out,'06-existing-crate-cold.png')})
  await p.mouse.down();await p.mouse.up()
  await p.waitForFunction(n=>lab.game.data.spells===n+1,cold.spells);await p.waitForFunction(()=>lab.game.materialState.receipts.some(r=>r.status==='committed'),null,{timeout:25000})
  const hot=await snapshot(),thermal=hot.material.receipts.at(-1)
  assert.equal(hot.spells,cold.spells+1);assert.equal(thermal.inputJ,600);assert.ok(Math.abs(thermal.inputJ-thermal.retainedJ-thermal.rejectedJ)<1e-8)
  assert.ok(hot.material.thermal.heatJ>0)
  // Rain or saturated material can suppress visible ignition; the paid
  // thermal packet still has an authoritative retained/rejected ledger.
  if(hot.material.crateMoisture<.85&&hot.material.crateWeather?.rain<=.7)assert.ok(hot.material.crate.heat>0)
  else console.log('Actual weather may suppress ignition',hot.material.crateMoisture,hot.material.crateWeather?.rain)
  await p.screenshot({path:join(out,'07-existing-crate-paid-heat.png')})
  await p.keyboard.press('KeyP');await p.getByRole('button',{name:'Continuar',exact:true}).waitFor({state:'visible'})
  const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key(data.name,data.free))
  assert.equal(saved.spells,hot.spells);assert.ok(saved.regionalMaterialState?.thermal?.receivers?.some(r=>r.id===hot.material.receiver&&r.heatJ>0),JSON.stringify(saved.regionalMaterialState?.thermal))
  writeFileSync(join(out,'pre-reload-material.json'),JSON.stringify({initial,cold,hot,savedRegionalMaterialState:saved.regionalMaterialState},null,2))
  await p.reload();await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · '+regions[chapter].name,exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game?.vegetationResponse)
  if(await p.evaluate(()=>!!lab.film))await p.keyboard.press('Space')
  await p.waitForFunction(()=>lab.game.mode==='play'&&!document.querySelector('#hud').hidden)
  const reopened=await snapshot()
  assert.equal(reopened.spells,saved.spells);assert.ok(reopened.material.tick>=hot.material.tick);assert.ok(reopened.material.thermal.heatJ>0)
  await p.screenshot({path:join(out,'08-reopened-material-state.png')})
  console.log('Native combined material and vegetation PASS',JSON.stringify({thermal,heat:hot.material.thermal,reopened:reopened.material.thermal,spells:reopened.spells}))
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  Object.assign(results.at(-1),{recovered,airborne,before,treeAttempts,impacted,rest,cold,hot,reopened,savedRegionalMaterialState:saved.regionalMaterialState,errors,requests});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2))
  console.log('Native actual campaign vegetation PASS',chapter,JSON.stringify({pressure:results.at(-1).pressure.rows,impact:impacted.stats.lastImpact,recovered:recovered.sample,airborne:airborne.stats.pressure,wind:[initial.windTravel,rest.windTravel]}))
  const video=p.video();await p.close();if(video)console.log('Native recording',await video.path())
 }
}finally{await browser.close()}
