// Standalone test-only backend control. No global provider fallback is
// accepted and the renderer's ordinary authored HDR settings stay intact.
export const affectedChrome='159.0.8154.59'
export const backendArms=Object.freeze(['swiftshader','d3d11-warp','swiftshader','d3d11-warp'])
export function backendArguments(arm){
 if(!backendArms.includes(arm))throw RangeError('Unknown diagnostic backend')
 return ['--use-gl=angle','--use-angle='+arm,...(arm==='swiftshader'?['--enable-unsafe-swiftshader']:[]),'--disable-dev-shm-usage','--disable-audio-output']
}
export function matchesBackend(arm,renderer){
 if(typeof renderer!=='string'||!renderer.includes('ANGLE'))return false
 if(arm==='swiftshader')return /SwiftShader/i.test(renderer)&&/Vulkan/i.test(renderer)
 if(arm==='d3d11-warp')return /Microsoft Basic Render Driver|WARP/i.test(renderer)&&/Direct3D11|D3D11/i.test(renderer)&&!/SwiftShader/i.test(renderer)
 return false
}
export function assessBackend(arm,receipt){
 const valid=receipt?.version===affectedChrome&&receipt.aa===true&&matchesBackend(arm,receipt.renderer)&&receipt.colorBufferFloat===true
 return {valid,reason:valid?null:'browser/backend/AA/float framebuffer capability mismatch'}
}
export function classifyBackendTrials(cases){
 if(cases.length!==4||!cases.every((c,i)=>c.arm===backendArms[i]&&assessBackend(c.arm,c.lab).valid&&assessBackend(c.arm,c.hdr).valid&&c.semantic===true&&c.hdr.postDraws>4&&c.lab.postDraws===0))
   return {result:'inconclusive',strictPass:false}
 const errors=cases.flatMap(c=>c.errors),network=cases.flatMap(c=>c.network)
 const raw=(c,route)=>c.errors.filter(e=>e.route===route&&/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(e.message)).length
 const counts=cases.map(c=>raw(c,'lab')),hdrCounts=cases.map(c=>raw(c,'hdr')),strictPass=errors.length===0&&network.length===0
 const a=counts[0]>0&&counts[2]>0,b=counts[1]===0&&counts[3]===0&&hdrCounts[1]===0&&hdrCounts[3]===0
 const onlyRaw=errors.every(e=>/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(e.message))
 return {result:a&&b&&onlyRaw&&network.length===0?'backend-associated-in-this-sample':strictPass?'clean-sample-not-fix':'no-discriminating-clean-backend',strictPass,counts,hdrCounts}
}
