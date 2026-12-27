import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage','--disable-audio-output']})
const out='dist/solar-shadow-proof'
await mkdir(out,{recursive:true})
try {
  const page=await browser.newPage({viewport:{width:1440,height:358},offline:true}),errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const bundle=await build({entryPoints:['tests/solar-shadow.fixture.js'],bundle:true,format:'iife',globalName:'fixture',write:false})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.evaluate(()=>window.study=fixture.solarShadowStudy())
  const samples=[]
  // 12 s of actual native renders at 12 Hz sampling; frame motion is
  // simulated elapsed time, not a claim of real-time software GPU FPS.
  for(let i=0;i<=144;i++){
    const data=await page.evaluate(t=>study.frame(t),i/12)
    samples.push(data.result)
    await writeFile(`${out}/frame-${String(i).padStart(3,'0')}.png`,
      Buffer.from(data.png.split(',')[1],'base64'))
    assert.deepEqual(data.result[1].solar,data.result[2].solar,'slow clocks must share identical actual solar direction')
    if(i%36===0)console.log('native frame',i,data.result.map(x=>[x.id,x.bakes,x.step]))
  }
  const summary=Object.fromEntries(['old','slow','smooth'].map((id,i)=>{
    const rows=samples.map(s=>s[i]),steps=rows.filter(r=>r.step>0).map(r=>r.step)
    const captureFrames=rows.filter(r=>r.changed&&r.t>0)
    return [id,{bakes:rows.at(-1).bakes,maxStep:Math.max(...steps),maxTipError:Math.max(...rows.map(r=>r.tipError)),
      maxRasterMae:Math.max(...captureFrames.map(r=>r.raster.mae)),
      maxStrongPixels:Math.max(...captureFrames.map(r=>r.raster.strong))}]
  }))
  assert.ok(summary.smooth.bakes>summary.slow.bakes)
  assert.ok(summary.smooth.bakes<summary.old.bakes)
  assert.ok(summary.smooth.maxStep<summary.slow.maxStep*.66)
  assert.ok(summary.smooth.maxTipError<summary.slow.maxTipError*.66)
  assert.ok(summary.slow.maxRasterMae>.2&&summary.slow.maxStrongPixels>.005,'native ROI should contain a moving shadow')
  assert.ok(summary.smooth.maxRasterMae<summary.slow.maxRasterMae*.70,'smaller actual pixel jump')
  assert.ok(summary.smooth.maxStrongPixels<summary.slow.maxStrongPixels*.70,'fewer abrupt native edge pixels')
  await page.evaluate(()=>study.dispose())
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(out+'/report.json',JSON.stringify({summary,samples,errors,network},null,2))
  console.log('Native solar shadow cadence PASS',JSON.stringify(summary))
}finally{await browser.close()}
