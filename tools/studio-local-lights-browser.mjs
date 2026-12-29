// Production Studio and independent exported HTML; no test hooks, GL state
// mutation or fake lighting. Screenshot analysis reads ordinary PNG bytes
// through an offscreen 2D image decoder, never the native WebGL framebuffer.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {blank} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {makeGLB,document as triangle} from '../tests/fixtures/studio-glb.mjs'
const out=resolve(process.env.STUDIO_LIGHT_OUTPUT??'dist/studio-local-light-proof');await mkdir(out,{recursive:true})
const tmp=await mkdtemp(join(tmpdir(),'studio-light-proof-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[],results=[]
async function open(path){const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:860}});p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(path)).href);return p}
async function load(p,doc){await p.setInputFiles('#lab-file',{name:'light.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function download(p,id){return (await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]}
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
async function value(p,key,n){const input=p.locator('#lab-light-'+key);await input.fill(String(n));await input.press('Tab');assert.equal(Number(await input.inputValue()),n)}
async function capture(p,name){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));return p.locator('#lab-canvas').screenshot({path:join(out,name+'.png')})}
async function compare(p,a,b,label,{direct=true}={}){
 const metrics=await p.evaluate(async ([a,b])=>{
  async function decode(base){const bytes=Uint8Array.from(atob(base),s=>s.charCodeAt(0)),im=await createImageBitmap(new Blob([bytes],{type:'image/png'})),c=new OffscreenCanvas(im.width,im.height),ctx=c.getContext('2d');ctx.drawImage(im,0,0);const result={w:im.width,h:im.height,pixels:ctx.getImageData(0,0,im.width,im.height).data};im.close();return result}
  const x=await decode(a),y=await decode(b);if(x.w!==y.w||x.h!==y.h)throw Error('Capture dimensions differ')
  const lum=(p,i)=>.2126*p[i]+.7152*p[i+1]+.0722*p[i+2],roi={n:0,sum:0,lit:0},far={n:0,abs:0}
  for(let j=0;j<x.h;j++)for(let k=0;k<x.w;k++){const i=4*(j*x.w+k),d=lum(y.pixels,i)-lum(x.pixels,i);if(k>x.w*.2&&k<x.w*.8&&j>x.h*.24&&j<x.h*.85){roi.n++;roi.sum+=d;if(d>3)roi.lit++}if(j<x.h*.08&&k>x.w*.2&&k<x.w*.8){far.n++;far.abs+=Math.abs(d)}}
  return {width:x.w,height:x.h,nearMean:roi.sum/roi.n,litFraction:roi.lit/roi.n,farMeanAbs:far.abs/far.n}
 },[Buffer.from(a).toString('base64'),Buffer.from(b).toString('base64')]);results.push({label,...metrics});console.log(label,metrics)
 assert.ok(metrics.nearMean>.15&&metrics.litFraction>.003,`${label}: actual near receiver must brighten`);if(direct)assert.ok(metrics.farMeanAbs<2,`${label}: direct source must not relight sky`);return metrics
}
async function panel(p){await p.click('#ws-world');if(!await p.locator('#lab-light-add-point').isVisible())await p.getByText('Luzes locais',{exact:true}).click()}
async function captureOffline(path,name){const p=await open(path);await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();const doc=await p.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent));const png=await capture(p,name);return {p,doc,png}}
try{
 const mesh=triangle();mesh.materials=[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.8,.72,.62,1],metallicFactor:0,roughnessFactor:.8}}];mesh.meshes[0].primitives[0].material=0;const asset=Buffer.from(makeGLB(mesh)).toString('base64')
 const source={...blank(),models:{'glb-1':asset},environment:{...environmentDefaults,mode:'outdoor',hour:2,weather:'clear',ground:0x657949},entities:[{id:1,kind:'block',x:0,y:0,z:0,yaw:0,scale:2,solid:true},{id:2,kind:'glb',asset:'glb-1',x:-2,y:0,z:1,yaw:0,scale:1,solid:false}]}
 const p=await open(process.env.STUDIO_LIGHT_TARGET??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');console.log('author: load outdoor');await load(p,source);await panel(p);const legacy=await save(p);assert.equal(legacy.localLights,undefined);assert.equal(Object.values(legacy.models)[0],asset)
 await p.click('#lab-light-add-point');await p.selectOption('#lab-light-anchor','2');await value(p,'position-y',1.5);await value(p,'range',6);await value(p,'intensity',0)
 const baseline=await capture(p,'01-direct-off');await value(p,'intensity',35);const point=await capture(p,'02-direct-point');await compare(p,baseline,point,'point direct')
 await value(p,'intensity',51).then(()=>assert.fail('invalid light accepted')).catch(e=>{if(e.message.includes('invalid light accepted'))throw e});assert.match(await p.textContent('#lab-light-error'),/local light/i);assert.equal(await p.inputValue('#lab-light-intensity'),'35')
 await value(p,'intensity',0);await p.click('#lab-light-add-spot');await value(p,'position-x',2);await value(p,'position-z',2);await value(p,'position-y',4);await value(p,'spot-pitch',-90);await value(p,'spot-halfAngle',45);await value(p,'range',6);await value(p,'intensity',0)
 const spotOff=await capture(p,'03-spot-off');await value(p,'intensity',35);const spot=await capture(p,'04-direct-spot');await compare(p,spotOff,spot,'spot direct')
 await p.click('#lab-light-remove');await p.click('#lab-undo');assert.equal((await save(p)).localLights.lights.length,2);await p.selectOption('#lab-light-select','light-1');await value(p,'intensity',35)
 const authored=await save(p);assert.deepEqual(authored.entities,legacy.entities);assert.equal(authored.localLights.lights[0].anchor,'2');await load(p,authored);const reopened=await save(p);const beforeId=authored.entities[1].asset,afterId=reopened.entities[1].asset;assert.notEqual(afterId,beforeId);assert.equal(reopened.entities[1].id,authored.entities[1].id);assert.equal(reopened.models[afterId],authored.models[beforeId]);const expected=structuredClone(authored);expected.entities[1].asset=afterId;expected.models={[afterId]:authored.models[beforeId]};assert.deepEqual(reopened,expected);await panel(p)
 const hdr=await p.locator('#lab-env-hdr').isVisible();if(!hdr)await p.getByText('Ambiente e iluminação',{exact:true}).click();await p.check('#lab-env-hdr');await p.selectOption('#lab-light-select','light-1');await value(p,'intensity',0);await p.selectOption('#lab-light-select','light-2');await value(p,'intensity',0)
 const hdrOff=await capture(p,'05-hdr-off-lights');await value(p,'intensity',35);await p.selectOption('#lab-light-select','light-1');await value(p,'intensity',35);const hdrOn=await capture(p,'06-hdr-on-lights');await compare(p,hdrOff,hdrOn,'HDR direct lights',{direct:false});await p.uncheck('#lab-env-hdr')
 const onDoc=await save(p);assert.deepEqual(onDoc.localLights,authored.localLights);const on=join(tmp,'on.html');await (await download(p,'#lab-publish')).saveAs(on)
 await value(p,'intensity',0);await p.selectOption('#lab-light-select','light-2');await value(p,'intensity',0);const offDoc=await save(p),off=join(tmp,'off.html');await (await download(p,'#lab-publish')).saveAs(off);await p.close()
 console.log('offline: actual independently exported scenes');const a=await captureOffline(off,'07-offline-off'),b=await captureOffline(on,'08-offline-on');assert.deepEqual(a.doc,offDoc);assert.deepEqual(b.doc,onDoc);await compare(b.p,a.png,b.png,'offline direct');await a.p.close();await b.p.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
}finally{await writeFile(join(out,'report.json'),JSON.stringify({results,errors,network},null,2));await browser.close();await rm(tmp,{recursive:true,force:true})}
