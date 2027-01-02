import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {installNativeSilentSink} from './native-audio-browser.mjs'

const output='output/playwright/open-world'
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--disable-audio-output','--enable-webgl','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1152,height:720},offline:true})
  await installNativeSilentSink(page)
  page.setDefaultTimeout(90000)
  const errors=[]
  page.on('pageerror',e=>{console.error(e.stack?.slice(0,700));errors.push(e.message)})
  page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,500));console.error(errors.at(-1))}})
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click()
  const snap=name=>page.screenshot({path:output+'/'+name+'.jpg',quality:88})
  const play=()=>page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
  const key=k=>page.keyboard.press(k)
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await click('Mundo aberto')
  await page.evaluate(()=>{
    lab.settings.quality=0
    const original=crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues=value=>{
      if(value instanceof Uint32Array&&value.length===1){value[0]=234890;crypto.getRandomValues=original;return value}
      return original(value)
    }
  })
  await click('Entrar na Selva')
  await page.waitForFunction(()=>document.querySelector('#loading').hidden)
  assert.equal(await page.evaluate(()=>!!lab.game?.open),true)
  await play()
  await snap('valley')
  // Reproduce the stopped frame on real vegetation, with rendering and
  // native character contacts active, then walk through the first seam.
  const when=await page.evaluate(()=>{
    const g=lab.game,tile=g.field.tiles.get('0,66')
    const b=tile.bushes.find(b=>!g.obstacles.some(o=>Math.hypot(b.x-o.x,b.z-o.z)<o.r+.8))
    Object.assign(g.p,{x:b.x,z:b.z,y:0,support:0})
    return g.time
  })
  await page.waitForFunction(t=>lab.game.time>t+.25&&lab.game.vegetationResponse.stats.contactCount>0,when)
  await page.evaluate(()=>Object.assign(lab.game.p,{x:0,z:5243,yaw:0,pitch:0,y:0,support:0}))
  await page.waitForFunction(()=>[...lab.game.field.queued.values()].filter(j=>j.complete).length>=3)
  await page.keyboard.down('w')
  await page.waitForFunction(()=>lab.game.open.tz===65)
  await page.keyboard.up('w')
  await page.evaluate(()=>Object.assign(lab.game.p,{x:0,z:5243,yaw:0,pitch:0,y:0,support:0,vx:0,vz:0}))
  // Place the synthetic pointer before staging the aim. Moving it while
  // pointer lock is active otherwise moves the player's view as well.
  await page.mouse.move(576,360)
  const tree=await page.evaluate(()=>{
    const g=lab.game,models=new Set()
    lab.view.scene.traverse(m=>{
      if(m.userData.campaignTree)models.add(m.userData.campaignTree.id)
      if(m.name.startsWith('spark-'))throw Error('Synthetic pickup')
    })
    const trunk=g.open.nodes.filter(o=>o.kind==='tree'&&Math.abs(o.x)<15&&Math.abs(o.z-g.p.z)<15)
      .sort((a,b)=>a.r-b.r)[0]
    Object.assign(g.p,{x:trunk.x,z:trunk.z+1.55,yaw:0,pitch:-.19,y:0,support:0})
    return {id:trunk.id,models:[...models].sort()}
  })
  assert.deepEqual(tree.models,['forest_oak_mature','forest_oak_young'])
  await page.waitForFunction(id=>lab.game.interact(true)?.o.id===id,tree.id)
  await snap('tree')
  const pressMouse = async button => {
    await page.mouse.down({button})
    await page.mouse.up({button})
  }
  await pressMouse('right')
  await play()
  await snap('tree-intent')
  await pressMouse('left')
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('fornece lenha'))
  await play()
  assert.equal(await page.evaluate(id=>lab.game.open.level.damage[id],tree.id),undefined)
  await page.mouse.down()
  await page.waitForFunction(()=>lab.game.open.state.wood===2)
  await page.mouse.up()
  await page.waitForFunction(()=>!lab.game.open.falling.size)
  assert.equal(await page.evaluate(id=>lab.game.obstacles.some(o=>o.id===id),tree.id),false)
  await snap('clearing')
  await page.evaluate(()=>Object.assign(lab.game.p,{x:0,z:5243,y:0,support:0,pitch:-.43,yaw:0}))
  await page.waitForFunction(()=>lab.game.p.grounded&&lab.game.open.state.saplings===1)
  await key('r')
  await page.locator('#game-context[data-panel=backpack]').waitFor()
  await page.waitForFunction(()=>!document.pointerLockElement)
  await snap('backpack-slots')
  await page.mouse.click(532,350)
  await page.locator('#game-context[data-panel=placement]').waitFor()
  await page.mouse.click(3,3)
  assert.equal(await page.locator('#game-context').getAttribute('data-panel'),'placement')
  assert.equal(await page.evaluate(()=>lab.game.open.state.saplings),1)
  const plantingPoint=()=>page.evaluate(()=>{
    const {game,cam}=lab.view,{p,field,open}=game
    for(const [dx,dz] of [[0,1.9],[.5,2.2],[-.5,2.2],[1,2.4],[-1,2.4]]){
      const x=p.x+dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw)
      const z=p.z+dx*Math.sin(p.yaw)-dz*Math.cos(p.yaw)
      if(open.previewPlant({x,z}))continue
      const point=cam.position.clone().set(x,field.height(x,z),z).project(cam)
      if(Math.abs(point.x)<.95&&Math.abs(point.y)<.95)return [(1+point.x)*innerWidth/2,(1-point.y)*innerHeight/2]
    }
    throw Error('Nenhum ponto de plantio visível no cenário de teste')
  })
  await page.mouse.move(...await plantingPoint())
  await page.waitForFunction(()=>document.querySelector('#game-context').dataset.focus==='Plantar muda · 1 muda')
  await snap('plant-preview')
  await page.mouse.click(...await plantingPoint())
  await play()
  await page.waitForFunction(()=>lab.game.open.growing.length===1)
  await snap('sapling')
  await page.evaluate(()=>{lab.game.open.state.time+=lab.game.field.spec.daySeconds/2})
  await page.waitForFunction(()=>lab.game.open.growing[0]?.scale>.5)
  await snap('young-tree')
  await page.evaluate(()=>{lab.game.open.state.time+=lab.game.field.spec.daySeconds/2})
  await page.waitForFunction(()=>lab.game.open.growing.length===0)
  await snap('grown-tree')
  // Admit a second seedling to exercise the direct catalogue drop as well.
  const second=await page.evaluate(()=>{
    const {game:g}=lab
    Object.assign(g.p,{x:0,z:5243,y:0,support:0,pitch:-.43,yaw:Math.PI})
    g.open.state.saplings=1
    lab.view.follow.reset()
    return g.time
  })
  await page.waitForFunction(t=>lab.game.p.grounded&&lab.game.time>t+.2,second)
  const drop=await plantingPoint()
  await key('r')
  await page.locator('#game-context[data-panel=backpack]').waitFor()
  await page.waitForFunction(()=>!document.pointerLockElement)
  await page.mouse.move(532,350)
  await page.mouse.down()
  await page.mouse.move(...drop,{steps:7})
  await page.locator('#game-context[data-panel=placement]').waitFor()
  await page.waitForFunction(()=>document.querySelector('#game-context').dataset.focus==='Plantar muda · 1 muda')
  assert.equal(await page.evaluate(()=>lab.game.open.state.saplings),1)
  await page.mouse.up()
  await play()
  assert.equal(await page.evaluate(()=>lab.game.open.state.saplings),0)
  // Look along the former 64 m cut, then along a current sector boundary.
  for(const [x,z,name] of [[64,34,'former-edge'],[40,5258,'continuous']]){
    await page.evaluate(({x,z})=>Object.assign(lab.game.p,{x,z,yaw:0,pitch:-.16,y:0,support:0}),{x,z})
    await page.waitForFunction(z=>Math.abs(lab.game.open.tz*80-z)<=40&&lab.game.p.grounded,z)
    await snap(name)
  }
  await page.evaluate(()=>Object.assign(lab.game.p,{x:0,z:5243,yaw:0,pitch:0,y:0,support:0}))
  await page.waitForFunction(()=>lab.game.open.tx===0&&lab.game.p.grounded)
  console.log('coleta e continuidade')
  await key('Tab');await page.locator('.map-grid canvas').waitFor()
  await snap('chart')
  await click('Ver dimensão');await snap('dimension')
  await click('Ver arredores')
  await click(/Cabana mais próxima/)
  await play()
  await key('r');await snap('backpack');await key('Escape');await play()
  await page.evaluate(()=>{
    const g=lab.game,w=g.open
    const h=w.homes.find(h=>h.school.name==='Alba')
    Object.assign(g.p,{x:h.x,z:h.z+10,y:0,yaw:0,pitch:-.09})
    w.state.ore[0]=4;g.book.profile.practice.fire=8
  })
  await page.waitForFunction(()=>lab.game.open.witches.length>0)
  await snap('cabin')
  await page.evaluate(()=>{
    const g=lab.game,w=g.open.witches[0]
    Object.assign(g.p,{x:w.x,z:w.z+1.2,yaw:0})
  })
  await page.waitForFunction(()=>lab.game.interact()?.o?.witch)
  await key('e')
  await page.locator('#game-context[data-panel=witch]').waitFor()
  await snap('lesson')
  await key('Enter');await key('ArrowRight');await key('Enter')
  assert.equal(await page.evaluate(()=>lab.game.book.rank('fire')),2)
  await page.waitForFunction(()=>lab.rankQueued)
  await page.waitForFunction(()=>!lab.rankQueued)
  await play()
  // Use the test harness to shorten kilometres and boss health only.
  // Interaction, native collision, scene exchange and storage are live.
  for(let i=0;i<8;i++){
    await page.evaluate(()=>{Object.assign(lab.game.p,{x:0,z:-24,y:0,support:0,yaw:0,pitch:0})})
    if([1,3,6].includes(i)){
      await page.waitForFunction(()=>lab.game.interact()?.o.kind==='altar')
      await key('e')
    }
    await page.waitForFunction(()=>!!lab.game.boss)
    console.log('guardian',i)
    if(i===0||i===7)await snap('guardian-'+i)
    await page.evaluate(()=>{
      const g=lab.game
      for(let i=0;g.boss&&i<10;i++)g.damage(g.boss,10000,'espada')
      g.open.state.ore[g.i]=4;g.open.forge()
      Object.assign(g.p,{x:0,z:-54,y:0,support:0})
    })
    if(i===7)break
    await page.waitForFunction(()=>lab.game.interact()?.o?.direction===1)
    await key('e')
    await page.waitForFunction(n=>lab.game.i===n,i+1)
    await play()
    if(i===0)await snap('arrival')
  }
  for(let i=7;i>0;i--){
    await page.evaluate(()=>{Object.assign(lab.game.p,{x:5584,z:5243,y:0,support:0})})
    await page.waitForFunction(()=>lab.game.interact()?.o?.direction===-1)
    await key('e')
    await page.waitForFunction(n=>lab.game.i===n,i-1)
    await play()
  }
  await key('p');await click('Voltar ao menu')
  await click('Mundo aberto');await click(/Continuar · Selva Escura/);await play()
  assert.equal(await page.evaluate(()=>lab.game.open.completed&&!lab.game.boss&&lab.game.book.rank('fire')===2),true)
  assert.equal(await page.evaluate(()=>lab.game.open.state.seals.length),8)
  assert.equal(await page.evaluate(()=>lab.game.open.level.plants.length),2)
  assert.equal(await page.evaluate(id=>lab.game.open.level.picked[id],tree.id),true)
  assert.deepEqual(errors,[])
  console.log('Mundo aberto · interface, bruxa, guardiões, 14 travessias e retomada OK')
}finally{await browser.close()}
