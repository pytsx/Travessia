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
