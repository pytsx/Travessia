import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {installNativeSilentSink} from './native-audio-browser.mjs'

const output='output/playwright/workshop'
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--disable-audio-output','--enable-webgl','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800},offline:true})
  await installNativeSilentSink(page)
  page.setDefaultTimeout(40000)
  const errors=[]
  const fail=s=>{errors.push(s);console.error(s.slice(0,500))}
  page.on('pageerror',e=>fail(e.stack||e.message))
  page.on('console',m=>{if(m.type()==='error')fail(m.text())})
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click()
  const snap=name=>page.screenshot({path:output+'/'+name+'.jpg',quality:90})
  const key=k=>page.keyboard.press(k)
  const menuCenter=(x,y)=>{
    const shifted=x<640&&x+224<=1093?x+224:x-224>=187?x-224:x+224<=1093?x+224:x
    return [Math.max(187,Math.min(1093,shifted)),Math.max(187,Math.min(613,y))]
  }
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await click('Mundo aberto')
  await page.evaluate(()=>{
    lab.settings.quality=0
    lab.settings.third=false
    crypto.getRandomValues=value=>{value[0]=234890;return value}
  })
  await click('Entrar na Selva')
  await page.waitForFunction(()=>lab.game?.p.grounded&&!document.querySelector('#hud').hidden)
  const t=await page.evaluate(()=>{lab.game.open.state.wood=26;lab.game.p.yaw=0;return lab.game.time})
  await key('b')
  await page.waitForFunction(()=>lab.view.editor&&lab.view.outside)
  const paused=await page.evaluate(()=>lab.game.time)
  assert.ok(paused>=t)
  const catalogue=page.getByRole('complementary',{name:'Catálogo de construção'})
  const tile=name=>catalogue.getByRole('button',{name,exact:true})
  assert.equal(await catalogue.getByRole('button').count(),7)
  const house=await tile('Casa').boundingBox()
  assert.ok(Math.abs(house.width-house.height)<1)
  await page.mouse.move(724,372)
  await page.waitForFunction(()=>document.querySelector('#workshop')?.getAttribute('aria-label')?.includes('peças'))
  assert.equal(await page.locator('#workshop').evaluate(o=>o instanceof HTMLCanvasElement),true)
  await snap('catalogue-preview')
  await page.mouse.move(house.x+house.width/2,house.y+house.height/2)
  await page.mouse.down()
  await page.mouse.move(724,372,{steps:6})
  assert.equal(await page.evaluate(()=>lab.game.open.state.wood),26)
  await page.mouse.up()
  await page.waitForFunction(()=>lab.game.open.state.wood===20)
  await page.mouse.move(580,30)
  await snap('room')
  await tile('Piso').click()
  assert.equal(await tile('Piso').getAttribute('aria-pressed'),'true')
  await key('Control+z')
  await page.waitForFunction(()=>lab.game.open.state.wood===26)
  await key('Control+y')
  await page.waitForFunction(()=>lab.game.open.state.wood===20)
  await key('t');await key('v')
  await page.waitForFunction(()=>lab.view.cam.position.y>13)
  await snap('top')
  const [x,z]=await page.evaluate(()=>{
    const part=lab.game.open.parts.find(p=>p.kind==='floor')
    const cam=lab.view.cam,point=cam.position.clone().set(part.x,part.y,part.z).project(cam)
    return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2]
  })
  await page.mouse.click(x,z,{button:'right'})
  await page.waitForFunction(()=>document.querySelector('#workshop')?.dataset.page==='edit')
  await snap('edit')
  const [floorMenuX,floorMenuY]=menuCenter(x,z)
  await page.mouse.click(floorMenuX,floorMenuY-125)
  await page.waitForFunction(()=>document.querySelector('#workshop')?.dataset.page==='paint')
  await page.mouse.click(floorMenuX,floorMenuY-125)
  await page.waitForFunction(()=>lab.game.open.level.plan.version===2)
  assert.equal(await page.evaluate(()=>lab.game.open.state.wood),20)
  await key('Control+z')
  await page.waitForFunction(()=>lab.game.open.level.plan.version===1)
  await tile('Piso').click()
  await page.mouse.click(395,380)
  await page.waitForFunction(()=>lab.game.open.state.wood===19)
  await key('Control+z')
  await page.waitForFunction(()=>lab.game.open.state.wood===20)
  await page.mouse.move(395,380)
  await page.mouse.down()
  await page.mouse.move(600,380,{steps:3})
  await page.mouse.up()
  await page.waitForFunction(()=>lab.game.open.state.wood===18)
  // Drag a wall to the open edge of one of the newly placed floors.
  const edge=await page.evaluate(()=>{
    const {parts,homestead}=lab.game.open
    const floor=parts.find(p=>p.kind==='floor'&&
      !parts.some(o=>['wall','door','window'].includes(o.kind)&&Math.abs(o.x-p.x)<.01&&
        Math.abs(o.z-(p.z-homestead.session.doc.grid/2))<.01))
    const cam=lab.view.cam,point=cam.position.clone()
      .set(floor.x,floor.y,floor.z-homestead.session.doc.grid/2).project(cam)
    return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2]
  })
  const wall=await tile('Parede').boundingBox()
  const sx=wall.x+wall.width/2,sy=wall.y+wall.height/2
  await page.mouse.move(sx,sy)
  await page.mouse.down()
  await page.mouse.move(...edge,{steps:7})
  await page.mouse.move(sx,sy,{steps:7})
  await page.mouse.up()
  assert.equal(await page.evaluate(()=>lab.game.open.state.wood),18)
  await page.mouse.move(sx,sy)
  await page.mouse.down()
  await page.mouse.move(...edge,{steps:7})
  await page.mouse.up()
  await page.waitForFunction(()=>lab.game.open.state.wood===17)
  await page.waitForFunction(()=>{
    const part=lab.game.open.parts.filter(p=>p.kind==='wall').at(-1)
    return lab.view.workshop.root(part.key)?.visible
  })
  const installed=await page.evaluate(()=>{
    const part=lab.game.open.parts.filter(p=>p.kind==='wall').at(-1)
    const c=part.colliders[0]
    const cam=lab.view.cam,point=cam.position.clone().set(c.x,(c.top+c.bottom)/2,c.z).project(cam)
    return {key:part.key,x:(1+point.x)*innerWidth/2,y:(1-point.y)*innerHeight/2}
  })
  await page.mouse.click(installed.x,installed.y,{button:'right'})
  await page.waitForFunction(()=>document.querySelector('#workshop').dataset.page==='edit')
  assert.equal(await catalogue.isVisible(),false)
  const [cx,cy]=menuCenter(installed.x,installed.y)
  await page.mouse.move(cx+121,cy-39)
  await snap('wall-context')
  await page.mouse.click(cx+121,cy-39)
  await page.waitForFunction(key=>lab.game.open.parts.some(p=>p.key===key&&p.kind==='window'),installed.key)
  assert.equal(await page.evaluate(()=>lab.game.open.state.wood),17)
  await snap('window-installed')
  const vertical=await page.evaluate(()=>{
    const {parts,homestead}=lab.game.open
    const floor=parts.filter(p=>p.kind==='floor').sort((a,b)=>a.x-b.x)[0]
    const cam=lab.view.cam,point=cam.position.clone()
      .set(floor.x-homestead.session.doc.grid/2+.14,floor.y,floor.z+.37).project(cam)
    return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2]
  })
  await page.mouse.click(...vertical)
  await page.waitForFunction(()=>lab.game.open.state.wood===16)
  assert.equal(await page.evaluate(()=>lab.game.open.parts.filter(p=>p.kind==='wall').at(-1).key.at(-1)),'1')
  await key('Control+z')
  await page.waitForFunction(()=>lab.game.open.state.wood===17)
  await page.mouse.move(...vertical)
  await key('r')
  await page.mouse.click(...vertical)
  await page.waitForFunction(()=>lab.game.open.state.wood===16)
  assert.equal(await page.evaluate(()=>lab.game.open.parts.filter(p=>p.kind==='wall').at(-1).key.at(-1)),'0')
  await key('Control+z')
  await page.waitForFunction(()=>lab.game.open.state.wood===17)
  // Weather uses the actual roof footprint, independent of camera cutaway.
  await key('v')
  const roof=await page.evaluate(()=>{
    lab.game.climate.state.rain=1
    lab.game.climate.state.fog=1
    const {key,x,y,z,colliders}=lab.game.open.parts.find(p=>p.kind==='roof')
    return {key,x,y,z,under:Math.min(...colliders.map(c=>c.bottom))}
  })
  const covered=({x,z,under})=>{
    const rain=lab.view.scene.getObjectByName('Rain')
    const u=rain?.material.uniforms
    if(!rain?.visible)return false
    return u.coverCenter.value.slice(0,u.coverCount.value).some(c=>
      !c.w&&Math.hypot(c.x-x,c.z-z)<.01&&Math.abs(c.y-under)<.01)
  }
  await page.waitForFunction(covered,roof)
  assert.equal(await page.evaluate(()=>{
    const u=lab.view.scene.getObjectByName('Rain').material.uniforms
    return u.coverCenter.value.slice(0,u.coverCount.value).some(c=>c.w===1)
  }),true)
  const rainPixels=await page.evaluate(({x,z,under})=>{
    const view=lab.view,rain=view.scene.getObjectByName('Rain'),u=rain.material.uniforms
    const probe=new view.scene.constructor()
    const camera=view.cam.clone(),renderer=view.display.gl,gl=renderer.getContext()
    camera.position.set(x,under-2,z)
    camera.near=.1
    camera.lookAt(x,under-12,z-1)
    camera.updateProjectionMatrix()
    probe.background=u.tint.value.clone().setRGB(0,0,0)
    probe.add(rain.clone())
    const original={target:renderer.getRenderTarget(),count:u.coverCount.value,
      center:u.coverCenter.value[0].clone(),extent:u.coverExtent.value[0].clone()}
    const pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4)
    function measure(count){
      u.coverCount.value=count
      renderer.render(probe,camera)
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      let lit=0
      for(let i=0;i<pixels.length;i+=4)if(pixels[i+2]>0)lit++
      return lit
    }
    try{
      renderer.setRenderTarget(null)
      u.coverCenter.value[0].set(x,under,z,0)
      u.coverExtent.value[0].set(24,24)
      return {outdoors:measure(0),underRoof:measure(1)}
    }finally{
      renderer.setRenderTarget(original.target)
      u.coverCount.value=original.count
      u.coverCenter.value[0].copy(original.center)
      u.coverExtent.value[0].copy(original.extent)
    }
  },roof)
  assert.ok(rainPixels.outdoors>0)
  assert.equal(rainPixels.underRoof,0)
  const cleanPreview=await page.evaluate(()=>new Promise(resolve=>{
    const view=lab.view,display=view.display,scene=view.scene
    const rain=scene.getObjectByName('Rain'),grid=scene.getObjectByName('Grade de construção')
    const present=display.present
    display.present=function(...args){
      display.present=present
      const during={fog:scene.fog===null,rain:rain.visible,gridFog:grid.material.fog,
        depthOfField:display.opticalPrefs.depthOfField,motionBlur:display.opticalPrefs.motionBlur}
      const result=present.apply(this,args)
      queueMicrotask(()=>resolve({during,rain:rain.visible,fog:scene.fog.density,weather:lab.game.climate.state.rain}))
      return result
    }
  }))
  assert.deepEqual(cleanPreview.during,{fog:true,rain:false,gridFog:false,depthOfField:false,motionBlur:false})
  assert.ok(cleanPreview.rain&&cleanPreview.fog>0&&cleanPreview.weather===1)
  await snap('clear-workshop')
  await page.evaluate(roof=>{
    const plan=lab.game.open.homestead
    plan.commit(plan.preview({kind:'erase',key:roof.key,from:roof,level:0}))
  },roof)
  await page.waitForFunction(roof=>{
    const u=lab.view.scene.getObjectByName('Rain').material.uniforms
    return u.coverCenter.value.slice(0,u.coverCount.value).every(c=>
      c.w||Math.hypot(c.x-roof.x,c.z-roof.z)>=.01||Math.abs(c.y-roof.under)>=.01)
  },roof)
  await key('Control+z')
  await page.waitForFunction(covered,roof)
  await key('r')
  await key('Escape')
  await page.waitForFunction(t=>!lab.view.editor&&lab.game.time>t&&!lab.view.outside,paused)
  await key('r')
  await page.locator('#game-context[data-panel=backpack]').waitFor()
  await key('Enter');await key('ArrowRight');await key('Enter')
  await page.waitForFunction(()=>lab.view.editor&&lab.game.open.homestead.camps.length===1)
  await key('b')
  await page.waitForFunction(()=>!lab.view.editor)
  assert.deepEqual(errors,[])
  console.log('Catálogo, arraste, edição, rotação, cobertura de chuva e histórico OK')
}finally{await browser.close()}
