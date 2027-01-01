// Exercise the compiled campaign, using its actual player, KCC, cast and WebGL view.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'

const out=process.env.SNAP_DIR??'dist/fi-co'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:880,height:496},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{
    const raf=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>raf(t=>{if(!window.fiFrozen)fn(t)})
  })
  await page.goto(pathToFileURL(process.env.GAME_HTML??'dist/test-index.html').href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{
    Object.assign(lab.settings,{quality:0,third:false,motion:true,vol:0,music:0,voices:false})
    document.querySelector('#world').requestPointerLock=undefined
  })
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(save=>{void lab.begin(save)},{...fresh('Apoio',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const results=await page.evaluate(()=>{
    window.fiFrozen=true
    const g=lab.game,v=lab.view,p=g.p,h=v.cast.hero.run.viewmodel,dt=1/60,gl=v.gl.getContext()
    g.friends=[];g.mobs=[];g.shots=[];g.warnings=[]
    g.equip('sword')
    let start
    for(let x=-6;x<=6&&!start;x+=.5)for(let z=24;z<38&&!start;z+=.5){
      if(g.obstacles.some(o=>Math.abs(x-o.x)<(o.r||0)+1&&o.z<z+3&&o.z>z-14))continue
      if(Math.abs(g.field.height(x,z)-g.field.height(x,z-6))<1.6)start={x,z}
    }
    if(!start)throw Error('No clear approach')
    // Reset expired action clocks after the asynchronous loading frames.
    Object.assign(p,{...start,swing:0,cast:0,y:0,yaw:0,pitch:-.1,vx:0,vz:0,vy:0,grounded:true,travel:0,moving:0,cycle:0,support:0})
    Object.assign(g.view,{free:false,yaw:0,pitch:0})
    v.follow.reset();v.cameraGait.reset()
    const state=()=>[p.x,p.y,p.z,p.yaw,p.pitch,p.vx,p.vy,p.vz,p.support,p.grounded,p.moving,p.hp,p.mana,p.energy,p.swing,p.cast]
    const read=b=>b.getWorldPosition(b.position.clone())
    const rows=[],captures=[]
    for(let tick=-90;tick<132;tick++){
      if(tick===46)g.action('jump')
      g.tick(dt,tick<0||tick>96?{}:{z:1})
      const before=state(),draw=[45,67,93].includes(tick)
      if(draw){
        const info=v.gl.info,reset=info.autoReset
        info.autoReset=false;info.reset()
        try{v.draw(dt,null)}finally{info.autoReset=reset}
      }
      else {v.age+=dt;v.camera(dt,null);v.cast.draw(v.age,v.cam,v.outside);v.effects(dt)}
      if(before.some((value,i)=>state()[i]!==value))throw Error('Presentation changed gameplay')
      if(tick<0)continue
      const r=read(h.bones.hand_r),l=read(h.bones.hand_l)
      rows.push({tick,state:before,r:r.toArray(),l:l.toArray(),arm:r.distanceTo(read(h.bones.lowerarm_r)),active:h.active})
      if(draw)captures.push({tick,jpg:document.querySelector('#world').toDataURL('image/jpeg',.92),
        gl:gl.getError(),calls:v.gl.info.render.calls,triangles:v.gl.info.render.triangles,...v.gl.info.memory})
    }
    return {start,rows,captures,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
  })
  for(const c of results.captures){
    writeFileSync(out+'/flight-'+c.tick+'.jpg',Buffer.from(c.jpg.split(',')[1],'base64'))
    delete c.jpg
    assert.equal(c.gl,0)
  }
  writeFileSync(out+'/flight.json',JSON.stringify(results))
  const {rows}=results,air=rows.filter(x=>!x.state[9]),lengths=rows.map(x=>x.arm)
  console.log({start:results.start,air:air.length,first:air.at(0)?.tick,last:air.at(-1)?.tick,renderer:results.renderer,captures:results.captures,
    lengthDelta:Math.max(...lengths)-Math.min(...lengths),errors})
  if(process.env.COMPARE_FLIGHT){
    const ref=JSON.parse(readFileSync(process.env.COMPARE_FLIGHT))
    assert.deepEqual(results.start,ref.start)
    assert.deepEqual(rows.map(r=>r.state),ref.rows.map(r=>r.state))
    const peak=(seq,side)=>Math.max(...seq.slice(87,97).map((r,j)=>
      Math.hypot(...r[side].map((v,i)=>v-seq[86+j][side][i]))*1000))
    for(const side of ['l','r']){
      const before=peak(ref.rows,side),after=peak(rows,side)
      console.log({side,before,after})
      assert.ok(after<before&&after<45)
    }
  }
  assert.deepEqual(errors,[])
  assert.ok(rows.every(x=>x.active&&x.r.every(Number.isFinite)&&x.l.every(Number.isFinite)))
  assert.ok(air.length>20&&rows[45].state[9]&&!rows[67].state[9]&&rows.at(-1).state[9])
  assert.ok(Math.max(...lengths)-Math.min(...lengths)<.0001)
}finally{await browser.close()}
