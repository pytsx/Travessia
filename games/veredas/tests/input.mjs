import assert from 'node:assert/strict'

// A projected control may take several renderer frames to become actionable.
// Bound admission, not the already-dispatched native click. A racing host
// timer cannot cancel Playwright's mouse command and can misreport a commit.
export async function pressControl(page,selector,timeout){
 const started=performance.now()
 const handle=await page.waitForFunction(query=>{
  const button=document.querySelector(query)
  if(!button||button.disabled)return
  const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
  if(r.width&&r.height&&button.contains(document.elementFromPoint(x,y)))return [x,y]
 },selector,{timeout})
 try{
  const point=await handle.jsonValue()
  if(performance.now()-started>=timeout)throw Error('Control admission expired before dispatch '+selector+' '+timeout+'ms')
  const issued=performance.now()
  // Exactly one trusted click. Await it; never retry or leave it running
  // in the background after an independent timeout has already rejected.
  await page.mouse.click(...point)
  return {admissionMs:issued-started,dispatchMs:performance.now()-issued}
 }finally{await handle.dispose()}
}

const count=(bag,k)=>bag[k]??0
const bagWith=(bag,k,delta)=>{
 const copy={...bag},n=count(copy,k)+delta
 assert.ok(n>=0)
 if(n)copy[k]=n
 else delete copy[k]
 return copy
}

// Confirm an irreversible pin action through the actual game snapshot in
// addition to awaiting the single native dispatch. An unexpected resource
// or crop operation is a gameplay failure, not a reason to retry.
export async function pressPin(page,id,timeout,operation='gather'){
 const isBed=/^bed\d+$/.test(id),index=isBed?Number(id.slice(3)):-1
 assert.ok(isBed?['sow','water','harvest'].includes(operation):operation==='gather')
 const read=()=>page.evaluate(()=>veredas.state())
 const before=await read(),bed=before.beds[index]
 if(operation==='gather')assert.ok(!before.removed.includes(id),'resource already consumed: '+id)
 else{
  assert.ok(bed,'missing bed '+id)
  if(operation==='sow')assert.ok(!bed.planted&&count(before.bag,'seed')>0)
  if(operation==='water')assert.ok(bed.planted&&bed.growth<1&&(before.flask??0)>0)
  if(operation==='harvest')assert.ok(bed.planted&&bed.growth===1)
 }
 let dispatch
 try{
  dispatch=await pressControl(page,'[data-id="'+id+'"]',timeout)
  // Wait for any material/persistent transition, not merely a button
  // disappearance or a clock tick. If the wrong pin was clicked, fail
  // immediately on that receipt instead of waiting for the desired one.
  await page.waitForFunction(({removed,bag,flask,harvests,index,planted,id,tick,operation})=>{
   const s=veredas.state(),r=veredas.workRecord?.()
   if(operation==='gather'&&r?.id===id&&r.startTick>=tick&&r.finishTick!=null&&!r.committed)return true
   return JSON.stringify(s.removed)!==JSON.stringify(removed)||
    JSON.stringify(s.bag)!==JSON.stringify(bag)||(s.flask??0)!==flask||
    (s.harvests??0)!==harvests||(index>=0&&s.beds[index]?.planted!==planted)
  },{removed:before.removed,bag:before.bag,flask:before.flask??0,
    harvests:before.harvests??0,index,planted:bed?.planted??null,id,tick:before.tick,operation},{timeout})
  const after=await read(),result=after.beds[index]
  if(operation==='gather'){
   const r=await page.evaluate(()=>veredas.workRecord?.())
   if(r?.id===id&&r.startTick>=before.tick&&r.finishTick!=null)assert(r.committed,'native work ended unpaid: '+JSON.stringify(r))
   assert.deepEqual(after.removed,[...before.removed,id].sort(),'exact resource identity')
   const changed=[...new Set([...Object.keys(before.bag),...Object.keys(after.bag)])]
    .filter(k=>count(before.bag,k)!==count(after.bag,k))
   assert.equal(changed.length,1,'one gathered material')
   assert.ok(count(after.bag,changed[0])>count(before.bag,changed[0]),'gathered material increases')
   assert.equal(after.beds.length,before.beds.length)
   assert.equal(after.flask??0,before.flask??0)
   assert.equal(after.harvests??0,before.harvests??0)
   if(await page.evaluate(id=>veredas.pickupRecord?.()?.id===id,id)){
    await page.waitForFunction(()=>!veredas.pickupActive(),null,{timeout})
    const receipt=await page.evaluate(()=>veredas.pickupRecord())
    assert.equal(receipt.id,id);assert.equal(receipt.finishReason,'complete');assert(receipt.committed&&receipt.contact?.event.contactPoint)
   }
  }else{
   assert.deepEqual(after.removed,before.removed)
   assert.equal(after.beds.length,before.beds.length)
   assert.ok(result)
   if(operation==='sow'){
    assert.equal(result.planted,true)
    assert.deepEqual(after.bag,bagWith(before.bag,'seed',-1))
    assert.equal(after.flask??0,before.flask??0)
    assert.equal(after.harvests??0,before.harvests??0)
   }else if(operation==='water'){
    assert.equal(result.planted,true)
    assert.equal(after.flask,(before.flask??0)-1)
    assert.deepEqual(after.bag,before.bag)
    assert.equal(after.harvests??0,before.harvests??0)
   }else{
    assert.equal(result.planted,false)
    assert.equal(result.growth,0)
    const grain=count(after.bag,'grain')-count(before.bag,'grain')
    assert.ok(grain>0)
    assert.deepEqual(after.bag,bagWith(bagWith(before.bag,'grain',grain),'seed',2))
    assert.equal(after.harvests,(before.harvests??0)+1)
    assert.equal(after.flask??0,before.flask??0)
   }
  }
  console.log('Control receipt',JSON.stringify({id,operation,...dispatch,beforeTick:before.tick,afterTick:after.tick}))
  return after
 }catch(error){
  const current=await read().catch(()=>null)
  console.error('Control receipt failed',{id,operation,dispatch,beforeTick:before.tick,currentTick:current?.tick,
    beforeRemoved:before.removed,currentRemoved:current?.removed,beforeBag:before.bag,currentBag:current?.bag,
    work:await page.evaluate(()=>veredas.workRecord?.()).catch(()=>null),beforeBed:bed,currentBed:current?.beds?.[index],beforeFlask:before.flask,currentFlask:current?.flask})
  throw error
 }
}

/** Wait for the last drawn cube to represent the positively requested cell.
 * No click or game mutation here. A negative/invisible/stale selection must
 * never be turned into an action by the automation. */
export async function waitForVoxelFrame(page,x,z,operation,timeout=60000){
 try{
  await page.waitForFunction(({x,z,operation})=>{
   const shown=veredas.presentedSelection(),queued=veredas.selection()
   // Switching away from a sculpt tool must also wait until the old cube
   // has disappeared; the production click gate refuses that stale frame.
   if(operation===null)return !shown&&!queued
   if(!shown?.allowed||!queued?.allowed||shown.operation!==operation||
     shown.revision!==veredas.state().matter.revision||
     ['revision','operation','ticket','tool','brush','turn','allowed','reason'].some(k=>shown[k]!==queued[k])||
     shown.cells.length!==queued.cells.length)return false
   const target=shown.cells[0]
   if(!target||target.center[0]!==Math.round(x/shown.size)||target.center[2]!==Math.round(z/shown.size))return false
   return shown.cells.every((cell,i)=>{
    const current=queued.cells[i]
    return cell.center.every((v,j)=>v===current.center[j])&&
      ['ticket','home','material','massKg','volumeM3','allowed'].every(k=>cell[k]===current[k])
   })
  },{x,z,operation},{timeout})
 }catch(error){
  const evidence=await page.evaluate(()=>({shown:veredas.presentedSelection(),queued:veredas.selection(),
    tick:veredas.state().tick,revision:veredas.state().matter.revision})).catch(()=>null)
  console.error('No matching rendered voxel frame',{x,z,operation,evidence})
  throw error
 }
}

// A physically authored work action cannot hit the centre of a cell from
// the former 2–3m remote click. Walk to its near face using trusted keys,
// then confirm a genuinely presented selection for the SAME original home.
// The fixture never moves the player or calls a sculpt action through probes.
async function settledPlayer(page){
 await page.evaluate(()=>{delete window.__veredasFixtureLastPlayer})
 await page.waitForFunction(()=>{const p=veredas.state().player,prior=window.__veredasFixtureLastPlayer
  window.__veredasFixtureLastPlayer=p
  return prior&&p.grounded&&p.vy===0&&Math.hypot(p.x-prior.x,p.y-prior.y,p.z-prior.z)<.002})
 return page.evaluate(()=>veredas.state().player)
}
export async function walkPosition(page,x,z,tolerance=.30,accept=null){
 let p=await settledPlayer(page),delay=80,stuck=0,step=.35
 const reached=p=>accept?accept(p):Math.hypot(x-p.x,z-p.z)<=tolerance
 const dirs=[[-1,0,['KeyA']],[1,0,['KeyD']],[0,-1,['KeyW']],[0,1,['KeyS']],
  [-1,-1,['KeyA','KeyW']],[-1,1,['KeyA','KeyS']],[1,-1,['KeyD','KeyW']],[1,1,['KeyD','KeyS']]]
 const predicted=(a,d)=>{const n=Math.hypot(d[0],d[1]);return {x:a.x+step*d[0]/n,z:a.z+step*d[1]/n}}
 // Choose a genuine pulse path on the measured movement lattice. In the
 // slow software renderer a whole submitted frame moves 0.495m, but a
 // diagonal pulse changes each axis by ~0.35m. No position is assigned.
 function choose(origin){
  let queue=[{p:origin,first:null}],seen=new Set(),best=null
  for(let depth=0;depth<4;depth++){
   const next=[]
   for(const a of queue)for(const dir of dirs){
    const q=predicted(a.p,dir),first=a.first??dir,key=[q.x,q.z].map(v=>Math.round(v/.025)).join(',')
    if(seen.has(key))continue;seen.add(key)
    const score=Math.hypot(q.x-x,q.z-z)
    if(!best||score<best.score)best={first,score}
    if(reached(q))return first
    next.push({p:q,first})
   }
   queue=next
  }
  return best.first
 }
 for(let i=0;i<16&&!reached(p);i++){
  const keys=choose(p)[2],before=p
  if(keys.length===1)await page.keyboard.press(keys[0],{delay})
  else{await Promise.all(keys.map(key=>page.keyboard.down(key)))
   try{await page.waitForTimeout(delay)}finally{await Promise.all(keys.map(key=>page.keyboard.up(key)))}}
  p=await settledPlayer(page)
  const moved=Math.hypot(p.x-before.x,p.z-before.z)
  console.log('Work route pulse',JSON.stringify({keys,delay,moved,player:[p.x,p.z],target:[x,z]}))
  if(moved<.015){stuck++;delay=Math.min(420,80+stuck*70)}
  else{
   // Aim for one lattice step while approaching, then shorten the key press
   // for precision. Frame cadence varies between Chrome and SwiftShader.
   const distance=Math.hypot(x-p.x,z-p.z)
   const target=Math.min(.35,distance)
   delay=Math.max(30,Math.min(120,delay*Math.min(1.5,Math.max(.6,target/moved))))
   step=Math.min(.70,moved)
   stuck=0
  }
 }
 assert(reached(p),'trusted route did not reach work stance '+JSON.stringify({x,z,p}))
 return p
}
export async function workCell(page,x,z,tool,{stance=null}={}){
 const before=await page.evaluate(()=>veredas.state()),homePrefix=[Math.round(x/.75),Math.round(z/.75)]
 // The first geometric stance is only a route hint, not a certificate.
 // A slightly shifted starting point (e.g. returning from the tree) can
 // land at a stance which has a listed face but no anatomical trajectory.
 const candidates=player=>{
  const options=[]
  const samples=[-.35,-.34,-.32,-.24,-.16,-.08,0,.08,.16,.24,.32,.34,.35]
  for(const dx of samples)for(const dz of samples){
   const a=x+dx,b=z+dz,d=Math.hypot(a-player.x,b-player.z)
   if(d>=.57&&d<=.73)options.push({x:a,z:b,d})
  }
  return options.sort((a,b)=>Math.abs(a.d-.65)-Math.abs(b.d-.65))
 }
 const routeHint=stance?p=>p.x>=stance.minX&&p.x<=stance.maxX&&p.z>=stance.minZ&&p.z<=stance.maxZ:p=>{const dx=Math.abs(x-p.x),dz=Math.abs(z-p.z),d=Math.hypot(dx,dz);return d>1.035&&d<1.24&&Math.hypot(Math.max(0,dx-.32),Math.max(0,dz-.32))<.73}
 let player=await walkPosition(page,stance?.x??x+.83,stance?.z??z-.70,.30,routeHint)
 let chosen=null,options=[]
 async function atPixel(point,home=null){
  await page.mouse.move(point.x,point.y)
  // Let the actual submitted frame display this pointer, rather than
  // accidentally probing the previous frame's neighboring pixel.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  try{
   await page.waitForFunction(({tool,homePrefix,home})=>{
    const shown=veredas.presentedSelection(),queued=veredas.selection()
    return shown?.allowed&&queued?.allowed&&shown.tool===tool&&shown.operation==='dig'&&shown.brush==='cell'&&shown.normal[1]>=.65&&
      shown.cells[0]?.center[0]===homePrefix[0]&&shown.cells[0]?.center[2]===homePrefix[1]&&
      (!home||shown.cells[0].home===home)&&shown.cells[0].home===queued.cells[0]?.home&&
      Math.hypot(...shown.point.map((v,i)=>v-queued.point[i]))<.002
   },{tool,homePrefix,home},{timeout:2800})
   return await page.evaluate(()=>({selection:veredas.presentedSelection(),current:veredas.selection(),
     preflight:veredas.workPreview(),player:veredas.state().player,tick:veredas.state().tick}))
  }catch{return null}
 }
 async function presentedFace(){
  options=candidates(player)
  for(const q of options.slice(0,18)){
   const projected=await page.evaluate(({x,z})=>veredas.screen(x,z),q)
   const point={x:Math.round(projected.x),y:Math.round(projected.y)}
   if(!await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',point))continue
   const exact=await atPixel(point)
   if(!exact||Math.hypot(exact.current.point[0]-q.x,exact.current.point[2]-q.z)>=.10)continue
   if(!exact.preflight.ok){console.log('Work face denied',JSON.stringify({q,preflight:exact.preflight}));continue}
   const home=exact.selection.cells[0].home,margin=[]
   // All probes are real hover inputs; no synthetic point or planner path.
   // Choose an anatomical solution with at least one pixel of tolerance
   // on each side while retaining the exact same original voxel identity.
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const r=await atPixel({x:point.x+dx,y:point.y+dy},home)
    margin.push({ok:!!r?.preflight.ok,point:r?.current.point,reason:r?.preflight.reason})
    if(!r?.preflight.ok)break
   }
   if(margin.length!==4||!margin.every(r=>r.ok)){console.log('Work face has insufficient pixel margin',JSON.stringify({q,point,margin}));continue}
   // Return to the exact integer pixel for the actual click. Ensure the
   // camera/current and presented points agree and the pose still passes.
   const confirmed=await atPixel(point,home)
   if(!confirmed?.preflight.ok||
      Math.hypot(...confirmed.current.point.map((v,i)=>v-exact.current.point[i]))>.002){
      console.log('Work face moved during camera settling',JSON.stringify({q,point,exact:exact.current.point,confirmed:confirmed?.current.point}));continue}
   return {point,selection:confirmed.selection,confirmed}
  }
  return null
 }
 chosen=await presentedFace()
 if(!chosen&&!stance){
  // Do not retry the click or the same denied pose. Walk by ordinary keys
  // to an alternate lateral stance; native selection and the live planner
  // still make every reach/support/material/occlusion decision.
  const side=player.x<x?1:-1,targetX=x+side*1.0,targetZ=z-.45
  console.log('Work alternate stance',JSON.stringify({x,z,tool,from:player,target:[targetX,targetZ]}))
  player=await walkPosition(page,targetX,targetZ,.30,p=>Math.hypot(p.x-targetX,p.z-targetZ)<=.18&&routeHint(p)&&candidates(p).length>0)
  chosen=await presentedFace()
 }
 assert(chosen,'no presented reachable face for original cell '+JSON.stringify({x,z,player,tool,options:options.length}))
 // Passive diagnostics only; the production pointer listener is unchanged.
 await page.evaluate(()=>{
  if(window.__workFixtureClickInstalled)return
  window.__workFixtureClickInstalled=true
  document.getElementById('world').addEventListener('click',e=>{
   window.__workFixtureClick={pixel:[e.clientX,e.clientY],shown:veredas.presentedSelection(),
    current:veredas.selection(),player:veredas.state().player,tick:veredas.state().tick}
  },true)
 })
 const prior=await page.evaluate(()=>veredas.workRecord()?.startTick??-1)
 const message=await page.locator('#message').textContent()
 await page.mouse.click(chosen.point.x,chosen.point.y)
 await page.waitForFunction(({prior,message})=>veredas.workRecord()?.startTick>prior||
  (document.getElementById('message').textContent&&document.getElementById('message').textContent!==message),
  {prior,message},{timeout:15000})
 const started=await page.evaluate(()=>veredas.workRecord())
 if(!(started?.startTick>prior))console.error('Work click rejected',JSON.stringify({
  admitted:{point:chosen.point,selection:chosen.confirmed.current,player:chosen.confirmed.player,tick:chosen.confirmed.tick},
  click:await page.evaluate(()=>window.__workFixtureClick),message:await page.locator('#message').textContent()
 }))
 assert(started?.startTick>prior,'work was not admitted: '+await page.locator('#message').textContent())
 await page.waitForFunction(start=>veredas.workRecord()?.startTick===start&&veredas.workRecord()?.finishTick!=null,started.startTick,{timeout:30000})
 const record=await page.evaluate(()=>veredas.workRecord()),after=await page.evaluate(()=>veredas.state())
 assert(record.committed&&record.finishReason==='complete','native work did not complete '+JSON.stringify(record))
 assert.equal(record.cell,chosen.selection.cells[0].home)
 assert.equal(record.finishTick-record.startTick,108)
 assert.equal(record.recoveryReason,'full-duration')
 console.log('Native paid recovery',JSON.stringify({tool:record.tool,cell:record.cell,selectedPoint:record.selectedPoint,target:record.target,contact:record.contact.tick-record.startTick,duration:record.finishTick-record.startTick,recovery:record.recoveryReason,player:after.player,revision:after.matter.revision}))
 assert(record.contact.tick-record.startTick>=108*.4&&record.contact.tick-record.startTick<=108*.75)
 assert.equal(after.matter.revision,before.matter.revision+1)
 assert.equal(after.matter.carried.length,before.matter.carried.length+1)
 assert.deepEqual(after.matter.carried.at(-1),[after.matter.carried.at(-1)[0],record.cell])
 return {record,after}
}

// A tree pin is now an authored near-surface action, not remote gathering.
// Use actual native preflight to plan only the test's normal keyboard route;
// the real click still starts a new live action and owns all consequence.
export async function stableTreePosition(page,id){
 // Three sparse positive samples can miss a wind phase which refuses the
 // next stroke. Observe consecutive rendered samples over fixed ticks,
 // without freezing wind, changing pose, clicking or assigning positions.
 const samples=await page.evaluate(id=>new Promise(resolve=>{
  const rows=[],start=performance.now()
  function sample(){
   const s=veredas.state()
   if(rows.at(-1)?.tick!==s.tick){
    const row={tick:s.tick,player:s.player,plan:veredas.workTreePreview(id)};rows.push(row)
    if(!row.plan?.ok||Math.hypot(s.player.x-rows[0].player.x,s.player.y-rows[0].player.y,s.player.z-rows[0].player.z)>=.015)return resolve(rows)
    if(rows.length>=8&&row.tick-rows[0].tick>=120)return resolve(rows)
   }
   if(performance.now()-start>=45000)return resolve(rows)
   requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
 }),id)
 console.log('Actual continuous stance samples',JSON.stringify(samples))
 return samples.length>=8&&samples.at(-1).tick-samples[0].tick>=120&&samples.every(s=>s.plan?.ok&&
  Math.hypot(s.player.x-samples[0].player.x,s.player.y-samples[0].player.y,s.player.z-samples[0].player.z)<.015)
}
export async function approachTree(page,id,{preferred=[]}={}){
 const initial=await settledPlayer(page),tree=await page.evaluate(id=>veredas.workTreePreview(id),id)
 assert(tree,'tree is not resident '+id)
 const angle=Math.atan2(initial.z-tree.z,initial.x-tree.x)
 const usual=[[0,.55],[.15,.65],[-.30,.50],[-Math.PI/8,.52],[-Math.PI/4,.55],[Math.PI/8,.52],[Math.PI/4,.60],[0,.69]]
 const candidates=[...preferred.map(([a,radius])=>({a,radius,strict:true})),...usual.map(([offset,radius])=>({a:angle+offset,radius,strict:false}))]
 for(const {a,radius,strict} of candidates){
  const accept=p=>{const dx=p.x-tree.x,dz=p.z-tree.z,d=Math.hypot(dx,dz),az=Math.atan2(dz,dx)
   return Math.abs(d-radius)<(strict?.055:.09)&&Math.abs(Math.atan2(Math.sin(az-a),Math.cos(az-a)))<(strict?.22:.46)}
  try{await walkPosition(page,tree.x+radius*Math.cos(a),tree.z+radius*Math.sin(a),.13,accept)}catch(e){console.log('Bounded route could not reach requested stance',e.message);continue}
  if(await stableTreePosition(page,id))return initial
 }
 assert.fail('native visible-tree approach rejected over multiple physical ticks')
}
export async function chopTree(page,id,timeout=60000,returnToStart=true){
 // For the starter oak in the normal seed, the eastern lateral stance
 // has a wider real contact margin across moving-tree phases than the
 // closer diagonal. This is only a keyboard route hint for the fixture.
 // Other trees keep their existing candidates; all require native window.
 const seed=await page.evaluate(()=>veredas.state().seed)
 const preferred=id==='0:0:3'&&seed===4172?[[.075,.615]]:[]
 const initial=await approachTree(page,id,{preferred}),before=await page.evaluate(()=>veredas.state())
 const prior=await page.evaluate(()=>veredas.workRecord()?.startTick??-1)
 const result=await pressPin(page,id,timeout)
 await page.waitForFunction(prior=>veredas.workRecord()?.startTick>prior&&veredas.workRecord()?.finishTick!=null,prior,{timeout})
 const record=await page.evaluate(()=>veredas.workRecord())
 assert.equal(record.id,id)
 assert.equal(record.finishReason,'complete');assert(record.committed)
 assert.equal(record.finishTick-record.startTick,108)
 assert(record.contact.tick-record.startTick>=108*.4&&record.contact.tick-record.startTick<=108*.75)
 assert.equal(record.contact.event.id,id)
 assert.equal(result.bag.wood-(before.bag.wood??0),4)
 assert.deepEqual(result.matter,before.matter)
 if(returnToStart)await walkPosition(page,initial.x,initial.z)
 return {record,result}
}

// Legacy fixture sequences originated from one fixed standing position.
// A real pickup now approaches its target via KCC. Return to that
// measured position by trusted input, retaining each material receipt.
export async function pressResourceSequence(page,ids,timeout){
 const physical=await page.evaluate(()=>typeof veredas.pickupActive==='function')
 const origin=physical?await settledPlayer(page):null
 for(const id of ids){
  await pressPin(page,id,timeout)
  if(origin)await walkPosition(page,origin.x,origin.z,.30)
 }
}

// A pickup's genuine KCC route returns within an anchor tolerance, not
// to an assigned pose. Choose only a genuinely displayed, reachable face
// using ordinary mouse hover and the native read-only work planner.
// This is target admission, never a retry of a committed action.
export async function aimReachableWork(page,tool,d,yaw,{home=null,material=null,minCellDistance=0}={}){
 const player=await settledPlayer(page),attempts=[]
 const offsets=[0,...Array.from({length:11},(_,i)=>[(i+1)*Math.PI/12,-(i+1)*Math.PI/12]).flat(),Math.PI]
 const radii=[...new Set([d,.65,.72,.58])]
 const candidates=offsets.flatMap(a=>radii.map(r=>({x:player.x+r*Math.sin(yaw+a),z:player.z-r*Math.cos(yaw+a)})))
 async function sample(q,pixel,requiredHome){
  const visible=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',pixel)
  if(!visible)return {reason:'HUD/outside viewport'}
  await page.mouse.move(pixel.x,pixel.y)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  return page.evaluate(({q,tool,requiredHome,material,minCellDistance})=>{
   const shown=veredas.presentedSelection(),current=veredas.selection(),state=veredas.state()
   const denied=reason=>({reason,cell:current?.cells?.[0]?.home,point:current?.point,selectionReason:current?.reason})
   if(!shown?.allowed||!current?.allowed)return denied('not allowed')
   if(shown.operation!=='dig'||shown.tool!==tool||shown.brush!=='cell'||shown.normal[1]<.65||
      shown.revision!==state.matter.revision||shown.cells.length!==1||
      ['revision','operation','ticket','tool','brush','turn','allowed','reason'].some(k=>shown[k]!==current[k])||
      shown.cells.length!==current.cells.length||
      !shown.cells.every((c,i)=>c.center.every((v,j)=>v===current.cells[i].center[j])&&
        ['ticket','home','material','massKg','volumeM3','allowed'].every(k=>c[k]===current.cells[i][k]))||
      Math.hypot(...shown.point.map((v,i)=>v-current.point[i]))>.002)return denied('not matching presented frame')
   const cell=shown.cells[0]
   if(requiredHome&&cell.home!==requiredHome||material&&cell.material!==material)return denied('wrong home/material')
   if(Math.hypot(cell.position[0]-state.player.x,cell.position[2]-state.player.z)<minCellDistance)return denied('cell too near for ordinary stroke')
   if(Math.hypot(current.point[0]-q.x,current.point[2]-q.z)>=.10)return denied('different surface')
   const preflight=veredas.workPreview()
   if(!preflight.ok)return denied(preflight.reason)
   // Preserve the existing 108-tick ordinary strike oracle; support removal has its own fall/escape proof.
   if(preflight.supportRemoval||preflight.bracedEscape)return denied('not an ordinary grounded strike')
   return {chosen:shown,point:current.point,preflight}
  },{q,tool,requiredHome,material,minCellDistance})
 }
 const pixels=new Set()
 for(const q of candidates){
  const projected=await page.evaluate(({x,z})=>veredas.screen(x,z),q)
  if(!projected||!Number.isFinite(projected.x)||!Number.isFinite(projected.y))continue
  const pixel={x:Math.round(projected.x),y:Math.round(projected.y)},key=pixel.x+','+pixel.y
  if(pixels.has(key))continue;pixels.add(key)
  const exact=await sample(q,pixel,home)
  if(!exact.chosen){attempts.push({q,pixel,...exact});continue}
  const selectedHome=exact.chosen.cells[0].home
  // Same cell and native reach on either side of the projected pixel;
  // a tangent-only hit is not a robust positive test witness.
  let stable=true
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const around=await sample(q,{x:pixel.x+dx,y:pixel.y+dy},selectedHome)
   if(!around.chosen){stable=false;attempts.push({q,pixel,margin:[dx,dy],...around});break}
  }
  if(!stable)continue
  const confirmed=await sample(q,pixel,selectedHome)
  if(!confirmed.chosen||Math.hypot(...confirmed.point.map((v,i)=>v-exact.point[i]))>.002){
   attempts.push({q,pixel,reason:'camera/point changed before click'});continue
  }
  console.log('Native work aim admission',JSON.stringify({player,tool,q,pixel,chosen:confirmed.chosen,preflight:confirmed.preflight,tried:attempts.length}))
  return {q:pixel,chosen:confirmed.chosen}
 }
 assert.fail('No visible reachable work face '+JSON.stringify({player,tool,d,yaw,home,material,attempts}))
}

