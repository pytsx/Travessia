import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const out=resolve(process.env.VOXEL_PBR_TRANSITION_PROOF_DIR||'/dev/shm/voxel-pbr-sdf-transition-proof');mkdirSync(out,{recursive:true})
const bundle=await build({entryPoints:['tests/voxel-pbr-sdf-transition.fixture.js'],bundle:true,format:'iife',globalName:'fixture',write:false,loader:{'.gz':'binary','.webp':'dataurl'}})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
 const page=await browser.newPage({viewport:{width:800,height:540},deviceScaleFactor:1,offline:true}),errors=[],requests=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
 const local=join(out,'fixture.html');writeFileSync(local,'<!doctype html><html><body></body></html>');await page.goto(pathToFileURL(local).href);await page.addScriptTag({content:bundle.outputFiles[0].text});const result=await page.evaluate(()=>fixture.probe())
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);assert.equal(result.edit.status,'committed');assert.equal(result.edit.revision,1);assert.ok(result.route.grounded);assert.equal(result.transition.extraTextures,0)
 const frames={};for(const [name,f] of Object.entries(result.frames)){frames[name]={sha256:f.sha256,size:f.size};assert.match(f.png,/^data:image\/png;base64,/);writeFileSync(join(out,name+'.png'),Buffer.from(f.png.split(',')[1],'base64'))}
 assert.equal(frames.baseline.sha256,frames.rollback.sha256);assert.equal(frames.baseline.sha256,frames['final-rollback'].sha256);assert.notEqual(frames.baseline.sha256,frames.blended.sha256)
 assert.equal(result.draws.baseline.calls,result.draws.blended.calls);assert.equal(result.draws.baseline.triangles,result.draws.blended.triangles)
 const report={...result,frames,errors,requests};writeFileSync(join(out,'receipt.json'),JSON.stringify(report,null,2));console.log('Native SDF PBR material transition comparison',JSON.stringify({...report,geometry:undefined}))
}finally{await browser.close()}
