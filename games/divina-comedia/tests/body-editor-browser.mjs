import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {installNativeSilentSink} from './native-audio-browser.mjs'

const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--disable-audio-output','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1210,height:815},offline:true})
  await installNativeSilentSink(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,400))})
  page.setDefaultTimeout(95000)
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click()
  const snapshot=()=>page.evaluate(()=>{
    const {game:g,view}=lab
    return {x:g.p.x,z:g.p.z,hp:g.p.hp,time:g.time,slots:view.cast.slots.length,
      model:g.p.bodyRecipe.model,seed:g.p.bodyRecipe.seed,height:g.p.bodyPhysics.height,r:g.p.r}
  })
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await click('Modo livre')
  await page.evaluate(()=>Object.assign(lab.settings,{quality:0,voices:true,vol:.65}))
  await click('Editar corpo')
  await page.selectOption('.tr-body .model','woman')
  const world=()=>page.evaluate(()=>{
    const {view}=lab
    const model=view.scene.getObjectByName('Peregrino · edição')
    const hero=view.cast.hero
    const position=model?.children[0]?.position
    return {canvas:document.querySelector('dialog #world')===view.gl.domElement,
      rig:!!model,live:hero.group.visible,location:position&&[position.x,position.z],
      player:[view.game.p.x,view.game.p.z]}
  })
  const beforePlay=await world()
  assert(beforePlay.canvas&&beforePlay.rig&&!beforePlay.live)
  assert.deepEqual(beforePlay.location,beforePlay.player)
  const idleFace=()=>page.evaluate(()=>{
    let skin
    lab.view.scene.getObjectByName('Peregrino · edição').traverse(o=>{if(o.units)skin=o})
    const weights=skin.morphTargetInfluences, channels=skin.morphTargetDictionary
    return {jaw:weights[channels.jaw],smile:weights[channels.expression_smile]}
  })
  await page.waitForFunction(()=>{
    let skin
    lab.view.scene.getObjectByName('Peregrino · edição')?.traverse(o=>{if(o.units)skin=o})
    const channels=skin?.morphTargetDictionary
    return channels&&skin.morphTargetInfluences[channels.jaw]>.05&&
      skin.morphTargetInfluences[channels.expression_smile]>.1
  },null,{timeout:25000,polling:'raf'})
  await page.mouse.move(1180,380)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  assert.deepEqual(await idleFace(),{jaw:0,smile:0})
  const layer=async id=>{
    await page.selectOption('.tr-body .layers',id)
    await page.waitForFunction(id=>document.querySelector('.tr-body')?.dataset.layer===id&&!document.querySelector('.tr-body .apply')?.disabled,id)
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await page.screenshot({path:'dist/layer-'+id+'.jpg',quality:90})
  }
  await layer('skeleton')
  await page.locator('input[name=height]').press('ArrowUp')
  await click('Desfazer')
  await layer('muscle')
  await page.locator('input[name=muscle]').press('ArrowLeft')
  await click('Desfazer')
  await layer('expression')
  for(const [id,value] of Object.entries({smile:'0.9',brow:'0.5',open:'0.25'}))
    await page.locator('input[name='+id+']').fill(value)
  const cues=await page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    let skin
    lab.view.scene.getObjectByName('Peregrino · edição').traverse(o=>{if(o.units)skin=o})
    return ['expression_smile','expression_brow','jaw'].map(k=>skin.morphTargetInfluences[skin.morphTargetDictionary[k]])
  })
  assert.deepEqual(cues,[.9,.5,.25])
  await page.screenshot({path:'dist/layer-smile.jpg',quality:92})
  await layer('flexors')
  const flexion=page.locator('input[name=flexion]')
  const response=()=>page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    const group=lab.view.scene.getObjectByName('Flexores anatômicos')
    const skin=group.parent.children.find(node=>node.units)
    const channels=skin.morphTargetDictionary
    return {radius:group.children[0].scale.x,jaw:skin.morphTargetInfluences[channels.jaw],
      weights:skin.units.map(u=>skin.morphTargetInfluences[channels[u.id]])}
  })
  await flexion.press('Home')
  const extended=await response()
  await flexion.press('End')
  const folded=await response()
  assert(folded.radius>extended.radius)
  assert(folded.weights[0]>extended.weights[0]&&folded.weights[2]>extended.weights[2])
  assert.equal(folded.weights[3],0)
  assert.equal(folded.jaw,0)
  await click('Girar à direita')
  await click('Girar à direita')
  await page.screenshot({path:'dist/layer-flexion.jpg',quality:92})
  // Same native actor, light, camera, angle and edit. Suppress only the four
  // corrective coefficients in the control draw, never the jaw or skeleton.
  await flexion.fill('90')
  await page.locator('input[name=muscle]').press('End')
  await layer('skin')
  await click('Tronco')
  await click('Perfil')
  await click('Girar à esquerda')
  await page.mouse.move(1170,715)
  const compare=async enabled=>{
    await page.evaluate(async enabled=>{
      const actor=lab.view.scene.getObjectByName('Peregrino · edição')
      let skin
      actor.traverse(node=>{if(node.units)skin=node})
      if(enabled)delete skin.syncMuscles
      else skin.syncMuscles=function(){
        for(const unit of this.units)this.morphTargetInfluences[this.morphTargetDictionary[unit.id]]=0
      }
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    },enabled)
    await page.screenshot({path:'dist/skin-flex-'+(enabled?'on':'off')+'.jpg',quality:96})
  }
  await compare(false)
  await compare(true)
  await click('Desfazer')
  await page.selectOption('.tr-body .motion','idle')
  await layer('soft')
  assert(!await page.evaluate(()=>!!lab.view.scene.getObjectByName('Flexores anatômicos')))
  await page.locator('input[name=fat]').press('ArrowRight')
  await click('Desfazer')
  await layer('physics')
  assert(await page.evaluate(()=>!!lab.view.scene.getObjectByName('Volumes anatômicos')))
  await layer('skin')
  assert(!await page.evaluate(()=>!!lab.view.scene.getObjectByName('Volumes anatômicos')))
  await layer('hair')
  await layer('clothes')
  await layer('final')
  await click('Proporções')
  await page.locator('.tr-body .guides[aria-pressed=true]').waitFor()
  await click('Rosto')
  await page.locator('.tr-body input[name=jaw]').waitFor()
  await click('Proporções')
  await page.locator('.tr-body .guides[aria-pressed=false]').waitFor()
  await click('Corpo')
  await click('Roupa')
  await page.selectOption('.tr-body .cut','travel')
  await click('Tecido 4')
  await click('Forro 3')
  await click('Acabamento 4')
  await click('Manto')
  await click('Receita')
  if(process.env.ANATOMY_PILOT){
    await click('Calibrar ombros e braços')
    await page.locator('.tr-body .shoulder-profile[aria-pressed=true]').waitFor()
    await page.screenshot({path:'dist/body-editor-shoulder.jpg',quality:91})
  }
  await page.fill('.tr-body .seed','817')
  await click('Gerar')
  await click('Fechar receita')
  await click('Aparência')
  await page.selectOption('.tr-body .haircut','fringe')
  await click('Cabelo 5')
  await click('Traços')
  await page.locator('input[name=earSize]').press('ArrowLeft')
  await click('Rosto')
  await page.locator('input[name=jaw]').press('ArrowRight')
  const grid=page.getByRole('slider',{name:'Tamanho da grade'})
  assert.equal(await grid.inputValue(),'3')
  await grid.press('ArrowLeft')
  assert.equal(await grid.inputValue(),'2')
  await grid.press('ArrowRight')
  await page.mouse.move(506,378)
  await page.locator('.tr-body .paint').waitFor()
  await page.mouse.down()
  await page.mouse.move(506,350,{steps:4})
  await page.mouse.up()
  await click('Desfazer')
  await click('Refazer')
  await page.mouse.move(22,30)
  await page.locator('.tr-body .paint').waitFor({state:'hidden'})
  await click('Aplicar corpo')
  await click('Escolher destino')
  await page.locator('#panel .card').first().click()
  await page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
  await page.evaluate(()=>lab.audio.say('Mapa, bolo, pipa. Vamos em frente.',lab.game.guide.face))
  await page.waitForFunction(()=>{
    const {audio,game,view}=lab
    const speech=audio.speech()
    if(!speech?.articulation||speech.articulation.jaw<.1)return false
    const cast=view.cast, guide=game.guide
    const slot=cast.pool.get(guide)??cast.pool.acquire(guide)
    if(!slot)return false
    cast.show(slot,guide,view.age,true,true,speech)
    const jaw=slot.run.articulated?.features?.jaw
    return jaw?.morphTargetInfluences[0]===speech.articulation.jaw
  },null,{timeout:20000,polling:'raf'})
  await page.evaluate(()=>lab.audio.silence())
  await page.keyboard.press('Escape')
  await click('Editar corpo')
  const during=await world()
  assert(during.canvas&&during.rig&&!during.live)
  assert.deepEqual(during.location,during.player)
  assert(await page.evaluate(()=>lab.view.scene===lab.view.cast.scene&&lab.view.game===lab.game))
  await page.screenshot({path:'dist/body-editor-world.jpg',quality:90})
  const saved=await page.evaluate(()=>lab.view.cast.hero.run.articulated.source.recipe)
  assert.equal(saved.referenceProfile,process.env.ANATOMY_PILOT?'shoulder-v1':undefined)
  assert.deepEqual(saved.outfit,{cut:'travel',hood:false,cape:false,fabric:'#274e74',lining:'#322541',trim:'#d4d8dd'})
  assert.equal(saved.look.style,'fringe')
  assert.equal(saved.look.hair,'#bd9055')
  const before=await snapshot()
  assert.equal(before.seed,817)
  assert.equal(await page.evaluate(()=>lab.game.data.bodyRecipe.sculpt.length),1)
  assert.equal(before.model,'woman')
  await click('Roupa')
  assert.equal(await page.inputValue('.tr-body .cut'),'travel')
  await click('Capuz')
  await click('Tecido 2')
  await click('Sortear')
  await click('Cancelar')
  await page.waitForSelector('.tr-body',{state:'detached'})
  assert.deepEqual(await page.evaluate(()=>lab.game.data.bodyRecipe),saved)
  assert(await page.evaluate(()=>!lab.view.scene.getObjectByName('Peregrino · edição')&&lab.view.cast.hero.group.visible))
  await click('Editar corpo')
  await click('Receita')
  assert.equal(await page.inputValue('.tr-body .seed'),'817')
  assert.deepEqual(await snapshot(),before)
  await page.selectOption('.tr-body .model','man')
  await page.fill('.tr-body .seed','33')
  await click('Gerar')
  await click('Fechar receita')
  await click('Roupa')
  await page.selectOption('.tr-body .cut','ceremony')
  await click('Tecido 5')
  await click('Capuz')
  await click('Aplicar corpo')
  await page.waitForSelector('.tr-body',{state:'detached'})
  const after=await snapshot()
  for(const key of ['x','z','hp','time','slots'])assert.equal(after[key],before[key])
  assert.equal(after.model,'man')
  assert.equal(after.seed,33)
  assert.notEqual(after.r,before.r)
  assert.notEqual(after.height,before.height)
  await click('Continuar')
  await page.waitForFunction(t=>lab.game.time>t+.2,after.time)
  await page.reload()
  await click('Modo livre')
  await click(/^Editar corpo/)
  await click('Receita')
  assert.equal(await page.inputValue('.tr-body .seed'),'33')
  assert.equal(await page.inputValue('.tr-body .model'),'man')
  await click('Fechar receita')
  await click('Roupa')
  assert.equal(await page.inputValue('.tr-body .cut'),'ceremony')
  assert.equal(await page.locator('.tr-body .hood').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('.tr-body .fabric4').getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
  console.log('Divina · criação, cancelamento, edição durante a pausa, retomada e persistência OK')
}finally{await browser.close()}
