import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const out=resolve('recording');await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const entries=[],errors=[],network=[],states=[]
try{
 const p=await browser.newPage({offline:true,viewport:{width:1280,height:720},deviceScaleFactor:1});p.setDefaultTimeout(65000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.goto(pathToFileURL(resolve('dist/Travessia-Refugio.html')).href,{waitUntil:'domcontentloaded'});await p.waitForFunction(()=>!!window.composedLab)
 // Compare the actual same native camera, clock, scene, water and geometry.
 async function frame(t,duration,filename){
  const state=await p.evaluate(t=>window.composedLab.render(t),t)
  assert.equal(state.error,0);assert.equal(state.hdr,true);assert.equal(state.mirror,1);assert.equal(state.colliders,96)
  assert.equal(state.stats.materials,7);assert.equal(state.stats.bytes,7340004)
  assert.ok(state.walk.grounded&&state.walk.z>-4.55)
  const file=join(out,filename??String(entries.length).padStart(4,'0')+'.jpg')
  await p.screenshot({path:file,type:'jpeg',quality:94})
  entries.push({file,duration});states.push(state)
  return state
 }
 await p.getByRole('button',{name:'Base',exact:true}).click()
 const a=await frame(22,3,'base.jpg')
 await p.getByRole('button',{name:'PBR',exact:true}).click()
 const b=await frame(22,3,'pbr.jpg')
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.walk,b.walk);assert.equal(a.t,b.t)
 await frame(0,2,'hero.jpg')
 // Samples of the actual native orbit, not 2D-generated movement.
 for(let i=1;i<=160;i++){
  await frame(i/160*22,.1)
  if(i%40===0)console.log('native orbit',i,'/160')
 }
 for(let i=1;i<=30;i++)await frame(22+i/10,.1)
 const result=await p.evaluate(()=>window.composedLab.close());assert.deepEqual(result,{materials:0,textures:0,bytes:0,budgetBytes:16777216})
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(join(out,'frames.txt'),entries.map(e=>"file '"+e.file+"'\nduration "+e.duration+"\n").join('')+"file '"+entries.at(-1).file+"'\n")
 await writeFile(join(out,'proof.json'),JSON.stringify({entries,states,errors,network,release:result},null,2))
 console.log('Native integrated lab PASS',entries.length,a,b,result)
}finally{await browser.close()}
