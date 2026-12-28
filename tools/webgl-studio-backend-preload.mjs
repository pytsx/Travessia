// Isolated diagnostic preload: execute the exact existing native scripts,
// changing only the explicitly requested supported ANGLE backend.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright-core')
const backend=process.env.WEBGL_DIAGNOSTIC_BACKEND
assert.ok(['swiftshader','warp'].includes(backend),'diagnostic backend required')
const launch=chromium.launch.bind(chromium)
chromium.launch=async options=>{
 const args=options.args??[]
 assert.equal(args.filter(x=>x==='--use-angle=swiftshader').length,1,'exact existing launch contract required')
 assert.equal(args.filter(x=>x==='--enable-unsafe-swiftshader').length,1)
 const patched=backend==='warp'?args.filter(x=>x!=='--enable-unsafe-swiftshader').map(x=>x==='--use-angle=swiftshader'?'--use-angle=d3d11-warp':x):args
 const browser=await launch({...options,args:patched})
 const close=browser.close.bind(browser)
 async function receipt(phase){
  const session=await browser.newBrowserCDPSession()
  try{const {gpu}=await session.send('SystemInfo.getInfo'),aux=gpu.auxAttributes??{}
   const info={backend,phase,chrome:browser.version(),renderer:aux.glRenderer,implementation:aux.glImplementationParts,displayType:aux.displayType,webgl:gpu.featureStatus?.webgl}
   console.log('Diagnostic actual graphics backend',JSON.stringify(info))
   assert.match(info.renderer??'',backend==='warp'?/Microsoft Basic Render|WARP/i:/SwiftShader/i,'requested backend must be real')
  }finally{await session.detach()}
 }
 try{await receipt('opened')}catch(e){await close();throw e}
 browser.close=async (...a)=>{try{await receipt('finished')}finally{await close(...a)}}
 return browser
}
