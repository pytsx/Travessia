import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {openStudioWorkspace} from './studio-workspace-test.mjs'
import {installNativeSilentSink} from './native-browser-audio.mjs'
import assert from 'node:assert/strict'

const dir='output/playwright/faber/'
mkdirSync(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-gpu','--disable-audio-output']})
const results={browser:browser.version()}
try{
  for(const studio of [true,false]){
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true})
    page.setDefaultTimeout(120000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))})
    await installNativeSilentSink(page)
    if(studio){
      console.log('Iniciando Studio')
      await openStudioWorkspace(page)
      await page.locator('#ws-project-files button',{hasText:'Expressões'}).click()
      await page.waitForFunction(()=>document.querySelector('#face-screen canvas')?.__studioChannelProof)
      const select=page.locator('#ws-animation-view [data-editor-type=face] .hs-tools select').last()
      await select.selectOption({label:(await select.locator('option').allTextContents()).find(s=>s.includes('Respire'))})
      const play=page.getByRole('button',{name:'Ouvir fala'})
      console.log('Prévia',await select.inputValue())
      await play.click()
      await page.waitForFunction(()=>document.querySelector('#face-screen canvas').__studioChannelProof?.speech?.viseme)
      console.log('Aquecimento Studio')
      try{
        await page.waitForFunction(()=>!document.querySelector('#face-screen canvas').__studioChannelProof?.speech,null,{timeout:12000})
      }catch(error){
        console.log('Studio',errors,await page.evaluate(()=>({
          time:document.querySelector('#face-editor-clock')?.textContent,
          proof:document.querySelector('#face-screen canvas').__studioChannelProof,hidden:document.hidden
        })))
        throw error
      }
      await play.click()
    }else{
      console.log('Iniciando Divina')
      await page.goto(pathToFileURL('dist/test-index.html').href)
      await page.getByRole('button',{name:'Modo livre',exact:true}).click()
      await page.evaluate(data=>{
        Object.assign(lab.settings,{quality:0,voices:true,vol:.75,music:0})
        document.querySelector('#world').requestPointerLock=undefined
        void lab.begin(data)
      },{...fresh('Voz',true),chapter:0,seeds:{0:234890}})
      await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden&&lab.audio.synthesis.worker==='ready')
      await page.waitForFunction(()=>lab.game.time>5)
      await page.evaluate(()=>{
        const {p,guide}=lab.game
        p.yaw=Math.atan2(guide.x-p.x,p.z-guide.z)
        p.pitch=0
      })
      await page.waitForTimeout(1500)
      console.log('Aquecimento Divina')
    }
    const result=await page.evaluate(async studio=>{
      const canvas=document.querySelector(studio?'#face-screen canvas':'#world'), gl=canvas.getContext('webgl2')
      const renderer=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
      const frames=[],synthesis=[]
      let moving=0,mismatch=0,visible=0,seal=0,opened=0
      const next=()=>new Promise(requestAnimationFrame)
      const time=performance.now()
      if(!studio){
        const {audio,view,game}=lab,draw=view.draw
        view.draw=function(...args){
          const result=draw.apply(this,args)
          const frame=args[3],slot=this.cast.pool.get(game.guide)
          const face=slot?.run.articulated?.features
          if(frame?.articulation&&slot?.group.parent&&face?.oral){
            visible++
            const {upper,lower}=face.oral,j=(upper.length-1)/2
            const v=this.cam.position.clone()
            const gap=face.jaw.getVertexPosition(upper[j],v).distanceTo(face.jaw.getVertexPosition(lower[j],v.clone()))
            if(frame.articulation.press===1&&gap<1e-6)seal++
            if(gap>.01)opened++
            if(face.jaw.morphTargetInfluences[0]!==frame.articulation.jaw)mismatch++
          }
          return result
        }
        const pending=audio.say('Mapa, bolo, pipa. Fábio viu a lua. Para sair da selva, teremos de descer.',game.guide.face)
        while(!audio.current&&performance.now()-time<15000)synthesis.push(await next())
        await pending
      }
      while(performance.now()-time<20000){
        const t=await next()
        const proof=canvas.__studioChannelProof
        const speech=studio?proof?.speech:lab.audio.speech()
        if(!speech&&frames.length)break
        if(!speech)continue
        if(studio&&proof?.pose?.jaw!==speech.articulation?.jaw)mismatch++
        if(speech.articulation?.jaw>.1)moving++
        frames.push(t)
      }
      function stats(arr){
        const intervals=arr.slice(1).map((t,i)=>t-arr[i]).sort((a,b)=>a-b)
        return {n:arr.length,fps:(arr.length-1)*1000/(arr.at(-1)-arr[0]),p95ms:intervals[Math.floor(.95*intervals.length)]}
      }
      return {renderer,buffer:[canvas.width,canvas.height],play:stats(frames),synthesis:studio?null:stats(synthesis),visible,seal,opened,moving,mismatch}
    },studio)
    console.log(studio?'Studio':'Divina',result,errors)
    results[studio?'studio':'divina']=result
    writeFileSync(dir+'fps.json',JSON.stringify(results,null,2))
    assert.deepEqual(errors,[])
    assert.ok(result.moving>0&&result.mismatch===0)
    if(!studio)assert.ok(result.seal>0&&result.opened>0)
    assert.ok(result.play.fps>=30,'30 fps during speech')
    await page.close()
  }
}finally{await browser.close()}
