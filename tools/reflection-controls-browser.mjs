import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const out=resolve(process.argv[2]??'dist/reflection-controls')
mkdirSync(out,{recursive:true})
const fixture=resolve(out,'control.html')
const bundle=await build({entryPoints:['tests/reflection-budget.fixture.js'],bundle:true,write:false,format:'iife',globalName:'fixture'})
writeFileSync(fixture,'<canvas></canvas>')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const page=await browser.newPage({viewport:{width:320,height:180},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.goto(pathToFileURL(fixture).href+'?profile=1&gpuPasses=1&drawCategories=1')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const {copy,...e}=await page.evaluate(()=>fixture.controls())
  const captures=row=>row.calls.filter(d=>d.name==='Water reflection')
  writeFileSync(resolve(out,'controls.json'),JSON.stringify(e,null,2))
  writeFileSync(resolve(out,'outside.png'),Buffer.from(copy.split(',')[1],'base64'))
  assert.deepEqual(errors,[])
  assert.ok(e.outside&&e.reflectedRed>20&&e.unchanged)
  for(const key of ['dry','distant','retained','survivor','absent'])assert.equal(captures(e[key]).length,0,key)
  assert.equal(captures(e.shared).length,1)
  assert.equal(e.shared.events.reflexos.shared,1)
  assert.equal(e.shared.events.reflexos.pixels,320*180)
  assert.equal(captures(e.distinct).length,2)
  assert.equal(captures(e.capped).length,1)
  assert.equal(e.changed,0)
  assert.equal(e.invalidated,0)
  assert.equal(captures(e.returned).length,1)
  assert.ok(e.removed)
  assert.deepEqual(e.lifetime.before,e.lifetime.after)
  assert.ok(e.drawSubmissions.sampledFrames>0)
  assert.ok(e.controls.filter(x=>x.variable==='visibility'&&x.condition).every(x=>captures(x)[0].triangles<
    captures(e.controls.find(x=>x.variable==='visibility'&&!x.condition))[0].triangles))
  console.log('WebGL HDR controls OK',e.reflectedRed,e.lifetime)
}finally{await browser.close()}
