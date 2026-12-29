import assert from 'node:assert/strict'
// Tests only: park the next callback of the real loop that first projected
// a claimed action. No virtual time, synthetic input, or runtime mutations.
export function markerFrameGate(request,cancel,read){
 const pending=new Map();let state='idle',loop=null,claim=null,held=null
 const executing=s=>s?.value?.startsWith('Executando')&&s.committed==='0'&&s.cancelled==='0'
 function dispatch(entry,now){
  if(pending.get(entry.id)!==entry)return
  if((state==='claimed'||state==='held')&&entry.fn===loop){
   if(held)throw Error('Multiple pending operation frame callbacks')
   held=entry;state='held';return
  }
  pending.delete(entry.id)
  const watch=state==='armed',before=watch?read():null
  Reflect.apply(entry.fn,globalThis,[now])
  if(watch&&state==='armed'){
   const after=read()
   if(!executing(before)&&executing(after)){
    loop=entry.fn;claim=after;state='claimed'
   }
  }
 }
 function schedule(fn){
  const entry={id:0,native:0,fn}
  entry.native=request(now=>dispatch(entry,now));entry.id=entry.native
  pending.set(entry.id,entry);return entry.id
 }
 function retire(id){
  const entry=pending.get(id)
  if(!entry){cancel(id);return}
  pending.delete(id);cancel(entry.native)
  if(held===entry){held=null;state='cancelled-hold'}
 }
 function arm(){if(state!=='idle')throw Error('Operation marker gate already armed');state='armed'}
 function resume(){
  const entry=held;held=null;state='idle';loop=null;claim=null
  if(entry&&pending.get(entry.id)===entry)entry.native=request(now=>dispatch(entry,now))
 }
 return {request:schedule,cancel:retire,arm,resume,status:()=>({state,claim,held:!!held})}
}
function install(gateFactory){
 const read=()=>{const h=document.querySelector('#lab-player-interaction'),m=document.querySelector('#lab-player-motion');return {tick:Number(m?.dataset.tick),value:h?.value,committed:h?.dataset.committed,cancelled:h?.dataset.cancelled,active:document.activeElement?.id,focus:document.hasFocus()}}
 const gate=gateFactory(window.requestAnimationFrame.bind(window),window.cancelAnimationFrame.bind(window),read)
 window.requestAnimationFrame=gate.request;window.cancelAnimationFrame=gate.cancel
 let events=[],recording=false
 for(const type of ['keydown','keyup','focusout','blur'])addEventListener(type,e=>{
  if(recording&&e.isTrusted&&(['KeyE','Tab'].includes(e.code)||((type==='blur'||type==='focusout')&&e.target?.id==='lab-canvas'))){
   events.push({type,code:e.code??null,trusted:e.isTrusted,at:performance.now(),target:e.target?.id,...read()})
   if(events.length>32)throw Error('Operation marker input receipt exceeded bound')
  }
 },true)
 window.operationMarkerGate={arm(){events=[];recording=true;gate.arm()},status(){return {...gate.status(),now:read(),events:events.slice()}},resume(){recording=false;gate.resume()}}
}
export async function installOperationMarkerGate(page){
 await page.addInitScript({content:`(${install.toString()})(${markerFrameGate.toString()})`})
}
export async function cancelClaimBeforeMarker(page){
 await page.evaluate(()=>window.operationMarkerGate.arm())
 let proof
 try{
  await page.keyboard.down('KeyE')
  await page.waitForFunction(()=>window.operationMarkerGate.status().state==='held',null,{polling:20,timeout:30000})
  const before=await page.evaluate(()=>window.operationMarkerGate.status())
  const e=before.events.find(x=>x.type==='keydown'&&x.code==='KeyE')
  assert.ok(e?.trusted&&e.active==='lab-canvas'&&e.focus,JSON.stringify(before))
  assert.ok(before.claim.value.startsWith('Executando')&&before.claim.committed==='0'&&before.now.tick===before.claim.tick,JSON.stringify(before))
  assert.ok(Number.isSafeInteger(e.tick)&&before.claim.tick-e.tick>=1&&before.claim.tick-e.tick<9,JSON.stringify(before))
  await page.keyboard.press('Tab')
  proof=await page.evaluate(()=>window.operationMarkerGate.status())
  const tab=proof.events.find(x=>x.type==='keydown'&&x.code==='Tab')
  assert.ok(tab?.trusted&&tab.tick===before.claim.tick&&tab.value.startsWith('Executando')&&tab.committed==='0',JSON.stringify(proof))
  assert.ok(proof.now.active!=='lab-canvas'&&proof.events.some(x=>['blur','focusout'].includes(x.type)&&x.target==='lab-canvas'),JSON.stringify(proof))
  console.log('Operation native before-marker input',JSON.stringify(proof))
 }finally{
  try{await page.keyboard.up('KeyE')}finally{await page.evaluate(()=>window.operationMarkerGate.resume())}
 }
 return proof
}
