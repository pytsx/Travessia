// File-protocol replay of actual recorded Studio frames. No access to the
// physics internals or any server. Take two arguments such as fresh 17 to
// append a frozen independent case after the exposed training example.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const out=process.env.OUT??'dist/r5/film'
mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const p=await b.newPage({offline:true,viewport:{width:1500,height:930}})
const errors=[],requests=[],cases=[]
p.on('pageerror',err=>errors.push(err.message))
p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
p.setDefaultTimeout(240000)
const ui=k=>p.locator('[data-m="'+k+'"]')
const ready=()=>p.waitForFunction(()=>!document.querySelector('[data-m=compare]').disabled&&
  document.querySelector('[data-m=info]').textContent.includes('passos a'))
let frame=0
async function film(label){
  const metrics=await ui('metrics').innerText(),info=await ui('info').innerText()
  const version=await ui('nameB').innerText()
  assert.match(version,/R6/)
  cases.push({label,metrics,info,version})
  console.log(label,info,version)
  for(let t=0;t<780;t+=5){
    const data=await p.evaluate(({t,label,version})=>{
      const m=k=>document.querySelector('[data-m="'+k+'"]'),el=m('tick')
      el.value=t
      el.dispatchEvent(new Event('input'))
      const source=document.querySelector('#body-screen canvas'),c=document.createElement('canvas')
      c.width=1280;c.height=720
      const g=c.getContext('2d')
      g.fillStyle='#13232e';g.fillRect(0,0,1280,720)
      // Center-crop each camera equally without stretching the bodies.
      const scale=Math.max(1280/source.width,590/source.height)
      const w=640/scale,h=590/scale
      for(let i=0;i<2;i++)g.drawImage(source,source.width*(.25+.5*i)-w/2,
        (source.height-h)/2,w,h,i*640,63,640,590)
      g.fillStyle='#10202b';g.fillRect(639,0,2,720)
      const text=(x,y,s,color,size)=>{
        g.fillStyle=color;g.font='500 '+size+'px sans-serif';g.fillText(s,x,y)
      }
      text(26,40,'A    /    Referência física','#ebc78d',24)
      text(666,40,version,'#87e0c6',24)
      text(1160,40,(t/60).toFixed(2).replace('.',',')+' s','#c1d2dd',21)
      text(26,695,label,'#e4ebf6',21)
      text(666,695,m('detail').textContent,'#c9dde8',18)
      for(const k of ['A','B']){
        const x=k==='A'?26:666
        g.fillStyle='rgba(14,25,35,.85)';g.fillRect(x,82,390,39)
        text(x+14,108,m('live'+k).textContent,'#ecf6ff',19)
      }
      g.fillStyle='#77cebc';g.fillRect(0,650,t*1280/775,3)
      return c.toDataURL('image/jpeg',.94).split(',')[1]
    },{t,label,version})
    writeFileSync(out+'/'+String(frame++).padStart(5,'0')+'.jpg',Buffer.from(data,'base64'))
  }
}
try{
  await p.goto(pathToFileURL(process.env.HTML??'dist/studio.html').href,{waitUntil:'load'})
  await p.waitForSelector('#ws:not([inert])')
  if(await p.locator('#ws-show-left').isVisible())await p.locator('#ws-show-left').click()
  await p.locator('#ws-project-files button',{hasText:'Treinamento neural'}).click()
  await ready()
  await ui('rescue').click()
  await ready()
  if(!process.env.ONLY_HOLDOUT)await film('Treino    /    Costas    ·    '+(await ui('info').textContent()).split(' · ')[1])
  for(let i=2;i<process.argv.length;i+=2){
    const panel=process.argv[i],number=process.argv[i+1]
    await p.locator('summary',{hasText:'Testes reservados'}).click()
    await ui('panel').selectOption(panel)
    await ui('panelNumber').fill(number)
    await ui('replayTest').click()
    await ready()
    assert.ok(await ui('consent').isDisabled())
    await film('Reservado    /    '+(panel==='fresh'?'Inédito':panel==='shift'?'Extremos':panel)+'    ·    caso '+number+'    ·    '+(await ui('info').textContent()).split(' · ')[1])
    await p.locator('summary',{hasText:'Testes reservados'}).click()
  }
  writeFileSync(out+'/manifest.json',JSON.stringify({errors,requests,cases,frame},null,2))
  assert.deepEqual(requests,[])
  assert.deepEqual(errors,[])
}finally{await b.close()}
execFileSync('ffmpeg',['-v','error','-y','-framerate','12','-i',out+'/%05d.jpg','-frames:v',String(frame),'-pix_fmt','yuv420p',
  '-c:v','libx264','-threads','3','-crf','17','-movflags','+faststart',out+'/AB.mp4'])
