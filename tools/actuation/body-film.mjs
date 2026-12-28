import {build} from 'esbuild'
import {experiment} from './browser-plugin.mjs'
import {actorMeshes} from '../optimize-actors.mjs'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {gzipSync} from 'node:zlib'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir='dist/body-film'
mkdirSync(dir,{recursive:true})
const camera={name:'witness',setup(b){
  b.onLoad({filter:/body-stage\.js$/},({path})=>({contents:readFileSync(path,'utf8')
    .replace('renderer.render(scene,far)','renderer.render(scene,far);globalThis.onView(renderer,scene,far,physical)'),loader:'js'}))
}}
const {outputFiles}=await build({entryPoints:['tools/actuation/stage.mjs'],bundle:true,format:'esm',define:{__TEST__:'false'},
  write:false,minify:true,plugins:[experiment,camera,actorMeshes],loader:{'.gz':'binary','.webp':'dataurl'}})
writeFileSync(dir+'/render.html','<!doctype html><meta charset="utf-8"><script type="module">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
const combine={mode:'combine',policy:'Alcance e menos auxílio na postura'}
const arm={mode:'reach',policy:'Só o alcance dos braços'}
const shoulder={...combine,site:'shoulder_r',force:100,title:'01    Impacto no ombro direito',description:'100 N·s para a frente   /   observe a primeira mão e a cabeça'}
const walk={...arm,site:'shoulder_r',force:48,walk:true,title:'03    Passada interrompida',description:'48 N·s no ombro direito   /   1,55 m/s   /   a pelve mantém o controle original'}
const scenes=[
 [shoulder,8,216,3],[shoulder,39,143,1],
 [{...combine,site:'chest',force:100,title:'02    A mesma força no peito',description:'100 N·s para a frente   /   a queda muda com o ponto de aplicação'},15,161,3],
 [walk,1,199,3],[walk,38,114,1],
 [{...arm,angle:-45,force:48,title:'04    Impacto oblíquo da #352',description:'48 N·s na pelve a −45°   /   equilíbrio e proteção dividem o corpo'},24,180,3],
 [{...combine,angle:90,force:48,title:'05    Regressão lateral',description:'48 N·s na pelve   /   o piloto perde um apoio que o controle atual preserva'},21,117,3],
 [{mode:'catch',policy:'Alcance limitado pelo tempo até o solo',terrain:'steps',force:37,title:'06    Apoios em alturas diferentes',description:'37 N·s na pelve em t97   /   transferência de peso e tentativa de retomar a marcha'},60,657,3]
]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:150000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
let ff
try{
  const page=await browser.newPage({offline:true,viewport:{width:1460,height:900}})
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(pathToFileURL(dir+'/render.html').href)
  await page.waitForFunction(()=>!!window.draw,undefined,{timeout:90000})
  ff=spawn('ffmpeg',['-loglevel','error','-y','-framerate','20','-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','16','-threads','4','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/B.mp4'],{stdio:['pipe','ignore','inherit']})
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
