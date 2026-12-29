// Independent diagnostic only: no changes to the product or test fixtures.
// Native probe is a separate browser process; product commands and launch
// flags are unmodified. Observe only browser version and CDP renderer receipt.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join,resolve,basename} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'

const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright-core')
const expected=process.env.GL_DIAGNOSTIC_EXPECTED,out=process.env.GL_DIAGNOSTIC_WITNESS
assert.ok(['159.0.8154.59','141.0.7390.37'].includes(expected),'explicit version required')
assert.ok(out,'explicit witness directory required')
const executable=resolve(process.env.CHROME_BIN)
const launch=chromium.launch.bind(chromium)
const expectedRenderer=/SwiftShader/i
await mkdir(out,{recursive:true})
async function device(browser){
 const cdp=await browser.newBrowserCDPSession()
 try{const {gpu}=await cdp.send('SystemInfo.getInfo'),a=gpu.auxAttributes??{}
  return {renderer:a.glRenderer,implementation:a.glImplementationParts,displayType:a.displayType,webgl:gpu.featureStatus?.webgl}
 }finally{await cdp.detach()}
}
function verify(info){
 assert.equal(info.chrome,expected,'exact diagnostic version')
 assert.match(info.device.renderer??'',expectedRenderer,'actual native SwiftShader (no fallback)')
 assert.match(info.device.implementation??'',/angle=swiftshader/,'actual backend')
}
if(process.argv.includes('--probe')){
 const browser=await launch({executablePath:executable,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
 const info={chrome:browser.version(),errors:[],network:[]}
 try{
  const page=await browser.newPage({offline:true})
  try{
   page.on('pageerror',error=>info.errors.push(error.message))
   page.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(msg.text()))info.errors.push(msg.text())})
   page.on('request',r=>{if(/^https?:/.test(r.url()))info.network.push(r.url())})
   info.native=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=16;document.body.append(canvas)
    const gl=canvas.getContext('webgl2',{antialias:true});if(!gl)return {context:false}
    const aa=gl.getContextAttributes().antialias,samples=gl.getParameter(gl.SAMPLES),float=!!gl.getExtension('EXT_color_buffer_float')
    const texture=gl.createTexture(),fbo=gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D,texture);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA16F,2,2)
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
    const complete=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
    const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
    const v=compile(gl.VERTEX_SHADER,'#version 300 es\nvoid main(){vec2 p[3]=vec2[3](vec2(-1,-1),vec2(3,-1),vec2(-1,3));gl_Position=vec4(p[gl_VertexID],0,1);}')
    const f=compile(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float; out vec4 color; void main(){color=vec4(2.0,0.25,0.125,1.0);}')
    const program=gl.createProgram();gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
    gl.bindVertexArray(gl.createVertexArray());gl.useProgram(program);gl.viewport(0,0,2,2);gl.drawArrays(gl.TRIANGLES,0,3)
    const pixel=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,pixel)
    // Sample error only in this isolated probe, never in any product context.
    return {context:true,aa,samples,float,complete,pixel:[...pixel],error:gl.getError(),noError:gl.NO_ERROR}
   })
   info.device=await device(browser)
  }finally{await page.close()}
  verify(info)
  assert.ok(info.native.context&&info.native.aa&&info.native.samples>0&&info.native.float&&info.native.complete)
  assert.equal(info.native.samples,4,'match historical actual AA4 capability')
  assert.deepEqual(info.native.pixel,[2,.25,.125,1]);assert.equal(info.native.error,info.native.noError)
  assert.deepEqual(info.errors,[]);assert.deepEqual(info.network,[])
  info.preflightPassed=true
 }catch(error){info.failure=String(error);throw error}
 finally{try{console.log('Diagnostic native capability',JSON.stringify(info));await writeFile(join(out,'preflight.json'),JSON.stringify(info,null,2))}finally{await browser.close()}}
}else{
 let serial=0
 chromium.launch=async options=>{
  assert.equal(resolve(options.executablePath??''),executable,'original fixture uses verified pinned executable')
  const args=options.args??[]
  assert.equal(args.filter(a=>a==='--use-angle=swiftshader').length,1,'existing backend flags unchanged')
  assert.equal(args.filter(a=>a==='--enable-unsafe-swiftshader').length,1)
  const browser=await launch(options) // precisely original options; no mutation
  const close=browser.close.bind(browser),id=++serial,script=basename(process.argv[1]??'native')
  try{assert.equal(browser.version(),expected)}catch(error){await close();throw error}
  browser.close=async(...values)=>{
   let info={script,id,chrome:browser.version()}
   try{
    info.device=await device(browser)
    verify(info)
   }catch(error){info.failure=String(error);throw error}
   finally{try{console.log('Diagnostic actual route renderer',JSON.stringify(info));await writeFile(join(out,script+'-'+id+'.json'),JSON.stringify(info,null,2))}finally{await close(...values)}}
  }
  return browser
 }
}
