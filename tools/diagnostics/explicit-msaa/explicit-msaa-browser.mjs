// Diagnostic only. No game/Studio source or required workflow changes.
// Run only after explicit authorization on the affected Windows runner.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {writeFile,mkdir} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
const root=dirname(fileURLToPath(import.meta.url)),out=resolve(process.env.MSAA_PROOF??'dist/explicit-msaa-diagnostic')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const report={browser:browser.version(),cases:[],failures:[],comparisons:[]}
try{
 const cdp=await browser.newBrowserCDPSession()
 const {gpu}=await cdp.send('SystemInfo.getInfo')
 report.backend={devices:gpu.devices,renderer:gpu.auxAttributes?.glRenderer,featureStatus:gpu.featureStatus}
 await cdp.detach()
 assert.equal(report.browser,'159.0.8154.112','diagnostic must run exact approved Chrome for Testing patch')
 assert.match(report.backend.renderer??'',/SwiftShader/i,'actual native ANGLE SwiftShader backend required')
}catch(error){report.failures.push({label:'backend',error:String(error)});await writeFile(resolve(out,'receipt.json'),JSON.stringify(report,null,2));await browser.close();throw error}
const hash=a=>createHash('sha256').update(a).digest('hex')
const rows=new Map()
// Strict PNG decoder for the actual Playwright screenshot's standard 8-bit
// RGB/RGBA noninterlaced output. Unknown format fails; no screenshot bypass.
function pngPixels(buffer){
 assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 let w,h,channels,idat=[]
 for(let at=8;at+12<=buffer.length;){const n=buffer.readUInt32BE(at),type=buffer.toString('ascii',at+4,at+8),data=buffer.subarray(at+8,at+8+n);assert.equal(data.length,n);at+=12+n
  if(type==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);assert.equal(data[8],8);assert.ok([2,6].includes(data[9]));assert.equal(data[12],0);channels=data[9]===2?3:4}
  if(type==='IDAT')idat.push(data);if(type==='IEND')break
 }
 assert.ok(w>0&&h>0&&channels);const line=w*channels,bytes=inflateSync(Buffer.concat(idat)),out=Buffer.alloc(line*h);assert.equal(bytes.length,(line+1)*h)
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c}
 for(let y=0;y<h;y++){const filter=bytes[y*(line+1)];assert.ok(filter<=4);for(let x=0;x<line;x++){const a=x>=channels?out[y*line+x-channels]:0,b=y?out[(y-1)*line+x]:0,c=y&&x>=channels?out[(y-1)*line+x-channels]:0;out[y*line+x]=(bytes[y*(line+1)+1+x]+[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter])&255}}
 const rgba=Buffer.alloc(w*h*4);let colorful=0
 for(let i=0;i<w*h;i++){const [r,g,b]=out.subarray(i*channels,i*channels+3);rgba.set([r,g,b,channels===4?out[i*channels+3]:255],i*4);colorful+=Number(Math.max(r,g,b)-Math.min(r,g,b)>20)}
 assert.ok(colorful>w*h*.03,'compositor screenshot has no rendered colored geometry')
 return {w,h,rgba,colorful,partialAlpha:0}
}

function compare(a,b,label){
 assert.equal(a.w,b.w);assert.equal(a.h,b.h)
 const x=a.rgba,y=b.rgba;let changed=0,abs=0,max=0,edgeChanged=0,interiorChanged=0
 // Classify nonuniform 3x3 neighborhoods as edges; compare full RGBA,
 // including translucent areas. Not a subjective image-quality oracle.
 for(let i=0;i<x.length;i+=4){
  const pix=i/4,xx=pix%a.w,yy=Math.floor(pix/a.w),adj=[]
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(xx+dx>=0&&xx+dx<a.w&&yy+dy>=0&&yy+dy<a.h)adj.push(4*(xx+dx+(yy+dy)*a.w))
  const edge=adj.some(j=>[0,1,2,3].some(k=>x[j+k]!==x[i+k]||y[j+k]!==y[i+k]))
  let different=false
  for(let k=0;k<4;k++){const d=Math.abs(x[i+k]-y[i+k]);abs+=d;max=Math.max(max,d);different||=d>0}
  if(different){changed++;if(edge)edgeChanged++;else interiorChanged++}
 }
 return {label,changed,edgeChanged,interiorChanged,meanAbsolute:abs/x.length,max,alphaCoverage:[a.partialAlpha,b.partialAlpha],exact:changed===0}
}
try{
 // ABBA per visual condition on fresh isolated contexts; no blind retries.
 for(const alpha of [false,true])for(const hdr of [false,true]){
  for(const [index,mode] of ['default','explicit','explicit','default'].entries()){
   const label=`alpha${+alpha}-hdr${+hdr}-${index}-${mode}`,page=await browser.newPage({offline:true,viewport:{width:450,height:300}})
   page.setDefaultTimeout(30000)
   const native=[],js=[],requests=[],caseResult={label,mode,alpha,hdr,native,js,requests,frames:[]};report.cases.push(caseResult)
   page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL|glBlitFramebuffer/.test(m.text()))native.push(m.text())})
   page.on('pageerror',e=>js.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
   try{
    const url=new URL(pathToFileURL(resolve(root,'explicit-msaa.html')));url.searchParams.set('mode',mode);url.searchParams.set('alpha',+alpha);url.searchParams.set('hdr',+hdr)
    await page.goto(url.href);await page.waitForFunction(()=>!!window.proof||document.readyState==='complete')
    caseResult.info=await page.evaluate(()=>window.proof?.info)
    assert.ok(caseResult.info,'native diagnostic context unavailable')
    assert.equal(caseResult.info.attrs.antialias,mode==='default')
    assert.equal(caseResult.info.defaultSamples,mode==='default'?4:0)
    for(const phase of ['stable','resize','hide-show']){
      if(phase==='resize')await page.evaluate(()=>proof.resize(336,208))
      if(phase==='hide-show'){await page.evaluate(async()=>{proof.hidden(true);await new Promise(requestAnimationFrame);if(document.querySelector('canvas').getBoundingClientRect().width!==0)throw Error('Hidden surface still has layout');proof.hidden(false);await new Promise(requestAnimationFrame);if(document.querySelector('canvas').getBoundingClientRect().width===0)throw Error('Surface still hidden')})}
      // Same sustained real frame cadence per arm: 24 observations at
      // 150ms intervals (>3s), no synthetic extra geometry or state changes.
      // Important: default native compositor receives the same repeated draws.
      const sustained=await page.evaluate(async()=>{
       const start=performance.now(),times=[],wall=[]
       for(let i=0;i<24;i++){
        const due=start+i*150
        do{await new Promise(requestAnimationFrame)}while(performance.now()<due)
        const f=proof.draw();times.push(performance.now()-start);wall.push(f.wallMs)
       }
       return {times,wall,elapsed:performance.now()-start,errors:[...proof.errors]}
      })
      assert.equal(sustained.times.length,24);assert.ok(sustained.elapsed>=3300)
      const read=await page.evaluate(()=>proof.draw())
      assert.equal(read.explicitSamples,mode==='explicit'?4:null)
      const frame={phase,sustained,width:read.w,height:read.h,wallMs:read.wallMs,partialAlpha:read.partialAlpha,rgbaHash:hash(Buffer.from(read.rgba)),errors:read.errors}
      caseResult.frames.push(frame)
      await writeFile(resolve(out,label+'-'+phase+'.rgba'),Buffer.from(read.rgba))
      await writeFile(resolve(out,'receipt.json'),JSON.stringify(report,null,2))
      const image=await page.locator('#surface').screenshot({path:resolve(out,label+'-'+phase+'.png')})
      const screen=pngPixels(image);const key=`alpha${+alpha}-hdr${+hdr}-${phase}`;if(!rows.has(key))rows.set(key,[]);rows.get(key).push({label,mode,...read,screen})
      frame.screenshotHash=hash(image);frame.compositorColoredPixels=screen.colorful

    }
    const final=await page.evaluate(()=>{proof.close();return {errors:proof.errors,events:proof.events}})
    caseResult.final=final
    assert.deepEqual(native,[]);assert.deepEqual(js,[]);assert.deepEqual(requests,[]);assert.deepEqual(final.errors,[]);assert.deepEqual(final.events,[])
   }catch(error){caseResult.failure=String(error);report.failures.push({label,error:String(error)})}
   finally{await page.close();await writeFile(resolve(out,'receipt.json'),JSON.stringify(report,null,2))}
  }
 }
 for(const [key,items] of rows){
  const baseline=items.filter(x=>x.mode==='default'),explicit=items.filter(x=>x.mode==='explicit')
  if(baseline.length!==2||explicit.length!==2){report.failures.push({label:key,error:'incomplete comparison'});continue}
  for(const other of [baseline[1],...explicit]){report.comparisons.push(compare(baseline[0],other,key+' raw '+other.label));report.comparisons.push(compare(baseline[0].screen,other.screen,key+' compositor '+other.label))}
 }
 // Equivalent raw sample: exact pixel comparison is the strict initial
 // visual gate. If not exact, characterize difference instead of claiming
 // equivalent; retain all images/errors. No production test modified.
 if(report.comparisons.some(x=>!x.exact))report.failures.push({label:'visual',error:'raw or actual compositor RGBA differs; equivalence not established'})
 const raw=x=>x.native.some(s=>/glBlitFramebuffer.*feedback loop/i.test(s)),base=report.cases.filter(x=>x.mode==='default'),candidate=report.cases.filter(x=>x.mode==='explicit')
 const complete=report.comparisons.length===72&&report.comparisons.every(x=>x.exact)
 report.classification={baselineRawCases:base.filter(raw).map(x=>x.label),explicitRawCases:candidate.filter(raw).map(x=>x.label),exactCompletePixelComparisons:complete,
  conclusion:base.some(raw)&&!candidate.some(raw)&&candidate.every(x=>!x.failure)&&complete?'candidate-clean-baseline-raw-signal-only':!base.some(raw)&&!candidate.some(raw)?'inconclusive-no-raw-observed':'no-clean-mitigation-signal'}
 await writeFile(resolve(out,'receipt.json'),JSON.stringify(report,null,2))
 assert.deepEqual(report.failures,[],'diagnostic did not establish equivalent error-free result')
}finally{await browser.close()}
