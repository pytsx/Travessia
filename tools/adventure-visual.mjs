// Fixed first-person frames. Reference reads the original source; candidate
// uses the exact modules and score downloaded from the production Studio.
// No editor overlays, animation clock, post-process substitution or test flags.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {adventureAssets,template} from './adventure-build.mjs'
const file=process.argv[2],out='dist/visual'
mkdirSync(out,{recursive:true})
if(!file){
 const encoded=(await adventureAssets({reference:true})).split('id="adv-code">')[1].split('</script>')[0]
 writeFileSync(out+'/reference.js',gunzipSync(Buffer.from(encoded,'base64')))
 process.exit(0)
}
const published=readFileSync(file,'utf8')
const data=published.match(/<script id="adventure-data" type="application\/json">[^<]+<\/script>/)[0]
const code=published.split('<script>(()=>{').at(-1).split(';Adventure.play()})()')[0]
assert.match(code,/var Adventure=/)
for(const kind of ['reference','document']){
 const url=out+'/'+kind+'.html'
 writeFileSync(url,'<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>'+
   (kind==='reference'?'':data)+'<script>'+(kind==='reference'?readFileSync(out+'/reference.js','utf8').replace(/<\/script/gi,'<\\/script'):code)+'</script>')
}
for(const chapter of (process.env.CHAPTERS??'0,1,7').split(',').map(Number)){
 for(const kind of ['reference','document']){
   const stem=out+'/'+chapter+'-'+kind
   const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
   try{
     const p=await browser.newPage({offline:true,viewport:{width:864,height:486}})
     const errors=[]
     p.on('pageerror',e=>errors.push(e.message))
     await p.addInitScript(()=>{
       // Freeze only the otherwise unseeded presentation stream used by Three.
       let n=167
       Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
     })
     await p.goto(pathToFileURL(out+'/'+kind+'.html').href)
     const {png,...proof}=await p.evaluate(async({chapter,seeds,settings})=>{
       const A=window.Adventure
       const save=A.fresh('Dante')
       save.seeds??=seeds
       const g=new A.Game({...save,chapter})
       await g.prepareMotion();g.prepareForestVisit()
       const canvas=document.querySelector('canvas')
       const v=new A.View(canvas,await A.atlas(),settings)
       const jobs=v.build(g,true)
       if(jobs)await A.prepare(jobs)
       g.mode='play';v.draw(.016,null)
       const png=canvas.toDataURL('image/png')
       return {png,seed:g.seed,time:g.time,camera:[...v.cam.matrixWorld.elements,v.cam.fov],width:canvas.width,height:canvas.height,health:g.p.hp,
        atmosphere:[g.climate.state.hour,g.climate.state.rain,g.climate.state.swell],
        terrain:g.field.height(g.p.x,g.p.z),material:g.field.surfaceMaterialAt?.(g.p.x,g.p.z),props:g.scenery.length,gl:v.display.gl.getContext().getError()}
     },{chapter,seeds:template.regions.map(r=>r.seed),settings:{...template.presentation,fov:template.spec.camera.fov,quality:template.spec.visuals.quality,cloudDetail:2,motion:false,postprocessing:true}})
     const bytes=Buffer.from(png.split(',')[1],'base64')
     assert.ok(bytes.length>10000);assert.deepEqual(errors,[]);assert.equal(proof.gl,0)
     writeFileSync(stem+'.png',bytes);writeFileSync(stem+'.json',JSON.stringify(proof,null,2))
     console.log(stem,proof.seed,proof.width,proof.height,bytes.length)
     if(kind==='document'){
       // Compare the two persisted observations. JSON canonicalizes the
       // sign bit of exact zero in both camera matrices.
       assert.deepEqual(JSON.parse(readFileSync(stem+'.json','utf8')),JSON.parse(readFileSync(out+'/'+chapter+'-reference.json','utf8')))
       console.log('PNG idêntico',bytes.equals(readFileSync(out+'/'+chapter+'-reference.png')))
     }
   }finally{await browser.close()}
 }
}
