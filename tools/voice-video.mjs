// After voice-review.mjs. Use the sampled AudioDirector track from the
// very same inference as the sound, even across non-deterministic runs.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const dir='output/playwright/faber/'
fs.mkdirSync('.cache',{recursive:true})
const pictures=new Set()
const {clips}=JSON.parse(fs.readFileSync(dir+'voz.json'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-gpu','--enable-unsafe-swiftshader']})
const video=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg',
  '-i','pipe:0','-pix_fmt','yuv420p','-c:v','libx264','-crf','16','-preset','fast','.cache/voz.mp4'],{stdio:['pipe','ignore','inherit'],windowsHide:true})
const finish=once(video,'close')
const soundtrack=[],results=[]
try{
  const page=await browser.newPage({offline:true})
  page.on('pageerror',console.error)
  const code=await build({entryPoints:['tools/voice-portrait.js'],bundle:true,write:false,format:'iife',loader:{'.gz':'binary'}})
  await page.addScriptTag({content:code.outputFiles[0].text})
  for(const clip of clips.slice(0,6)){
    const {key}=clip,frames=JSON.parse(fs.readFileSync(dir+key+'-frames.json'))
    const count=frames.length+12
    const pcm=execFileSync('ffmpeg',['-loglevel','error','-i',dir+key+'-B-faber.wav','-f','s16le','pipe:1'])
    const segment=Buffer.alloc(count*735*2)
    assert.ok(pcm.length<=segment.length)
    pcm.copy(segment)
    soundtrack.push(segment)
    await page.evaluate(({clip,frames})=>window.startLine(clip,frames),{clip,frames})
    const log=[]
    for(let i=0;i<count;i++){
      const {image,...row}=await page.evaluate(n=>window.frameAt(n),i)
      if(row.press===1)assert.ok(row.gap<.001)
      log.push(row)
      const jpeg=Buffer.from(image,'base64')
      if(!video.stdin.write(jpeg))await once(video.stdin,'drain')
      const picture=key==='mapa'&&['MBP','AA','I','O'].includes(row.viseme)||
        key==='fabio'&&['FV','LN'].includes(row.viseme)
      if(picture&&!pictures.has(row.viseme)&&(row.viseme!=='AA'||row.gap>14)){
        pictures.add(row.viseme)
        fs.writeFileSync(dir+row.viseme+'.jpg',jpeg)
      }
    }
    results.push({key,log})
    console.log(key,count,'frames',Math.max(...log.map(r=>r.gap)).toFixed(2),'mm')
  }
}finally{
  video.stdin.end()
  await browser.close()
}
assert.equal((await finish)[0],0)
fs.writeFileSync(dir+'abertura.json',JSON.stringify(results))
execFileSync('ffmpeg',['-loglevel','error','-y','-i','.cache/voz.mp4','-f','s16le','-ar','22050','-ac','1','-i','pipe:0',
  '-c:v','copy','-c:a','aac','-b:a','128k','-movflags','+faststart',dir+'articulacao.mp4'],{input:Buffer.concat(soundtrack)})
