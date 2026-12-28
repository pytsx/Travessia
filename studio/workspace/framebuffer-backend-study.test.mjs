import test from 'node:test'
import assert from 'node:assert/strict'
import {affectedChrome,backendArms,backendArguments,matchesBackend,assessBackend,classifyBackendTrials} from './framebuffer-backend-study.mjs'
const swift='ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'
const warp='ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'
const receipt=(arm,postDraws)=>({version:affectedChrome,aa:true,renderer:arm==='swiftshader'?swift:warp,colorBufferFloat:true,postDraws})
const cases=()=>backendArms.map(arm=>({arm,lab:receipt(arm,0),hdr:receipt(arm,5),semantic:true,errors:[],network:[]}))
test('backend must be actual and same browser AA + float capability, never silently fallback',()=>{
 assert.equal(matchesBackend('swiftshader',swift),true);assert.equal(matchesBackend('d3d11-warp',warp),true)
 assert.equal(matchesBackend('d3d11-warp',swift),false);assert.equal(matchesBackend('swiftshader',warp),false)
 assert.equal(matchesBackend('d3d11-warp','ANGLE (Intel, HD Graphics Direct3D11)'),false)
 assert.equal(assessBackend('d3d11-warp',{...receipt('d3d11-warp',5),colorBufferFloat:false}).valid,false)
 assert.equal(assessBackend('d3d11-warp',{...receipt('d3d11-warp',5),version:'159.0.8154.112'}).valid,false)
 assert.equal(assessBackend('d3d11-warp',{...receipt('d3d11-warp',5),aa:false}).valid,false)
 assert.ok(backendArguments('d3d11-warp').includes('--use-angle=d3d11-warp'))
 assert.ok(!backendArguments('d3d11-warp').includes('--enable-unsafe-swiftshader'))
 assert.throws(()=>backendArguments('default'))
})
test('ABAB clean sample is not a fix; raw errors never pass and missing HDR is inconclusive',()=>{
 let c=cases();assert.deepEqual(classifyBackendTrials(c),{result:'clean-sample-not-fix',strictPass:true,counts:[0,0,0,0],hdrCounts:[0,0,0,0]})
 for(const i of [0,2])c[i].errors.push({route:'lab',message:'GL_INVALID_OPERATION native feedback'})
 assert.deepEqual(classifyBackendTrials(c),{result:'backend-associated-in-this-sample',strictPass:false,counts:[1,0,1,0],hdrCounts:[0,0,0,0]})
 c[1].errors.push({route:'lab',message:'GL_INVALID_OPERATION native feedback'});assert.equal(classifyBackendTrials(c).result,'no-discriminating-clean-backend')
 c=cases();for(const i of [0,2])c[i].errors.push({route:'hdr',message:'GL_INVALID_OPERATION native feedback'});assert.equal(classifyBackendTrials(c).result,'no-discriminating-clean-backend')
 c=cases();c[1].hdr.postDraws=0;assert.equal(classifyBackendTrials(c).result,'inconclusive')
 c=cases();c[0].lab.postDraws=5;assert.equal(classifyBackendTrials(c).result,'inconclusive')
 c=cases();c[3].network.push('https://example.invalid');assert.equal(classifyBackendTrials(c).strictPass,false)
 c=cases();c[2].semantic=false;assert.equal(classifyBackendTrials(c).result,'inconclusive')
})
