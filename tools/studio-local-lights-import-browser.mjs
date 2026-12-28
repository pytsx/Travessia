// Actual production Studio world import and undo; no test hooks, GL state
// manipulation, renderer replacement or synthetic playback.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {blank} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
const out=resolve(process.env.STUDIO_LIGHT_IMPORT_OUTPUT??'dist/studio-light-import-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[],results=[]
const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:860}})
p.setDefaultTimeout(45000)
p.on('pageerror',e=>errors.push(e.message))
p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
async function load(doc){
 await p.setInputFiles('#lab-file',{name:'scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await p.getByText('Mundo carregado.',{exact:true}).waitFor()
}
async function save(){const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
async function panel(){await p.click('#ws-world');if(!await p.locator('#lab-light-add-point').isVisible())await p.getByText('Luzes locais',{exact:true}).click()}
const count=()=>p.locator('#lab-light-select option').count()
async function capture(name){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));return p.locator('#lab-canvas').screenshot({path:join(out,name+'.png')})}
async function delta(a,b){
 return p.evaluate(async ([a,b])=>{
  const decode=async s=>{const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0)),im=await createImageBitmap(new Blob([bytes],{type:'image/png'})),cv=new OffscreenCanvas(im.width,im.height),ctx=cv.getContext('2d');ctx.drawImage(im,0,0);const data=ctx.getImageData(0,0,im.width,im.height).data,w=im.width,h=im.height;im.close();return {data,w,h}}
  const x=await decode(a),y=await decode(b);if(x.w!==y.w||x.h!==y.h)throw Error('Capture dimensions differ')
  let abs=0,signed=0,n=0,notice=0
  for(let j=Math.floor(x.h*.22);j<Math.ceil(x.h*.85);j++)for(let k=Math.floor(x.w*.2);k<Math.ceil(x.w*.8);k++){
   const i=4*(j*x.w+k),v=.2126*(y.data[i]-x.data[i])+.7152*(y.data[i+1]-x.data[i+1])+.0722*(y.data[i+2]-x.data[i+2]);abs+=Math.abs(v);signed+=v;if(v>3)notice++;n++
  }
  return {width:x.w,height:x.h,nearMean:signed/n,nearMeanAbs:abs/n,litFraction:notice/n}
 },[a.toString('base64'),b.toString('base64')])
}
const block={id:1,kind:'block',x:0,y:0,z:0,yaw:0,scale:2,solid:true}
const anchor={id:2,kind:'block',x:-2,y:0,z:1,yaw:0,scale:1,solid:false}
const legacy={...blank(),models:{},environment:{...environmentDefaults,mode:'outdoor',hour:2,weather:'clear',ground:0x657949},entities:[block]}
const point={id:'light-1',kind:'point',color:0xffad52,intensity:35,range:6,position:{x:-2,y:1.5,z:1}}
try{
 await p.goto(pathToFileURL(resolve(process.env.STUDIO_LIGHT_TARGET??'dist/studio.html')).href);await p.waitForSelector('#ws:not([inert])')
 await load(legacy);await panel();assert.deepEqual(await save(),legacy);assert.equal(await count(),0)
 const darkLegacy=await capture('01-legacy-reference')
 for(const kind of ['free','anchored']){
  const source={...structuredClone(legacy),entities:kind==='anchored'?[block,anchor]:[block]}
  await load(source);await panel();assert.deepEqual(await save(),source);assert.equal(await count(),0)
  const before=await capture(kind+'-reference')
  const light=kind==='anchored'?{...point,position:{x:0,y:1.5,z:0},anchor:'2'}:point
  const lit={...source,localLights:{version:1,lights:[light]}}
  await load(lit);await panel();assert.deepEqual(await save(),lit);assert.equal(await count(),1)
  const on=await capture(kind+'-lit'),positive=await delta(before,on)
  assert.ok(positive.nearMean>.15&&positive.litFraction>.003,JSON.stringify(positive))
  // Import is a document replacement, not an overlay on a previous recipe.
  // Anchored import removes entity #2 entirely. Legacy lights must remain absent.
  await load(legacy);await panel();assert.deepEqual(await save(),legacy);assert.equal(await count(),0)
  const cleared=await capture(kind+'-cleared'),off=await delta(darkLegacy,cleared)
  assert.ok(off.nearMeanAbs<.15,JSON.stringify(off))
  await p.click('#lab-undo');await panel();assert.deepEqual(await save(),lit);assert.equal(await count(),1)
  const restored=await capture(kind+'-undo'),undo=await delta(on,restored)
  assert.ok(undo.nearMeanAbs<.15,JSON.stringify(undo))
  await load(legacy);await panel();assert.deepEqual(await save(),legacy);assert.equal(await count(),0)
  const reopened=await capture(kind+'-reopen'),again=await delta(darkLegacy,reopened)
  assert.ok(again.nearMeanAbs<.15,JSON.stringify(again))
  results.push({kind,positive,off,undo,again});console.log('Native light import/undo',JSON.stringify(results.at(-1)))
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
}finally{await writeFile(join(out,'report.json'),JSON.stringify({results,errors,network},null,2));await browser.close()}
