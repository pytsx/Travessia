// Diagnostic only: the original strict lifecycle runner and app are unchanged.
// This preload changes only the requested ANGLE backend and validates a
// separate, offline native capability page before the actual product route.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'

const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright-core')
const backend=process.env.WEBGL_DIAGNOSTIC_BACKEND
const expected=process.env.WEBGL_DIAGNOSTIC_CHROME
const out=process.env.STUDIO_GL_PROOF_DIR
assert.ok(['swiftshader','warp'].includes(backend),'explicit diagnostic backend required')
assert.ok(['159.0.8154.112','141.0.7390.37'].includes(expected),'exact diagnostic version required')
assert.ok(out,'diagnostic receipt path required')
const launch=chromium.launch.bind(chromium)
chromium.launch=async options=>{
 const args=options.args??[]
 assert.equal(args.filter(x=>x==='--use-angle=swiftshader').length,1,'existing fixture launch contract')
 assert.equal(args.filter(x=>x==='--enable-unsafe-swiftshader').length,1)
 const patched=backend==='warp'?args.filter(x=>x!=='--enable-unsafe-swiftshader').map(x=>x==='--use-angle=swiftshader'?'--use-angle=d3d11-warp':x):args
 // Probe in a separate process so the strict route starts with the same
 // fresh browser/context lifecycle as its original test.
 const probe=await launch({...options,args:patched})
 await mkdir(out,{recursive:true})
 const expectedRenderer=backend==='warp'?/Microsoft Basic Render|WARP/i:/SwiftShader/i
 const info={backend,expected,chrome:probe.version(),errors:[],network:[]}
 async function device(browser){
  const cdp=await browser.newBrowserCDPSession()
  try{const {gpu}=await cdp.send('SystemInfo.getInfo'),a=gpu.auxAttributes??{}
   return {renderer:a.glRenderer,implementation:a.glImplementationParts,displayType:a.displayType,webgl:gpu.featureStatus?.webgl}
  }finally{await cdp.detach()}
 }
 try{
  assert.equal(info.chrome,expected,'actual pinned browser version')
  const page=await probe.newPage({offline:true})
  try{
   page.on('pageerror',error=>info.errors.push(error.message))
   page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(msg.text()))info.errors.push(msg.text())})
   page.on('request',r=>{if(/^https?:/.test(r.url()))info.network.push(r.url())})
   info.native=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=16;document.body.append(canvas)
    const gl=canvas.getContext('webgl2',{antialias:true})
    if(!gl)return {context:false}
    const attrs=gl.getContextAttributes(),samples=gl.getParameter(gl.SAMPLES)
    const debug=gl.getExtension('WEBGL_debug_renderer_info'),renderer=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null
    const float=!!gl.getExtension('EXT_color_buffer_float')
    const texture=gl.createTexture(),fbo=gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D,texture);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,2,2)
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
    const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER)
    const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));return shader}
    const v=compile(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));gl_Position=vec4(p[gl_VertexID],0,1);}')
    const f=compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float; out vec4 color; void main(){color=vec4(2.0,0.25,0.125,1.0);}')
    const program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);gl.useProgram(program);gl.viewport(0,0,2,2);gl.drawArrays(gl.TRIANGLES,0,3)
    const pixel=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,pixel)
    // Only this isolated capability context is sampled, never the product's
    // WebGL error queue. Strict product console/assertions remain untouched.
    return {context:true,aa:attrs.antialias,samples,renderer,float,status,complete:status===gl.FRAMEBUFFER_COMPLETE,pixel:[...pixel],error:gl.getError(),noError:gl.NO_ERROR}
   })
   info.device=await device(probe)
  }finally{await page.close()}
  console.log('Diagnostic capability receipt',JSON.stringify(info))
  assert.match(info.device.renderer??'',expectedRenderer,'actual requested renderer, no fallback')
  assert.ok(info.native.context&&info.native.aa&&info.native.samples>0,'native antialiasing required')
  assert.ok(info.native.float&&info.native.complete,'native HDR float target required')
  assert.deepEqual(info.native.pixel,[2,.25,.125,1],'actual native shader value above display range must survive')
  assert.equal(info.native.error,info.native.noError)
  assert.deepEqual(info.errors,[]);assert.deepEqual(info.network,[])
  info.preflightPassed=true
 }catch(error){info.failure=String(error);await writeFile(join(out,'preflight.json'),JSON.stringify(info,null,2));throw error}
 finally{await probe.close()}
 await writeFile(join(out,'preflight.json'),JSON.stringify(info,null,2))
 const browser=await launch({...options,args:patched})
 const close=browser.close.bind(browser)
 assert.equal(browser.version(),expected,'strict route actual version')
 browser.close=async(...values)=>{
  try{const final=await device(browser);console.log('Diagnostic final renderer',JSON.stringify(final));await writeFile(join(out,'renderer-final.json'),JSON.stringify({chrome:browser.version(),...final},null,2));assert.match(final.renderer??'',expectedRenderer,'backend retained through actual strict route')}
  finally{await close(...values)}
 }
 return browser
}
