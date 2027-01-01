import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'

const out=process.env.SNAP_DIR??'dist/rescue'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 page.setDefaultTimeout(120000)
 await page.goto(pathToFileURL(process.env.GAME_HTML??'dist/test-titanic.html').href)
 await page.waitForFunction(()=>lab.sea.ready&&!document.querySelector('#primary').disabled)
 const result=await page.evaluate(()=>{
  document.querySelector('#sea').requestPointerLock=undefined
  document.querySelector('#primary').click()
  const {game:g,sea, camera}=lab,p=g.target,boat=sea.boat,gl=sea.display.gl
  if(g.time!==0)throw Error('Expected a new voyage')
  Object.assign(g.boat,{x:p.x-.5,z:p.z+4.3,speed:0})
  g.climate.set('clear')
  const actor=sea.scene.getObjectByName('Passenger 0'),head=actor.getObjectByName('Head')
  const pics=[],states=[],position=()=>head.getWorldPosition(head.position.clone())
  const state=()=>[g.time,g.people,g.transfer,p.x,p.z,p.yaw,p.seat,g.boat.x,g.boat.z,g.integrity,g.pending.length]
  let peak=0,last
  for(let tick=1;tick<=252;tick++){
    g.tick(1/60,{assist:tick<=60||tick>102})
    const snapshot=state()
    if([60,61,87,252].includes(tick)){
      const info=gl.info,reset=info.autoReset
      info.autoReset=false;info.reset()
      try{sea.draw(g,g.time,false,camera,false)}finally{info.autoReset=reset}
      pics.push({tick,jpg:document.querySelector('#sea').toDataURL('image/jpeg',.9),calls:info.render.calls,triangles:info.render.triangles,...info.memory,gl:gl.getContext().getError()})
      // The boarding passenger can be occluded by the bow in the pilot view.
      // Same posed scene, fixed second camera, excluded from the frame counters.
      if(tick===60||tick===61){
        const side=sea.display.cam.clone()
        side.position.set(g.boat.x+2.3,.92,g.boat.z-2.08)
        side.lookAt(g.boat.x+1.49,.19,g.boat.z-.52)
        gl.setRenderTarget(null)
        gl.clear()
        gl.render(sea.scene,side)
        pics.push({tick:'side-'+tick,jpg:document.querySelector('#sea').toDataURL('image/jpeg',.85),gl:gl.getContext().getError()})
      }
    }else{
      boat.position.set(g.boat.x,g.pose.height,g.boat.z)
      boat.rotation.set(g.pose.pitch,-g.boat.yaw,g.pose.roll,'YXZ')
      boat.updateMatrixWorld(true)
      sea.passengers(g,g.time,boat,false)
    }
    const current=position()
    if(tick>60&&tick<=102)peak=Math.max(peak,current.distanceTo(last)*1000)
    last=current
    if(state().some((x,i)=>x!==snapshot[i]))throw Error('Presentation moved the voyage')
    states.push(snapshot)
  }
  return {pics,states,peak}
 })
 for(const pic of result.pics){
   writeFileSync(out+'/'+pic.tick+'.jpg',Buffer.from(pic.jpg.split(',')[1],'base64'))
   delete pic.jpg
   assert.equal(pic.gl,0)
 }
 writeFileSync(out+'/rescue.json',JSON.stringify(result))
 console.log({peak:result.peak,pics:result.pics,errors})
 assert.deepEqual(errors,[])
 assert.equal(result.states[60][2],0)
 assert.equal(result.states[220][1],0)
 assert.equal(result.states[221][1],1)
 if(process.env.COMPARE_RESCUE){
   const ref=JSON.parse(readFileSync(process.env.COMPARE_RESCUE))
   assert.deepEqual(result.states,ref.states)
   assert.ok(result.peak<ref.peak&&result.peak<95)
 }
}finally{await browser.close()}
