import { installNativeSilentSink } from './native-audio-browser.mjs'
import {checkSemanticAudio} from './semantic-audio-browser.mjs'
import {checkNpcMemory} from './npc-memory-browser.mjs'
import {checkSceneAtmosphere} from '../../../tools/check-scene-atmosphere.mjs'
import { checkSwordContact } from './sword-contact-browser.mjs'
import { checkDiagnostics } from '../../../tools/check-diagnostics.mjs'
import { checkControlSession,checkPreferenceReload } from '../../../tools/control-session-browser.mjs'
import { checkLookTurn } from '../../../tools/check-look.mjs'
import { checkPost, watchWebGL, checkGL } from '../../../tools/check-post.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  // Pinned Playwright 1.56.1 supports an ephemeral CDP port; only the
  // double-tap worker opens a second local native target transport.
  cdpPort: 0,
  executablePath: process.env.CHROME_BIN || undefined,
  args: [
    '--remote-debugging-address=127.0.0.1',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    // Keep native WebAudio processing in CI, independent of the host's physical audio device.
    '--disable-audio-output',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 860, height: 520 }, offline: true })
  watchWebGL(page)
  await installNativeSilentSink(page)
  const issues = [], startedAt=Date.now()
  let phase='startup'
  const recordIssue=(message,location=null)=>{
    issues.push(message)
    console.error('Browser issue:',{phase,elapsedMs:Date.now()-startedAt,message,source:location?.url?.slice(0,120),line:location?.lineNumber,column:location?.columnNumber})
  }
  page.on('pageerror', (error) => recordIssue(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') recordIssue(m.text().slice(0, 400),m.location())
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url().slice(0, 180))
  })
  page.setDefaultTimeout(90000)
  const wait = (f) => page.waitForFunction(f, null, { polling: 100 })
  const click = async (title) =>
    page.getByRole('button', { name: title, exact: true }).evaluate((b) => b.click())
  const key = async (code) => page.keyboard.press(code)
  const playing = () =>
    wait(() => !document.querySelector('#hud').hidden && lab.game.mode === 'play')
  await page.goto(pathToFileURL('dist/test-index.html').href + '?fps=1')
  assert.deepEqual(await page.evaluate(()=>JSON.parse(document.querySelector('#neural').textContent)),{fixture:'deterministic-voice-v1'},'gameplay journey uses the explicit deterministic voice fixture')
  const credits = await page.locator('template').evaluate((t) => t.content.textContent)
  assert.match(credits, /three\.js authors/)
  // The procedural mesh replaced the character assets. Animation
  // channels and swimming clips still require accurate provenance.
  assert.match(credits, /Autor: Quaternius/)
  assert.match(credits, /As malhas são geradas pela Travessia/)
  assert.match(credits, /Universal Animation Library 1 Standard/)
  assert.match(credits, /Copyright The MediaPipe Authors/)
  assert.doesNotMatch(credits, /mantêm a malha, as normais/)
  await page.getByRole('button', { name: 'Campanha', exact: true }).click()
  await page.locator('#name').fill('Lívia')
  await page.evaluate(() => (lab.settings.quality = 0))
  await page.locator('#origin').selectOption('pull')
  // The sight-cone fixture below requires an actual dry, clear approach to
  // the native reinforcement. Random campaigns can spawn near a lake with
  // no dry candidate (seed 1947673426). Supply exactly one deterministic
  // native seed request for the UI's normal new-campaign path; restore the
  // original Crypto method immediately, and keep save/reopen verification.
  await page.evaluate(seed=>{
    const own=Object.getOwnPropertyDescriptor(crypto,'getRandomValues')
    const original=crypto.getRandomValues
    Object.defineProperty(crypto,'getRandomValues',{configurable:true,writable:true,value:function(array){
      const result=original.call(this,array)
      if(array instanceof Uint32Array&&array.length===1){
        array[0]=seed
        if(own)Object.defineProperty(crypto,'getRandomValues',own)
        else delete crypto.getRandomValues
        window.__campaignFixtureSeedConsumed=true
      }
      return result
    }})
  },42)
  await click('Iniciar campanha')
  phase='procedural narration'
  await wait(() => lab.audio.played.narration > 0 && document.querySelector('#loading').hidden)
  await key('Space')
  await playing()
  assert.deepEqual(await page.evaluate(()=>[lab.game.seed,window.__campaignFixtureSeedConsumed]),[42,true],'native UI campaign fixture seed')
  assert.equal(await page.evaluate(() => lab.settings.postprocessing && lab.view.display.postprocessing),true,'HDR is enabled at the first actual game scene')
  phase='dynamic voice fixture'
  try {
    await wait(() => lab.audio.played.dynamic > 0)
  } catch (error) {
    // Keep the original 90s condition. Surface the actual failure phase,
    // without dumping the voice payload, raw audio or player text.
    const state = await page.evaluate(() => ({
      mode: lab.game?.mode, entered: lab.game?.entered, time: lab.game?.time,
      narration: lab.audio.played.narration, dynamic: lab.audio.played.dynamic,
      speaking: lab.audio.speaking, token: lab.audio.token,
      context: lab.audio.ctx?.state, synthesis: lab.audio.synthesis,
      captionVisible: !document.querySelector('#sub').hidden,
      namedCaption: document.querySelector('#sub').textContent.includes('Lívia'),
    })).catch(() => ({ unavailable: true }))
    console.error('Diagnóstico da fala dinâmica offline:', state, issues.slice(0, 8))
    throw error
  }
  assert.match(await page.locator('#sub').textContent(), /Lívia/)
  const state = await page.evaluate(() => [lab.game.p.pitch, lab.audio.current.buffer.duration])
  assert.ok(Math.abs(state[0]) < 0.2, 'Câmera desviou ao capturar cursor')
  assert.ok(state[1] > 1, 'Sem fala dinâmica')
  await checkGL(page, 'view', 'Cena e nome')
  await checkNpcMemory(page)
  await checkSceneAtmosphere(page,'#world','divina-weather')
  assert.deepEqual(await page.evaluate(()=>{const city=[];lab.view.scene.traverse(o=>{if(o.name==='Cidadela')city.push(o.material.fog)});return city}),[true,true],'distant citadel uses world optical fog')
  console.log('Cena e nome encaminhado ao Worker de teste (PCM determinístico)', state)
  assert.equal(await page.evaluate(() => lab.audio.current.buffer.sampleRate), 22050)
  assert.deepEqual(await page.evaluate(()=>({
    native:lab.audio.ctx instanceof AudioContext,
    silent:lab.audio.ctx.sinkId?.type==='none',
    source:lab.audio.current instanceof AudioBufferSourceNode
  })),{native:true,silent:true,source:true},'fixture PCM still plays through native WebAudio')
  await checkSemanticAudio(page)
  assert.deepEqual(issues, [])
  phase='dialogue and campaign'
  const checkLook = async () =>
    assert.ok(
      await page.evaluate(() => {
        const p = lab.game.p,
          { yaw, pitch } = p
        const move = (dx, dy) =>
          document.querySelector('#world').dispatchEvent(
            new MouseEvent('mousemove', {
              bubbles: true,
              buttons: 0,
              movementX: dx,
              movementY: dy,
              clientX: 350,
              clientY: 250,
            }),
          )
        move(45, -40)
        const ok = p.yaw > yaw && p.pitch > pitch
        move(-45, 40)
        return ok && Math.abs(p.yaw - yaw) < 1e-6 && Math.abs(p.pitch - pitch) < 1e-6
      }),
      'Olhar com o mouse sem botão',
    )
  await page.waitForFunction(() =>
    document.querySelector('[data-travessia-fps]')?.textContent.includes('FPS méd.'),
  )
  await page.evaluate(() => {
    dispatchEvent(new KeyboardEvent('keydown', { code: 'F8' }))
    if (!document.querySelector('[data-travessia-fps]').hidden) throw Error('F8')
  })
  await checkLookTurn(page, 'view')
  await checkDiagnostics(page, 'divina-comedia')
  await wait(() => lab.audio.space?.room === 0.035)
  await checkLook()
  // Stop on the actual interaction prompt. The guide moves independently,
  // and software WebGL can delay the key-up by several simulation ticks.
  await page.evaluate(() => {
    const { guide, p } = lab.game
    p.yaw = Math.atan2(guide.x - p.x, p.z - guide.z)
    const observer = new MutationObserver(() => {
      if (lab.game.interact()?.o !== guide) return
      observer.disconnect()
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }))
    })
    observer.observe(document.querySelector('#game-context'), {attributes:true,attributeFilter:['data-focus']})
  })
  await page.keyboard.down('w')
  await wait(
    () => lab.game.interact()?.o === lab.game.guide && !!document.querySelector('#game-context').dataset.focus,
  )
  await page.keyboard.up('w')
  assert.ok(await page.evaluate(() => lab.game.p.z < 43))
  await key('e')
  await wait(() => lab.game.mode === 'talk')
  const before = await page.evaluate(() => {
    const a=lab.audio
    window.__dialogueVoiceFixture=[]
    a.worker.addEventListener('message',({data})=>{
      if(data.fixture==='deterministic-voice-v1')window.__dialogueVoiceFixture.push({id:data.id,text:data.text,speaker:data.speaker})
    })
    return {played:a.played.dynamic,requested:a.synthesis.requested}
  })
  await page.locator('#game-context[data-panel=dialogue]').waitFor()
  await key('Enter');await key('ArrowRight');await key('Enter')
  const request=await page.evaluate(()=>({id:lab.audio.synthesis.lastRequest,token:lab.audio.token,requested:lab.audio.synthesis.requested,
    text:document.querySelector('#game-context').dataset.message}))
  assert.equal(request.requested,before.requested+1,'dialogue answer requests exactly one dynamic utterance')
  assert.equal(request.id,request.token)
  assert.match(request.text,/nenhuma sombra/)
  try{
    await page.waitForFunction(({request,before})=>{
      const a=lab.audio
      return a.played.dynamic>before.played&&a.token===request.id&&a.synthesis.lastResponse===request.id&&
        window.__dialogueVoiceFixture.some(m=>m.id===request.id&&m.text===request.text)
    },{request,before},{polling:100})
  }catch(error){
    const state=await page.evaluate(()=>({token:lab.audio.token,played:lab.audio.played.dynamic,synthesis:lab.audio.synthesis,context:lab.audio.ctx?.state})).catch(()=>({unavailable:true}))
    console.error('Diagnóstico da resposta dinâmica de diálogo (fixture):',state,issues.slice(0,8));throw error
  }
  assert.match(await page.locator('#game-context').getAttribute('data-message'), /nenhuma sombra/)
  await key('Escape')
  const seed = await page.evaluate(() => lab.game.seed)
  await checkGL(page, 'view', 'Voz local')
  console.log('Diálogo e protocolo Worker/PCM de teste verificados; síntese real em etapa separada')
  await checkControlSession(page,{canvas:'world',forward:'z'})
  assert.deepEqual(issues, [])
  phase='free-mode and scenes'
  await key('p')
  await click('Voltar ao menu')
  await click('Campanha')
  await click('Continuar · Selva Escura')
  await wait(() => lab.film && document.querySelector('#loading').hidden)
  await key('Space')
  await playing()
  assert.equal(await page.evaluate(() => lab.game.data.name), 'Lívia')
  assert.equal(await page.evaluate(() => lab.game.seed), seed)
  const sceneId = await page.evaluate(() => {
    const g = lab.game
    const target = g.target
    Object.assign(g.p, { x: target.x, z: target.z })
    g.use()
    for (let i = 0; i < 90; i++) g.tick(1 / 60)
    const enemy = g.alive[0]
    if (!enemy?.posture) throw Error('Expected the real humanoid reinforcement')
    // Reinforcements spawn beyond the creature's three-metre sight range.
    // The new patrol must not become alert just because the camera sees it.
    g.tick(1 / 60)
    const far=Math.hypot(enemy.x-g.p.x,enemy.z-g.p.z)
    if(far<=3||enemy.awake||enemy.postureFrame.state!=='patrol')throw Error('Distant beast should remain passive: '+JSON.stringify({far,state:enemy.postureFrame.state,awake:enemy.awake}))
    // In this fixture, position the player near the real actor in a clear
    // sight-cone spot. Never set its awake flag or bypass the AI. This mirrors
    // the earlier test placement at the objective, and tests the new range.
    let near=null
    const candidates={sight:0,dry:0,free:0}
    for(const d of [2.35,2.55,2.15,1.85,1.5])for(const offset of [0,.25,-.25,.5,-.5,.75,-.75,1,-1,1.25,-1.25]){
      const yaw=enemy.yaw+offset,spot={x:enemy.x+Math.sin(yaw)*d,z:enemy.z-Math.cos(yaw)*d}
      const sight=g.canSee(enemy,spot),free=!g.obstructed(spot,spot,g.p.r),dry=g.field.depth(spot.x,spot.z)<.08
      candidates.sight+=Number(sight);candidates.free+=Number(free);candidates.dry+=Number(dry)
      if(!near&&sight&&free&&dry)near=spot
    }
    if(!near)throw Error('No clear nearby sight-cone fixture position '+JSON.stringify({seed:g.seed,enemy:[enemy.x,enemy.z,enemy.yaw],candidates}))
    Object.assign(g.p,{...near,y:0,vy:0,support:0,grounded:true,vx:0,vz:0})
    for(let i=0;i<35;i++)g.tick(1/60)
    g.p.yaw = Math.atan2(enemy.x - g.p.x, g.p.z - enemy.z)
    g.p.pitch=Math.atan2(g.eye(enemy)-g.eye(g.p),Math.hypot(enemy.x-g.p.x,enemy.z-g.p.z))
    if(!enemy.awake||!['alert','chase','attack'].includes(enemy.postureFrame.state))throw Error('Near beast did not detect via native AI: '+enemy.postureFrame.state)
    return lab.view.scene.uuid
  })
  await wait(() => lab.view.cast.slots.some((s) => s.actor?.awake && s.actor?.posture && s.group.parent && s.group.getObjectByName('Humano')))
  const {checkEncounterOrchestration}=await import('./encounter-orchestration-browser.mjs')
  await checkEncounterOrchestration(page)
  await page.evaluate(() => lab.game.hurt(lab.game.alive[0], 5000, true))
  await click('Retomar o capítulo')
  await wait(() => lab.film && document.querySelector('#loading').hidden)
  assert.deepEqual(
    await page.evaluate(() => [
      lab.view.scene.uuid,
      lab.game.mission.completed,
      lab.game.alive.length,
    ]),
    [sceneId, 1, 0],
  )
  await key('Space')
  await playing()
  assert.equal(await page.evaluate(() => {
    const {game,view}=lab
    return view.cast.pool.get(game.p)===view.cast.hero && game.friends.every((f,i)=>view.cast.pool.get(f)===view.cast.friends[i])
  }),true,'retry restored resident player and friend leases')
  await checkGL(page, 'view', 'Reforços')
  console.log('Reforços visíveis, etapas salvas e cena reutilizada após derrota')
  assert.equal(await page.locator('#spells .ability:visible').count(), 2)
  await key('u')
  await wait(() => document.querySelector('#panel').textContent.includes('Proficiência · 0/8 · 0 derrotas'))
  assert.equal(await page.getByRole('button', {name:'Evoluir Laço'}).count(),0)
  assert.deepEqual(
    await page.evaluate(() => [lab.game.book.rank('pull'), lab.game.book.sublevel('pull'), lab.game.book.progress('pull').defeats, lab.game.book.profile.points]),
    [1, 1, 0, 1],
  )
  await key('Escape')
  await playing()
  console.log('Escolha, persistência e consulta da proficiência por derrotas do Laço verificadas')
  await key('p')
  await click('Voltar ao menu')
  await page.evaluate(() => {
    document.querySelector('#world').requestPointerLock = undefined
  })
  await click('Modo livre')
  await click('Escolher destino')
  assert.equal(await page.locator('.card:enabled').count(), 8)
  await page
    .locator('.card')
    .nth(3)
    .evaluate((b) => b.click())
  await playing()
  assert.ok(
    await page.evaluate(
      () => lab.game.data.free && lab.game.boss.kind === 'Carcereiro' && !lab.game.target,
    ),
  )
  await wait(() => lab.audio.space?.room === 0.44)
  await checkLook()
  const {checkDoubleTapDash}=await import('./double-tap-browser.mjs')
  // Native input must arrive inside the actual 250ms window. Software HDR
  // readback can stall Chrome between trusted CDP events; isolate precisely
  // this timing-sensitive gesture with the real persistent off preference.
  // All default/HDR tests remain active and the user preference is restored.
  assert.equal(await page.evaluate(()=>lab.view.display.postprocessing),true)
  await key('b')
  assert.equal(await page.evaluate(()=>!lab.view.display.postprocessing&&!lab.settings.postprocessing),true)
  await checkDoubleTapDash(page)
  await key('b')
  assert.equal(await page.evaluate(()=>lab.view.display.postprocessing&&lab.settings.postprocessing&&JSON.parse(localStorage.getItem('comedia.settings')).postprocessing),true)
  await key('v')
  await wait(() => lab.view.outside && !lab.film)
  assert.ok(
    await page.evaluate(() => {
      const scene = lab.view.scene,
        hero = scene.getObjectByName('Peregrino')
      const hand = hero.getObjectByName('hand_r')
      const sword = hero.getObjectByName('Espada do peregrino')
      const center = hand.localToWorld(hand.position.clone().set(-0.048, 0.094, 0.005))
      const handle = sword.localToWorld(sword.position.clone().set(0, -0.134, 0))
      return (
        center.distanceTo(handle) < 0.001 &&
        hero.getObjectByName('Capuz').visible &&
        hero.getObjectByName('Humano') &&
        scene.getObjectByName('Firmamento') &&
        scene.getObjectByName('Water')?.material.uniforms.ice.value === 1 &&
        !scene.getObjectByName('Cordilheira') &&
        scene.fog?.isFogExp2 && Number.isFinite(scene.fog.density) &&
        scene.children.some((o) => o.isMesh && o.receiveShadow &&
          o.geometry?.attributes?.position?.count === lab.game.field.heights.length &&
          o.geometry.index?.count === lab.game.field.resolution**2*6) &&
        scene.getObjectByName('Visual river bank continuation') &&
        JSON.parse(localStorage.getItem('comedia.settings')).third
      )
    }),
  )
  await key('v')
  await wait(() => {
    const v=lab.view.cast.hero.run.viewmodel
    return !lab.view.outside && v.active && v.bones.hand_l.getWorldPosition(v.root.position.clone()).project(v.camera).y < -1
  })
  assert(
    await page.evaluate(() => {
      const hero = lab.view.scene.getObjectByName('Peregrino')
      const rig = hero.getObjectByName('Humano')
      const view = lab.view.cast.hero.run.viewmodel
      const drawn = view.root.children.filter(o => o.isSkinnedMesh && o.geometry.drawRange.count > 0)
      const hands = ['l','r'].map(side => view.bones['hand_'+side].getWorldPosition(view.root.position.clone()).project(view.camera))
      const hand = view.bones.hand_r, sword = view.root.getObjectByName('Espada do peregrino')
      const center = hand.localToWorld(hand.position.clone().set(-0.048, 0.094, 0.005))
      const handle = sword.localToWorld(sword.position.clone().set(0,-0.134,0))
      return view.active && view.camera.fov===62 &&
        center.distanceTo(handle)<.001 &&
        drawn.length===1 && drawn[0].geometry.drawRange.count<drawn[0].geometry.index.count &&
        rig.children.filter(o=>o.isSkinnedMesh).every(o=>o.layers.mask===0 && o.castShadow) &&
        hands[0].y < -1 && hands[1].x > .2 && hands[1].y < -.45 && hands[1].y > -1.05 && hands[1].z < 1 &&
        hero.getObjectByName('Capuz').visible // untouched world hierarchy for shadows
    }),
  )
  await checkGL(page, 'view', 'Braços em camada independente')
  async function checkDuel(stage) {
    await page.evaluate(() => {
      const g = lab.game,
        b = g.boss
      Object.assign(b, { x: g.p.x, z: g.p.z - 7 })
      g.damage(b, 5000, 'magia')
      b.duel.plan(g, b)
    })
    await wait(() => document.querySelector('#boss small').textContent.includes('FASE II'))
    assert.ok((await page.locator('#boss small').textContent()).includes(stage))
    await checkGL(page, 'view', stage)
  }
  await checkDuel('A couraça')
  await key('Tab')
  await page.locator('.map-grid canvas').waitFor()
  await click('Gerar outro terreno')
  const input = page.getByLabel('Seed do terreno')
  await input.fill('4294967296')
  await click('Gerar e explorar')
  await input.fill('803196')
  await click('Gerar e explorar')
  await playing()
  assert.equal(await page.evaluate(() => lab.game.seed), 803196)
  await checkGL(page, 'view', 'Carta, retorno')
  console.log('Carta, retorno à campanha e troca de seed verificados')
  await key('m')
  await page
    .locator('.card')
    .nth(6)
    .evaluate((b) => b.click())
  await playing()
  assert.equal(await page.evaluate(() => lab.game.boss.kind), 'Eco')
  await wait(() => lab.game.entered > 0.45)
  await page.mouse.move(400, 210)
  await page.mouse.wheel(0, -120)
  await wait(() => lab.game.p.equipped === 'drain')
  await page.mouse.wheel(0, 120)
  await wait(() => lab.game.p.equipped === 'sword')
  await key('2')
  await page.mouse.down({ button: 'right' })
  await wait(() => lab.game.p.charge > 0 || lab.game.p.heavy)
  await wait(() => lab.game.p.heavy)
  await page.mouse.up({ button: 'right' })
  assert.equal(
    await page.evaluate(
      () => lab.view.cast.hero.group.getObjectByName('Espada do peregrino').visible,
    ),
    false,
  )
  await key('3')
  assert.equal(
    await page.evaluate(() => lab.game.p.iceCD <= 0 && lab.game.p.equipped === 'ice'),
    true,
  )
  await page.mouse.click(400, 210)
  await wait(() => lab.game.p.iceCD > 0)
  assert.deepEqual(
    await page.evaluate(() => [
      JSON.parse(localStorage.getItem('comedia.1.campanha.lívia')).chapter,
      JSON.parse(localStorage.getItem('comedia.1.livre.lívia')).chapter,
    ]),
    [0, 6],
  )
  const previousCaptures = await page.evaluate(() => {
    const g = lab.game
    const x = 24
    Object.assign(g.p, {
      x,
      z: g.field.river(x),
      yaw: -Math.PI / 2,
      pitch: -0.34,
      y: 0,
      vy: 0,
      vx: 0,
      vz: 0,
    })
    return lab.view.scene.getObjectByName('Water').userData.captures
  })
  await wait(() => {
    const surface = lab.view.scene.getObjectByName('Water')
    return surface.material.uniforms.count.value > 0 && lab.game.p.x > 24.01
  })
  await page.waitForFunction(
    (n) => lab.view.scene.getObjectByName('Water').userData.captures > n,
    previousCaptures,
  )
  const captures = await page.evaluate(() => lab.view.animateLevel.daylight.captures)
  await page.waitForFunction((n) => lab.view.animateLevel.daylight.captures > n, captures)
  assert.ok(
    await page.evaluate(() => {
      const rig = lab.view.animateLevel.daylight
      const data = new Uint8Array(rig.fog.width * rig.fog.height * 4)
      lab.view.display.gl.readRenderTargetPixels(rig.fog, 0, 0, rig.fog.width, rig.fog.height, data)
      return (
        rig.map.depthTexture.isDepthTexture &&
        data.some((v, i) => i % 4 === 3 && v > 0) &&
        data.some((v, i) => i % 4 === 3 && v > data[i - 3])
      )
    }),
  )
  await checkGL(page, 'view', 'Correnteza, reflexos')
  console.log('Correnteza, reflexos e ondulações no rio. Cócito congelado.')
  await key('g')
  await key('g')
  await key('h')
  await page.evaluate(() => {
    const g = lab.game
    for (let i = 0; i < 165; i++) g.tick(1 / 60)
  })
  await page.waitForFunction(() => {
    const scene = lab.view.scene,
      water = scene.getObjectByName('Water').material.uniforms
    return (
      lab.game.climate.state.mode === 'storm' &&
      scene.getObjectByName('Rain').visible &&
      water.rain.value === 1 &&
      water.swell.value > 1.3 &&
      water.density.value === scene.fog.density
    )
  })
  console.log('Tempestade no navegador, gotas e ondas sincronizadas')
  // checkPost exercises the exact existing HDR pipeline from its off state.
  assert.equal(await page.evaluate(()=>lab.view.display.postprocessing),true)
  await key('b')
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('comedia.settings')).postprocessing),false)
  await checkPost(page, 'view')
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('comedia.settings')).postprocessing),false)
  await checkDuel('Galeria de espelhos')
  await checkSwordContact(page)
  const {checkProjectileRuntime}=await import('./projectile-runtime-browser.mjs')
  await checkProjectileRuntime(page)
  // A genuine defeat now unlocks a rank. Travel through the actual atlas to
  // the region with four ordinary resident actors, two victims and two
  // survivors for the repulsion/return assertions. Preserve the storm.
  await page.evaluate(()=>{lab.game.data.seeds[2]=234892})
  await key('m');await page.locator('.card').nth(2).evaluate(b=>b.click());await playing();await wait(()=>lab.game.i===2)
  await page.evaluate(()=>lab.game.climate.set('storm'));await wait(()=>lab.game.climate.state.rain>.5)
  const {checkRankVignette}=await import('./rank-vignette-browser.mjs')
  phase='rank ice'
  await checkRankVignette(page,undefined,{id:'ice',third:true})
  phase='rank fire'
  await checkRankVignette(page,undefined,{id:'fire',third:false})
  await checkPreferenceReload(page)
  assert.deepEqual(issues, [])
  console.log('Diálogo, pausa, retorno, atlas, perfis, chefes e magia offline OK')
} finally {
  await browser.close()
}
