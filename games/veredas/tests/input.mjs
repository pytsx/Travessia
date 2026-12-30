// Projected controls follow the KCC and can move between frames. Resolve
// the visible, enabled centre under the pointer and send a real mouse click.
// Preserve the existing wall-clock deadline, including dispatch time.
export async function pressControl(page,selector,timeout){
 let timer
 const send=async()=>{
  const handle=await page.waitForFunction(query=>{
   const button=document.querySelector(query)
   if(!button||button.disabled)return
   const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
   if(r.width&&r.height&&button.contains(document.elementFromPoint(x,y)))return [x,y]
  },selector,{timeout})
  try{await page.mouse.click(...await handle.jsonValue())}
  finally{await handle.dispose()}
 }
 const deadline=new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(Error('Control timeout '+selector+' '+timeout+'ms')),timeout)
 })
 try{await Promise.race([send(),deadline])}
 finally{clearTimeout(timer)}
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
