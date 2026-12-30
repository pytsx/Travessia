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
  await page.waitForFunction(({removed,bag,flask,harvests,index,planted})=>{
   const s=veredas.state()
   return JSON.stringify(s.removed)!==JSON.stringify(removed)||
    JSON.stringify(s.bag)!==JSON.stringify(bag)||(s.flask??0)!==flask||
    (s.harvests??0)!==harvests||(index>=0&&s.beds[index]?.planted!==planted)
  },{removed:before.removed,bag:before.bag,flask:before.flask??0,
    harvests:before.harvests??0,index,planted:bed?.planted??null},{timeout})
  const after=await read(),result=after.beds[index]
  if(operation==='gather'){
   assert.deepEqual(after.removed,[...before.removed,id].sort(),'exact resource identity')
   const changed=[...new Set([...Object.keys(before.bag),...Object.keys(after.bag)])]
    .filter(k=>count(before.bag,k)!==count(after.bag,k))
   assert.equal(changed.length,1,'one gathered material')
   assert.ok(count(after.bag,changed[0])>count(before.bag,changed[0]),'gathered material increases')
   assert.equal(after.beds.length,before.beds.length)
   assert.equal(after.flask??0,before.flask??0)
   assert.equal(after.harvests??0,before.harvests??0)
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
    beforeBed:bed,currentBed:current?.beds?.[index],beforeFlask:before.flask,currentFlask:current?.flask})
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
