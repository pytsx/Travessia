import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const dir='dist/actuation'
mkdirSync(dir,{recursive:true})
const {outputFiles}=await build({entryPoints:['tools/actuation/view.mjs'],bundle:true,write:false,minify:true})
writeFileSync(dir+'/render.html','<!doctype html><meta charset="utf-8"><script>'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>')
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
try{
  const page=await browser.newPage({offline:true})
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(pathToFileURL(dir+'/render.html').href)
  await page.waitForFunction(()=>!!window.shots)
  const shots=await page.evaluate(()=>shots)
  const records=await page.evaluate(()=>window.records)
  writeFileSync(dir+'/movie.json.gz',gzipSync(JSON.stringify({shots,records})))
  const ff=spawn('ffmpeg',['-loglevel','error','-y','-framerate','30','-f','image2pipe','-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','16','-threads','4','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/A.mp4'],{stdio:['pipe','ignore','inherit']})
  const done=once(ff,'close')
  for(const [i,[,,,,,,start,end,step,repeat]] of shots.entries()){
    for(let t=start;t<=end;t+=step){
      const data=Buffer.from(await page.evaluate(([i,t])=>window.draw(i,t),[i,t]),'base64')
      if(t===start||t===start+step*5||t===end)writeFileSync(dir+'/shot'+i+'-'+t+'.jpg',data)
      for(let k=0;k<repeat;k++)if(!ff.stdin.write(data))await once(ff.stdin,'drain')
    }
  }
  ff.stdin.end()
  assert.equal((await done)[0],0)
}finally{await browser.close()}
