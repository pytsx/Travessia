import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
const output=process.env.VOXEL_PROOF||'dist/voxel-preview-proof';mkdirSync(output,{recursive:true})
const html=pathToFileURL(process.argv[2]).href
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const receiptPath=output+'/receipts.json',receipts=existsSync(receiptPath)?JSON.parse(readFileSync(receiptPath,'utf8')):[]
try{
 for(const mobile of (process.env.VOXEL_MOBILE_ONLY==='1'?[true]:process.env.VOXEL_DESKTOP_ONLY==='1'?[false]:[false,true])){
  const label=mobile?'mobile':'desktop',context=await browser.newContext(mobile?{viewport:{width:844,height:390},screen:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1}:{viewport:{width:1000,height:650}})
  const page=await context.newPage(),errors=[],network=[]
  page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE ERROR',String(e))})
  page.on('console',m=>{if(/GL_INVALID_|WebGL.*Error|THREE.WebGLProgram.*Error/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const shot=async name=>{
    for(let i=0;i<3;i++){
      try{await page.waitForTimeout(350);return await page.screenshot({path:output+'/'+label+'-'+name+'.jpg',quality:88})}
      catch(e){console.log('capture retry',name,i,String(e),errors);if(i===2)throw e}
    }
  }
  const state=()=>page.evaluate(()=>{const g=lab.game,p=g.p,v=g.voxelPreview;return {x:p.x,z:p.z,y:p.y+(p.support||0),yaw:p.yaw,pitch:p.pitch,grounded:p.grounded,revision:v.voxel.revision,stats:v.voxel.stats,tool:v.tool,time:g.time,result:v.lastResult,post:lab.view.display.postprocessing}})
  const waitGround=()=>page.waitForFunction(()=>window.lab?.game?.voxelPreview&&lab.game.p.grounded&&!document.getElementById('hud').hidden,{},{timeout:45000})
  const waitResult=(previous)=>page.waitForFunction(previous=>!!lab.game.voxelPreview.lastResult&&JSON.stringify(lab.game.voxelPreview.lastResult)!==previous,JSON.stringify(previous),{timeout:20000})
  const cdp=mobile?await context.newCDPSession(page):null
  let cursor={x:500,y:325}
  const touch=(type,pts=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts})
  async function button(name){if(mobile)await page.getByRole('button',{name,exact:true}).tap();else if(name==='Escavar'){await page.mouse.down();await page.mouse.up()}else if(name==='Preencher')await page.keyboard.press('KeyE');else if(name==='Ferramenta')await page.keyboard.press('KeyR');else if(name==='Pausa')await page.keyboard.press('Escape')}
  async function holdDig(){
    if(mobile){const b=await page.getByRole('button',{name:'Escavar',exact:true}).boundingBox();await touch('touchStart',[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}])}
    else await page.mouse.move(500,325),await page.mouse.down()
  }
  async function releaseDig(){if(mobile)await touch('touchEnd');else await page.mouse.up()}
  async function aim(yaw,pitch){
    if(mobile){
      for(let i=0;i<8;i++){
        const s=await state(),dy=yaw-s.yaw,dp=pitch-s.pitch
        if(Math.abs(dy)<.02&&Math.abs(dp)<.02)return
        const sensitivity=await page.evaluate(()=>lab.settings.sensitivity)
        const dx=Math.max(-165,Math.min(165,dy/(.004*sensitivity))),ddy=Math.max(-100,Math.min(100,-dp/(.004*sensitivity)))
        await touch('touchStart',[{x:580,y:165,id:2}]);await touch('touchMove',[{x:580+dx,y:165+ddy,id:2}]);await touch('touchEnd')
      }
    }else{
      // The pointer is positioned once before aiming; actual key pulses
      // adjust angle. Do not issue another mouse move on the action edge.
      for(const [axis,target,lo,hi] of [['yaw',yaw,'ArrowLeft','ArrowRight'],['pitch',pitch,'ArrowDown','ArrowUp']]){
        for(let i=0;i<7;i++){
          const s=await state(),delta=target-s[axis]
          if(Math.abs(delta)<.12)break
          const key=delta<0?lo:hi
          await page.keyboard.down(key)
          await page.waitForFunction(({axis,start,negative})=>negative?lab.game.p[axis]<start-.035:lab.game.p[axis]>start+.035,{axis,start:s[axis],negative:delta<0},{timeout:15000})
          await page.keyboard.up(key)
        }
      }
    }
  }
  const rayEndpoints=()=>page.evaluate(()=>{let g=lab.game,p=g.p,a=g.effectiveAim(),from={x:p.x,y:g.eye(p),z:p.z},to={x:p.x+8*Math.sin(a.yaw)*Math.cos(a.pitch),y:g.eye(p)+8*Math.sin(a.pitch),z:p.z-8*Math.cos(a.yaw)*Math.cos(a.pitch)};return {from,to}})
  const ray=endpoints=>page.evaluate(({from,to})=>lab.game.character.toolOcclusion(from,to,.02),endpoints)
  await page.goto(html);await page.getByRole('button',{name:'Prévia · superfície de areia'}).click();await waitGround()
  if(mobile){assert(await page.getByRole('button',{name:'Escavar',exact:true}).isVisible());assert(await page.getByRole('button',{name:'Ferramenta',exact:true}).isVisible())}
  const start=await state();await shot('sand-before')
  await holdDig();await waitResult(null)
  const sand=await state();assert.equal(sand.result.status,'committed');assert.equal(sand.result.workBudget,30000);assert(sand.result.effort.materials.some(m=>m.id==='river-sand'))
  await page.waitForFunction(t=>lab.game.time>=t+.35,sand.time,{timeout:15000});assert.equal((await state()).revision,sand.revision)
  await releaseDig();await shot('sand-dug')
  await button('Preencher');await waitResult(sand.result)
  let soil=await state()
  if(soil.result.status==='denied'){
    assert.equal(soil.result.reason,'insufficient-work');assert.equal(soil.revision,sand.revision)
    await button('Ferramenta');await page.waitForFunction(()=>lab.game.voxelPreview.tool.workBudget===1000000,{},{timeout:15000})
    await button('Preencher');await waitResult(soil.result);soil=await state()
  }
  assert.equal(soil.result.status,'committed',JSON.stringify(soil.result));assert(soil.result.effort.materials.some(m=>m.id==='dry-loam'))
  await shot('soil-filled')
  const save=await page.evaluate(()=>localStorage.getItem('travessia.voxel-material-preview.v1'))
  assert.equal(JSON.parse(save).revision,2)
  await button('Pausa');await page.getByRole('button',{name:'Voltar ao menu',exact:true}).click()
  await page.getByRole('button',{name:'Prévia · caverna de pedra'}).click();await waitGround()
  assert.equal(await page.evaluate(()=>JSON.stringify(lab.game.voxelPreview.voxel.snapshot())),save)
  const caveStart=await state();assert(caveStart.y>1&&caveStart.y<2)
  // Native cave entry opens a genuine covered passage on the same saved field.
  await shot('cave-entry')
  if(!mobile)await page.mouse.move(cursor.x,cursor.y);await aim(1.95,mobile?-.1:0);const aimed=await state(),endpoints=await rayEndpoints(),beforeRay=await ray(endpoints);console.log('actual aimed',JSON.stringify(aimed),beforeRay);assert(beforeRay)
  console.log(label,'aim',aimed.yaw,aimed.pitch,beforeRay)
  await shot('rock-before')
  await button('Escavar');await waitResult(null)
  const denied=await state(),deniedRay=await ray(endpoints)
  assert.equal(denied.result.status,'denied',JSON.stringify(denied.result));assert.equal(denied.result.reason,'insufficient-work')
  assert.equal(denied.result.workBudget,sand.result.workBudget);assert.equal(denied.result.effort.spentJ,0)
  assert(denied.result.effort.materials.some(m=>m.id==='fractured-scree'))
  assert.equal(denied.revision,aimed.revision);assert.deepEqual(denied.stats,aimed.stats)
  assert.equal(await page.evaluate(()=>JSON.stringify(lab.game.voxelPreview.voxel.snapshot())),save)
  assert(Math.abs(beforeRay.fraction-deniedRay.fraction)<.0005)
  await shot('rock-denied')
  await button('Ferramenta');await page.waitForFunction(()=>lab.game.voxelPreview.tool.workBudget===1000000,{},{timeout:15000})
  await button('Escavar');await waitResult(denied.result)
  const strong=await state();assert.equal(strong.result.status,'committed',JSON.stringify(strong.result));assert.deepEqual(strong.result.center,denied.result.center)
  assert.equal(strong.result.effort.requiredJ,denied.result.effort.requiredJ);assert.equal(strong.result.effort.spentJ,denied.result.effort.requiredJ)
  assert.equal(strong.revision,denied.revision+1)
  await page.waitForFunction(t=>lab.game.time>=t+.05,strong.time,{timeout:15000})
  const afterRay=await ray(endpoints);assert(!afterRay||afterRay.fraction>beforeRay.fraction+.03)
  await shot('rock-strong')
  // Actual KCC movement in the passage, not a debug position assignment.
  await aim(Math.PI/2,0)
  const preWalk=await state()
  if(mobile){
    const stick=await page.getByLabel('Mover',{exact:true}).boundingBox(),x=stick.x+stick.width/2,y=stick.y+stick.height/2
    await touch('touchStart',[{x,y,id:1}]);await touch('touchMove',[{x,y:y-30,id:1}])
    await page.waitForFunction(x=>lab.game.p.x>x+.8,preWalk.x,{timeout:20000});await touch('touchEnd')
  }else{
    await page.keyboard.down('KeyW');await page.waitForFunction(x=>lab.game.p.x>x+.8,preWalk.x,{timeout:20000});await page.keyboard.up('KeyW')
  }
  const moved=await state();assert(moved.grounded)
  const saved=await page.evaluate(()=>localStorage.getItem('travessia.voxel-material-preview.v1'))
  await page.reload();await page.getByRole('button',{name:'Prévia · caverna de pedra'}).click();await waitGround()
  assert.equal(await page.evaluate(()=>JSON.stringify(lab.game.voxelPreview.voxel.snapshot())),saved)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  const receipt={mobile,start,sand,soil,caveStart,aimed,endpoints,beforeRay,denied,deniedRay,strong,afterRay,moved,reopened:await state(),errors,network}
  receipts.push(receipt);writeFileSync(receiptPath,JSON.stringify(receipts,null,2))
  console.log('PASS',label,JSON.stringify({sand:sand.result,denied:denied.result,strong:strong.result,beforeRay,afterRay}))
  await context.close()
 }
}finally{await browser.close()}
