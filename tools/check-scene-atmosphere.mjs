import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
// Arm the next application frame, not a synthetic GL scene. The native
// fallback bypasses only the new atmosphere scope, not geometry, simulation,
// HDR, water or camera. Each real frame proves exact render-state restoration.
export async function checkSceneAtmosphere(page,selector,label,{out=process.env.ATMOSPHERE_PROOF_DIR,frozen=false,minimum=0}={}){
 const capture=native=>page.evaluate(({selector,native,frozen})=>{
   const canvas=document.querySelector(selector),pending=canvas.__atmosphereProof.capture(native)
   if(frozen)lab.view.draw(.016,null) // existing deterministic bridge fixture only
   return Promise.race([pending,new Promise((_,reject)=>setTimeout(()=>reject(Error('Atmosphere real frame stalled')),30000))])
 },{selector,native,frozen})
 const native=await capture(true),layered=await capture(false)
 for(const r of [native,layered]){assert.deepEqual(r.before,r.after,label+' weather restored');assert.equal(r.glError,0);assert.match(r.png,/^data:image\/png;base64,/);assert.ok(r.png.length>5000,label+' real framebuffer')}
 assert.equal(native.optical.shape[0],0,label+' native fallback');assert.ok(layered.optical.shape[0]>minimum,label+' shared optical layer active')
 assert.ok(layered.optical.base[1]>layered.optical.shape[1],label+' finite opaque range')
 if(layered.before.near!==null){assert.equal(layered.optical.base[2],layered.before.near);assert.equal(layered.optical.base[3],layered.before.far)}
 else assert.equal(layered.optical.base[2],-1)
 if(out){mkdirSync(out,{recursive:true});for(const [name,r] of [['native',native],['layered',layered]])writeFileSync(join(out,label+'-'+name+'.png'),Buffer.from(r.png.split(',')[1],'base64'))}
 const result={weather:layered.before,shape:layered.optical.shape,far:layered.optical.base[1],height:layered.optical.field[0],worldOffset:layered.optical.offset}
 console.log('Shared atmosphere',label,result)
 return result
}
