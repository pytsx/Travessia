// Driver isolation ONLY: native WebGL2 default framebuffer, no Three.js,
// no application code, no framebuffer creation or JS blit/readback.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright-core')
const out=process.env.WEBGL_DIAGNOSTIC_OUT??'dist/webgl-resize-order-diagnostic'
const flags=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:flags})
const results=[];let failed=false,initialSample
const modes=['stable','redundant','axis','frame']
const cases=[false,true].flatMap(capture=>[true,false].flatMap(alpha=>modes.map(mode=>({alpha,preserve:false,capture,mode}))))
const html=`<!doctype html><meta charset=utf-8><style>body{margin:0;background:#23323a;color:white;font:16px sans-serif}#canvas{display:block;width:634px;height:339px}#surface.wide #canvas{width:674px}#surface.hidden{display:none}</style><button id=resize>Resize</button><button id=visibility>Switch tab</button><button id=save>Save JSON</button><div id=surface><canvas id=canvas></canvas></div>`
const session=await browser.newBrowserCDPSession();const gpu=await session.send('SystemInfo.getInfo');await session.detach()
const report=()=>writeFile(join(out,'report.json'),JSON.stringify({browser:browser.version(),platform:process.platform,flags,gpu:gpu.gpu,results},null,2))
try{
 for(const spec of cases){
  const id=`${spec.mode}-alpha-${+spec.alpha}-capture-${+spec.capture}`
  const row={id,spec,console:[],cdp:[],checkpoints:[],images:[]};results.push(row)
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1120,height:760},deviceScaleFactor:1.25})
  page.setDefaultTimeout(12000)
  let phase='open'
  page.on('console',m=>{if(/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text())||m.type()==='error')row.console.push({phase,type:m.type(),message:m.text(),location:m.location()})})
  page.on('pageerror',e=>row.console.push({phase,type:'pageerror',message:e.message}))
  page.on('request',r=>{if(/^https?:/.test(r.url()))row.console.push({phase,type:'network',message:r.url()})})
  const cdp=await page.context().newCDPSession(page);await cdp.send('Log.enable')
  cdp.on('Log.entryAdded',({entry:e})=>{if(/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(e.text)||e.level==='error')row.cdp.push({phase,source:e.source,level:e.level,text:e.text,timestamp:e.timestamp,url:e.url,lineNumber:e.lineNumber})})
  try{
   await page.setContent(html)
   await page.evaluate(({alpha,preserve,mode})=>{
    const canvas=document.getElementById('canvas'),surface=document.getElementById('surface')
    const gl=canvas.getContext('webgl2',{alpha,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:preserve,depth:true,stencil:false,powerPreference:'high-performance'})
    if(!gl)throw Error('Native WebGL2 unavailable')
    let frames=0,writes=0,jsBlits=0,lost=0,active=true,pending=null;const writeTrace=[]
    canvas.addEventListener('webglcontextlost',()=>lost++)
    // Observe only; never query/drain getError and never modify FBO binding.
    const nativeBlit=gl.blitFramebuffer.bind(gl);gl.blitFramebuffer=(...args)=>{jsBlits++;return nativeBlit(...args)}
    const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
    const program=gl.createProgram(),v=shader(gl.VERTEX_SHADER,'#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}') ,f=shader(gl.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;out vec4 c;void main(){c=vec4(.85,.59,.21,1.);}')
    gl.attachShader(program,v);gl.attachShader(program,f);gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program)
    const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-.93,-.81,.91,-.6,-.21,.87]),gl.STATIC_DRAW)
    const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.enable(gl.DEPTH_TEST)
    function applySize(w,h,policy){
     if(w<=0||h<=0||(canvas.width===w&&canvas.height===h))return
     const old=[canvas.width,canvas.height],changed=[]
     if(policy==='redundant'||canvas.width!==w){canvas.width=w;writes++;changed.push('width')}
     if(policy==='redundant'||canvas.height!==h){canvas.height=h;writes++;changed.push('height')}
     gl.viewport(0,0,w,h)
     writeTrace.push({frames,old,next:[w,h],changed,at:performance.now(),policy})
    }
    const desiredSize=()=>[Math.floor(canvas.clientWidth*devicePixelRatio),Math.floor(canvas.clientHeight*devicePixelRatio)]
    function resize(){const [w,h]=desiredSize();if(w<=0||h<=0)return;if(mode==='frame')pending=[w,h];else applySize(w,h,mode)}
    // Initial allocation is identical in every arm. Only subsequent reshape policy varies.
    applySize(...desiredSize(),'redundant');new ResizeObserver(resize).observe(canvas)
    function render(){if(active){if(mode==='frame'&&pending){applySize(...pending,'frame');pending=null}gl.clearColor(.11,.18,.23,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.drawArrays(gl.TRIANGLES,0,3);frames++}requestAnimationFrame(render)}
    requestAnimationFrame(render)
    document.getElementById('resize').onclick=()=>{if(mode!=='stable')surface.classList.toggle('wide')}
    document.getElementById('visibility').onclick=()=>{active=surface.classList.contains('hidden');surface.classList.toggle('hidden')}
    document.getElementById('save').onclick=()=>{const url=URL.createObjectURL(new Blob(['{"valid":true}'],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='raw-world.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
    window.snapshot=()=>({frames,writes,writeTrace,jsBlits,lost,active,css:[canvas.clientWidth,canvas.clientHeight],backing:[canvas.width,canvas.height],drawing:[gl.drawingBufferWidth,gl.drawingBufferHeight],attributes:gl.getContextAttributes(),samples:gl.getParameter(gl.SAMPLES),readDefault:gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)===null,drawDefault:gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)===null})
   },spec)
   async function checkpoint(name){phase=name;const state=await page.evaluate(()=>snapshot());row.checkpoints.push({name,state});assert.equal(state.jsBlits,0);assert.equal(state.lost,0);assert.equal(state.attributes.antialias,true);assert.equal(state.attributes.alpha,spec.alpha);assert.equal(state.attributes.preserveDrawingBuffer,spec.preserve);assert.ok(state.samples>0);if(initialSample===undefined)initialSample=state.samples;assert.equal(state.samples,initialSample);assert.ok(state.readDefault&&state.drawDefault);assert.deepEqual(state.drawing,state.backing);if(state.active)assert.deepEqual(state.backing,state.css.map(v=>Math.floor(v*1.25)));return state}
   async function advance(n=6){const start=await page.evaluate(()=>snapshot().frames);await page.waitForFunction(({start,n})=>snapshot().frames>=start+n,{start,n})}
   async function screenshot(name){phase=name;const png=await page.locator('#canvas').screenshot({path:join(out,id+'-'+name+'.png')});row.images.push({name,sha256:createHash('sha256').update(png).digest('hex'),width:png.readUInt32BE(16),height:png.readUInt32BE(20)})}
   await advance(12);const initial=await checkpoint('initial')
   if(spec.capture)await screenshot('initial-screenshot')
   phase='splitter-resize';await page.click('#resize');await page.waitForFunction(()=>snapshot().backing[0]===Math.floor((document.getElementById('surface').classList.contains('wide')?674:634)*devicePixelRatio));await advance();const resized=await checkpoint('resized');assert.deepEqual(resized.backing,spec.mode==='stable'?initial.backing:[842,423]);assert.equal(resized.writes-initial.writes,spec.mode==='stable'?0:spec.mode==='redundant'?2:1)
   phase='splitter-restore';await page.click('#resize');await page.waitForFunction(()=>snapshot().backing[0]===Math.floor(634*devicePixelRatio));await advance();const restored=await checkpoint('restored');assert.deepEqual(restored.backing,initial.backing);assert.equal(restored.writes-initial.writes,spec.mode==='stable'?0:spec.mode==='redundant'?4:2)
   phase='hide';await page.click('#visibility');await page.waitForFunction(()=>!snapshot().active);const hidden=await checkpoint('hidden');assert.equal(hidden.frames,(await page.evaluate(()=>snapshot())).frames)
   phase='show';await page.click('#visibility');await page.waitForFunction(()=>snapshot().active);await advance();const shown=await checkpoint('shown');assert.deepEqual(shown.backing,initial.backing)
   if(spec.capture)await screenshot('shown-screenshot')
   phase='save-json';const [d]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);assert.deepEqual(JSON.parse(await readFile(await d.path(),'utf8')),{valid:true});await d.delete();await advance();const saved=await checkpoint('saved');assert.equal(saved.writes,restored.writes);assert.deepEqual(saved.backing,initial.backing)
   if(spec.capture)assert.equal(row.images[0].sha256,row.images[1].sha256,'same opaque RGB output after real resize/show')
  }catch(e){row.failure={phase,message:e.message};failed=true}
  finally{await page.close();if(row.console.length||row.cdp.length)failed=true;await report();console.log(JSON.stringify({id,failure:row.failure,console:row.console,cdp:row.cdp,checkpoints:row.checkpoints,images:row.images}))}
 }
 const hashes=results.filter(r=>r.spec.capture&&r.images.length===2).map(r=>r.images[0].sha256)
 if(hashes.length!==8||new Set(hashes).size!==1){failed=true;console.error('Opaque RGB capture differed or a capture case did not finish',{hashes})}
 console.log('Raw default-framebuffer matrix',JSON.stringify({browser:browser.version(),cases:results.length,failed}))
}finally{await report();await browser.close()}
assert.equal(failed,false,'strict native GL/JS errors or matrix assertions; see persisted report.json (all cases)')
