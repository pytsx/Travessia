// Optional evidence capture. Seek the real Studio timeline and copy
// the native WebGL framebuffer. Each output frame spans two 60 Hz ticks.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdir,writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

const dir='dist/npc'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const errors=[]
try{
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1764,height:1050}})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/studio.html').href)
  await page.waitForSelector('#ws:not([inert])')
  await page.locator('#ws-project-files button',{hasText:'NPC físico'}).click()
  await page.waitForFunction(()=>document.querySelector('#body-editor-phase')?.valueAsNumber>.01)
  await page.click('#body-editor-reset')
  const [exported]=await Promise.all([page.waitForEvent('download'),page.click('#npc-export')])
  await exported.saveAs(dir+'/Travessia-NPC.html')
  const receipts=[]
  async function take(name,ticks,labels,paired){
    const mode=paired?'compare':'journey'
    const ff=spawn('ffmpeg',['-y','-v','error','-framerate','30','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
      '-an','-c:v','libx264','-threads','3','-crf','16','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',dir+'/'+name+'.mp4'],
      {stdio:['pipe','inherit','inherit'],windowsHide:true})
    const done=once(ff,'close')
    try{
      for(const [terrain,label] of Object.entries(labels)){
        await page.selectOption('#npc-terrain',terrain)
        for(let i=0;i<ticks;i+=2){
          const shot=await page.evaluate(({i,label,paired})=>{
            const slider=document.querySelector('#body-editor-phase')
            const time=i/60,canvas=document.querySelector('#body-screen canvas')
            function seek(){
              slider.value=String(time/13)
              slider.dispatchEvent(new Event('input',{bubbles:true}))
            }
            seek()
            const width=paired?1600:1280,height=paired?680:800
            const out=document.createElement('canvas')
            out.width=width;out.height=height
            const ctx=out.getContext('2d')
            ctx.fillStyle='#15212b';ctx.fillRect(0,0,width,height)
            const bodyHeight=height-108
            const status=document.querySelector('#body-editor-support').textContent
            if(paired){
              const base=document.querySelector('#npc-base')
              const a=document.createElement('canvas')
              a.width=canvas.width;a.height=canvas.height
              a.getContext('2d').drawImage(canvas,0,0)
              window.trialReference??=[]
              if(base.checked){
                window.trialReference[i]=a.toDataURL('image/jpeg',.97)
                return {reference:true}
              }
            }
            const scale=bodyHeight/canvas.height
            const w=canvas.width*scale
            ctx.save()
            if(paired){ctx.beginPath();ctx.rect(width/2,62,width/2,bodyHeight);ctx.clip()}
            ctx.drawImage(canvas,width*(paired?.75:.5)-w/2,62,w,bodyHeight)
            ctx.restore()
            ctx.font='600 22px Segoe UI, sans-serif'
            ctx.fillStyle='#f3bb76'
            ctx.fillText(paired?'A   /   Referência do catálogo':'TRAVESSIA    /    NPC físico',28,39)
            if(paired)ctx.fillText('B   /   Corpo adaptado',width/2+28,39)
            ctx.textAlign='right'
            ctx.fillStyle='#d0e0eb'
            ctx.fillText(label+'    ·    '+time.toFixed(2).replace('.',',')+' s',width-28,39)
            ctx.textAlign='left'
            ctx.font='18px Segoe UI, sans-serif'
            ctx.fillText(paired?'Mesmo rig, terreno, câmera e comandos de movimento':status,28,height-17)
            if(paired)ctx.fillText(status,width/2+28,height-17)
            const finish=()=>({data:out.toDataURL('image/jpeg',.96).split(',')[1],status})
            if(!paired)return finish()
            const image=new Image()
            image.src=window.trialReference[i]
            return image.decode().then(()=>{
              ctx.save()
              ctx.beginPath();ctx.rect(0,62,width/2-2,bodyHeight);ctx.clip()
              ctx.drawImage(image,width*.25-w/2,62,w,bodyHeight)
              ctx.restore()
              return finish()
            })
          },{i,label,paired})
          if(!shot.reference){
            if(!ff.stdin.write(Buffer.from(shot.data,'base64')))await once(ff.stdin,'drain')
            if(i%6===0)receipts.push({mode,terrain,tick:i,status:shot.status})
          }
          if(i%120===0)console.log(name,terrain,i,shot.status??'reference')
          if(paired&&i===ticks-2&&shot.reference){
            await page.click('#body-editor-reset')
            await page.uncheck('#npc-base')
            i=-2
          }
        }
        if(paired)await page.check('#npc-base')
      }
    }finally{ff.stdin.end()}
    assert.equal((await done)[0],0)
  }
  await take('Travessia-NPC',780,{flat:'Jornada no Studio'},false)
  await page.click('#body-editor-reset')
  await page.check('#npc-base')
  await take('Travessia-NPC-AB',240,{flat:'Plano',slope:'Inclinação de 10°',steps:'Degraus de 10 cm'},true)
  await writeFile(dir+'/capture.json',JSON.stringify(receipts,null,2))
  assert.deepEqual(errors,[])
}finally{await browser.close()}
