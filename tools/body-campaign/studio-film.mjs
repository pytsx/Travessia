import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir='dist/body-film'
const probe={name:'footprint',setup(b){
  b.onLoad({filter:/articulation[\\/]controller\.js$/},({path})=>{
    const src=readFileSync(path,'utf8')
    const key='const next=physics.attachBody({rig,recipe:config,'
    assert.equal(src.split(key).length,2)
    return {contents:src.replace(key,key+'observeBody:globalThis.witness,'),loader:'js'}
  })
}}
mkdirSync(dir,{recursive:true})
const camera={name:'witness',setup(b){
  b.onLoad({filter:/body-stage\.js$/},({path})=>({contents:readFileSync(path,'utf8')
    .replace('renderer.render(scene,far)','renderer.render(scene,far);globalThis.onView(renderer,scene,far,physical)'),loader:'js'}))
}}
const {outputFiles}=await build({entryPoints:['tools/body-campaign/stage.mjs'],bundle:true,format:'esm',define:{__TEST__:'false'},
  write:false,minify:true,plugins:[probe,camera,actorMeshes],loader:{'.gz':'binary','.webp':'dataurl'}})
writeFileSync(dir+'/render.html','<!doctype html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
const pilot={policy:'Proteção lateral por apoio e tempo'}
const first={...pilot,angle:-45,force:48,title:'01    Impacto oblíquo',description:'48 N·s a −45°   /   mesmo impulso na pelve   /   observe a abertura dos braços'}
const second={...pilot,angle:45,force:48,title:'02    Direção inversa',description:'48 N·s a +45°   /   matriz adicional   /   acompanhe a transferência de peso'}
const scenes=[
  [first,15,435,3],[first,43,132,1],
  [second,15,510,3],
  [{...pilot,terrain:'steps',angle:-65,force:54,title:'03    Chegada oblíqua nos degraus',description:'54 N·s a −65° em t97   /   observe o retorno do apoio'},69,558,3]
]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:150000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
let ff
try{
  const page=await browser.newPage({offline:true,viewport:{width:1460,height:900}})
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(pathToFileURL(dir+'/render.html').href)
  await page.waitForFunction(()=>!!window.draw,undefined,{timeout:90000})
  ff=spawn(process.env.FFMPEG??'ffmpeg',['-loglevel','error','-y','-framerate','20','-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','16','-threads','4','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/Studio.mp4'],{stdio:['pipe','ignore','inherit']})
  const done=once(ff,'close'),samples=[]
  for(const [i,[sc,start,end,step]] of scenes.entries()){
    await page.evaluate(sc=>prepare(sc),sc)
    for(let t=start;t<=end;t+=step){
      const {data,states}=await page.evaluate(([k,slow])=>draw(k,slow),[t,step===1])
      assert.ok(states.every(row=>row[0]===t))
      const frame=Buffer.from(data,'base64')
      if(t===start||(t-start)%(step*16)===0)writeFileSync(dir+'/s'+i+'-'+t+'.jpg',frame)
      samples.push([i,states])
      if(!ff.stdin.write(frame))await once(ff.stdin,'drain')
    }
    const receipts=await page.evaluate(()=>window.receipts())
    writeFileSync(dir+'/scene-'+i+'.json.gz',gzipSync(JSON.stringify(receipts)))
    console.log(i,samples.length,samples.at(-1)[1].map(a=>a.slice(1,6)))
    writeFileSync(dir+'/movie.json',JSON.stringify({scenes,samples}))
  }
  ff.stdin.end()
  assert.equal((await done)[0],0)
}finally{ff?.stdin.end();await browser.close()}
