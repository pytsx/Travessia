// Authored, validated campaign imported through the normal file chooser.
// No gameplay state/HP setters, direct browser ticks or injected checkpoints.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {join,resolve} from 'node:path'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {spawnCharacter,fixedStep} from '@travessia/engine'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {blank,validate,makeWorld,simulate,studioSpec} from '../world.js'
import {characterPreset} from '../encounter-panel.js'
import {authorChapter} from '../authoring/chapters.js'
import {campaignData,checkCampaign,campaignVisit} from '../campaign.js'
import {defaultStudioSessionMenu} from '../session-menu-profile.js'
import {encounter} from '../encounter.js'
import {createNpcPatrolSession} from '../authoring/moving-npc.js'
import {createStudioPlayerSceneBinding} from '../player-scene-binding.js'
import {observeStudioPauseClock,observeStudioReplayClock} from './clock-pause-proof.mjs'

const project='core-host-death-proof',title='Prova de retorno'
function fixture(){
  const doc=blank()
  doc.playerSpawn={version:1,x:0,z:7,yaw:0}
  doc.sessionMenu={...defaultStudioSessionMenu,title}
  const e={id:1,kind:'actor',x:0,y:0,z:0,yaw:180,scale:1,solid:true}
  doc.entities.push(e)
  characterPreset(doc,e,'enemy',{name:'Sentinela',response:'chase',strike:100,range:4})
  authorChapter(doc,{type:'start',id:project,title,chapter:'Vigília'})
  authorChapter(doc,{type:'mission',title,chapter:'Vigília',
    mission:{title:'Alcance a saída',when:'reach',x:20,z:-20,radius:1,reward:'Luz',actor:0}})
  const validated=validate(doc)
  checkCampaign(campaignData(validated))
  return validated
}
await prepareCharacters()
const doc=fixture()

// An independent native fixture-admission check, not the browser lifecycle
// proof. The caller must explicitly choose this mode.
async function nativeFixtureOnly(){
  const visit=campaignVisit(campaignData(doc)),terrain=makeWorld(doc),sim=simulate(doc,terrain),field=terrain.field
  const binding=createStudioPlayerSceneBinding({sim,field,document:doc}),p=spawnCharacter(studioSpec,doc.playerSpawn)
  const combat=encounter(doc)
  let session
  try {
    session=await createNpcPatrolSession(doc,{sim,field,physics:binding.physics})
    let ticks=0
    while(ticks<1200&&combat.health('player')>0){
      binding.physics.sync(sim.colliders())
      binding.physics.step(p,fixedStep,{dx:0,dz:ticks<600?0:-.04})
      session.step(p,combat.defeated);combat.step(p,null,sim,field,session,visit.dormant);sim.step(fixedStep)
      if(ticks<600)assert.equal(combat.health('player'),100)
      ticks++
    }
    assert.equal(combat.health('player'),0);assert.ok(ticks>600&&ticks<1200);assert.equal(visit.done,false)
    console.log('Studio death authored native fixture only',JSON.stringify({ticks,health:combat.health('player'),player:{x:p.x,z:p.z,grounded:p.grounded},actor:sim.positions()[0]}))
  }finally{session?.dispose();binding.releasePhysics();sim.dispose();combat.dispose()}
}

async function browserProof(){
  const out=resolve(process.env.STUDIO_DEATH_DIR??'dist/studio-death-proof')
  await mkdir(out,{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
    args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
  const errors=[],network=[]
  async function open(file){
    const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
    p.setDefaultTimeout(90000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
    p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    await p.goto(pathToFileURL(resolve(file)).href)
    return p
  }
  const motion=p=>p.evaluate(()=>{
    const e=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud')
    return {tick:+e.dataset.tick,x:+e.dataset.x,z:+e.dataset.z,grounded:e.dataset.grounded==='true',
      visible:!e.hidden&&!h.hidden,hud:h.textContent}
  })
  const ready=p=>p.waitForFunction(()=>{
    const e=document.querySelector('#lab-player-motion'),h=document.querySelector('#journey-hud')
    return e&&!e.hidden&&h&&!h.hidden&&e.dataset.grounded==='true'&&h.textContent.includes('Vida 100')
  })
  const downloads=async(p,id,file)=>{
    const [d]=await Promise.all([p.waitForEvent('download'),p.locator(id).click()])
    await d.saveAs(file);return file
  }
  const save=async(p,name)=>readFile(await downloads(p,'#lab-save',join(out,name+'.json')),'utf8')
  const selection=p=>p.evaluate(()=>({selection:document.querySelector('#ws-list [data-entity][aria-current]')?.dataset.entity??null,
    chapter:document.querySelector('#lab-chapters [aria-current]')?.dataset.chapter??null,
    undo:!document.querySelector('#lab-undo').disabled,redo:!document.querySelector('#lab-redo').disabled}))
  const moveToDeath=async(p,published)=>{
    await p.locator('#lab-canvas').focus();await p.keyboard.down('w')
    try{
      await p.waitForFunction(isPublished=>isPublished?
        document.querySelector('#lab-panel').dataset.session==='replay'&&document.querySelector('#lab-session-menu-feedback')?.value.includes('Vida esgotada'):
        !document.querySelector('#ws').hasAttribute('data-play')&&/vida esgotada/i.test(document.querySelector('#lab-status').textContent),
        published,{timeout:60000})
    }finally{await p.keyboard.up('w')}
  }
  const rawSaves=p=>p.evaluate(id=>Object.fromEntries(Object.keys(localStorage).filter(k=>k.includes('campaign-'+id)).map(k=>[k,localStorage.getItem(k)])),project)
  try{
    const author=await open('dist/studio.html')
    await author.waitForSelector('#ws:not([inert])');await author.click('#ws-panels')
    const load=async(document,name)=>{
      await author.click('#ws-file')
      const [chooser]=await Promise.all([author.waitForEvent('filechooser'),author.click('#lab-open')])
      await chooser.setFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))})
      await author.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
      assert.equal(await author.locator('#lab-status[data-error]').count(),0)
    }
    // Keep the clock proof independent of any NPC approach or death timing.
    const clockDocument=validate({...blank(),playerSpawn:{version:1,x:0,z:6,yaw:0}})
    await load(clockDocument,'Pausa.json')
    const clockBaseline=await save(author,'clock-before')
    assert.deepEqual(JSON.parse(clockBaseline),{...clockDocument,models:{}})
    await author.click('#lab-play')
    await author.waitForSelector('#ws[data-play]')
    const pauseClock=await observeStudioPauseClock(author)
    let pauseReceipt
    try{
      await author.click('#ws-pause')
      await author.waitForFunction(()=>document.querySelector('#lab-run').textContent==='Executar')
      await pauseClock.paused()
      await author.click('#ws-pause')
      pauseReceipt=await pauseClock.resumed()
    }finally{await pauseClock.dispose()}
    await author.keyboard.press('Escape')
    await author.waitForSelector('#ws:not([data-play])')
    assert.equal(await author.evaluate(()=>document.activeElement.id),'lab-play')
    assert.equal(await save(author,'clock-after'),clockBaseline)
    await load(JSON.parse(clockBaseline),'Pausa-reaberta.json')
    assert.equal(await save(author,'clock-reopened'),clockBaseline)
    console.log('Studio native pause clock proof',JSON.stringify(pauseReceipt))

    await load(doc,'Vigilia.json')
    const baseline=await save(author,'author-before')
    assert.deepEqual(JSON.parse(baseline),{...doc,models:{}})
    const beforeSelection=await selection(author)
    await author.click('#lab-play');await ready(author)
    const authorStart=await motion(author);assert.equal(authorStart.visible,true)
    await moveToDeath(author,false)
    assert.deepEqual(await selection(author),beforeSelection)
    assert.equal(await save(author,'author-after-death'),baseline)
    const html=await downloads(author,'#lab-publish',join(out,'Vigilia.html'))
    await author.close()

    const game=await open(html)
    assert.deepEqual(await rawSaves(game),{})
    await game.locator('#lab-session-action-play').click();await ready(game)
    await game.locator('#journey-save').click()
    await game.waitForFunction(()=>document.querySelector('#journey-hud').textContent.includes('Partida salva'))
    const predecessor=await rawSaves(game),raw=Object.values(predecessor)
    assert.equal(raw.length,1)
    const saved=JSON.parse(raw[0]).payload.runtime
    assert.ok(saved?.time>=0)
    assert.equal(saved.combat.authority.entities.find(e=>e.id==='player').current.health,100)
    assert.ok(Math.hypot(saved.player.x-doc.playerSpawn.x,saved.player.z-doc.playerSpawn.z)<.1)
    await moveToDeath(game,true)
    const teardown=await game.evaluate(()=>({menu:document.querySelector('#lab-panel').dataset.session,
      motionHidden:document.querySelector('#lab-player-motion').hidden,hudHidden:document.querySelector('#journey-hud').hidden,
      canvasInert:document.querySelector('#lab-canvas').inert,feedback:document.querySelector('#lab-session-menu-feedback').value}))
    assert.deepEqual(teardown,{menu:'replay',motionHidden:true,hudHidden:true,canvasInert:true,
      feedback:'Vida esgotada. Jogue novamente para retomar a partida salva.'})
    assert.equal(await game.locator('#lab-session-action-play').textContent(),'Jogar novamente')
    assert.deepEqual(await rawSaves(game),predecessor)
    const priorTick=Math.round(saved.time*60),replayClock=await observeStudioReplayClock(game,priorTick)
    let replayReceipt
    try{
      await game.locator('#lab-session-action-play').click();await ready(game)
      replayReceipt=await replayClock.resumed()
    }finally{await replayClock.dispose()}
    const {first,later:resumed}=replayReceipt
    console.log('Studio native replay pose receipt',JSON.stringify({saved:{tick:priorTick,x:saved.player.x,z:saved.player.z},...replayReceipt,
      predecessorPreserved:JSON.stringify(await rawSaves(game))===JSON.stringify(predecessor)}))
    assert.ok(Number.isSafeInteger(first.tick)&&first.tick>=priorTick)
    assert.ok(Number.isSafeInteger(resumed.tick)&&resumed.tick>priorTick&&resumed.tick>first.tick)
    for(const row of [first,resumed]){
      assert.equal(row.phase,'playing')
      assert.equal(row.visible,true);assert.equal(row.grounded,true)
      assert.ok(row.hud.includes('Partida retomada')&&row.hud.includes('Vida 100'))
      assert.ok(Math.hypot(row.x-saved.player.x,row.z-saved.player.z)<.09)
    }
    assert.deepEqual(await rawSaves(game),predecessor)
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    await writeFile(join(out,'receipt.json'),JSON.stringify({pauseReceipt,clockBytesPreserved:true,authorStart,beforeSelection,authorBytesPreserved:true,teardown,
      predecessorPreserved:true,priorTick,resumed,replayReceipt,errors,network},null,2))
    console.log('Studio native campaign death and trusted replay PASS',JSON.stringify({priorTick:Math.round(saved.time*60),resumedTick:resumed.tick,authorBytesPreserved:true,predecessorPreserved:true}))
  }finally{await browser.close()}
}
if(process.argv.includes('--fixture-only'))await nativeFixtureOnly()
else await browserProof()
