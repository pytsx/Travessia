// Native offline check of real Divina input, accepted projectile identity and
// the actual Studio projectile UI. Optional baseline checks gameplay outcomes
// on the pre-runtime build without requiring the new event observation port.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { prepareContactArena } from '../games/divina-comedia/tests/sword-contact-browser.mjs'
import { installNativeSilentSink } from '../games/divina-comedia/tests/native-audio-browser.mjs'
const baseline=process.argv.includes('--baseline')
const build=process.env.PROJECTILE_BUILD??'dist'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const report={},errors=[],external=[]
async function page(size){
  const p=await browser.newPage({viewport:size,offline:true});p.setDefaultTimeout(120000)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
  p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
  return p
}
try{
  if(!process.argv.includes('--studio-only')){
    const p=await page({width:860,height:520});await installNativeSilentSink(p)
    await p.goto(pathToFileURL(build+'/test-index.html').href)
    await p.waitForFunction(()=>window.lab)
    await p.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.evaluate(data=>{void lab.begin(data)},{...fresh('Projétil nativo',true),chapter:6,seeds:{6:234896}})
    await p.waitForFunction(()=>lab.game?.i===6&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
    const box=await p.locator('#world').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2
    for(const mode of ['actor','wall','expired','reflection']){
      const targetId=await p.evaluate(prepareContactArena,{walled:mode==='wall'})
      await p.evaluate(({mode,targetId})=>{
        const g=lab.game,target=g.mobs.find(m=>m.id===targetId),p=g.p
        g.book.cooldowns.clear();p.mana=100;p.energy=100;p.wait=0;p.hurt=0;p.cast=0;p.pitch=-.10
        p.wardUntil=0;p.mirror=false;g.hitFocus.reset();g.playerImpacts.length=0
        if(mode!=='reflection'){target.z=39;g.equip('fire')}
        else {target.z=41.5;g.equip('sword')}
        const events=[],native=[]
        const old=g.onProjectileEvent,magic=lab.view.magic,oldSparks=magic.sparks
        const probe={target,events,native,shot:null,old,oldSparks,magic,parries:g.data.parries,spells:g.data.spells}
        g.onProjectileEvent=e=>{old?.(e);events.push(e)}
        magic.sparks=function(field,data){
          if(data.at===probe.shot)native.push({kind:data.kind,world:!!data.at.from,finite:Number.isFinite(data.at.y)})
          return oldSparks.call(this,field,data)
        }
        probe.cleanup=()=>{g.onProjectileEvent=old;magic.sparks=oldSparks}
        window.__projectileProof=probe
      },{mode,targetId})
      if(mode==='reflection'){
        await p.mouse.move(x,y);await p.mouse.down({button:'right'})
        await p.waitForFunction(()=>lab.game.p.shield)
        await p.evaluate(()=>{const g=lab.game,q=window.__projectileProof;g.shoot(q.target,g.p,'enemy',10);q.shot=g.shots.at(-1)})
      }else{
        // Genuine canvas mouse action; capture the actual emitted object before
        // the next simulation step can consume it (even behind a wall).
        await p.evaluate(mode=>{
          const g=lab.game,q=window.__projectileProof,old=g.shoot
          g.shoot=function(...args){const result=old.apply(this,args);q.shot=g.shots.at(-1);if(mode==='expired')q.shot.life=1/120;return result}
          const original=q.cleanup;q.cleanup=()=>{g.shoot=old;original()}
        },mode)
        await p.mouse.click(x,y)
      }
      try{
        await p.waitForFunction(()=>{const g=lab.game,q=window.__projectileProof;return q.shot&&!g.shots.includes(q.shot)})
        const result=await p.evaluate(()=>{
          const g=lab.game,q=window.__projectileProof
          return {damage:500-q.target.hp,hp:g.p.hp,maxHp:g.p.max,spells:g.data.spells-q.spells,parries:g.data.parries-q.parries,
            events:q.events.map(e=>({type:e.type,reason:e.reason,contactId:e.contactId,projectileId:e.projectileId,
              same:e.projectile===q.shot,point:!!e.point&&Object.isFrozen(e.point)})),native:q.native}
        })
        if(mode==='reflection'){
          assert.equal(result.hp,result.maxHp);assert.equal(result.parries,1);assert.equal(result.damage,10)
          if(!baseline){assert.equal(result.events.length,2);assert.equal(result.events[0].type,'reflected');assert.equal(result.events[1].reason,'actor');assert.equal(result.events[0].projectileId,result.events[1].projectileId)}
        }else{
          assert.equal(result.spells,1);assert.equal(result.damage>0,mode==='actor')
          if(!baseline){assert.equal(result.events.length,1);assert.equal(result.events[0].reason,mode)}
        }
        if(!baseline)assert(result.events.every(e=>e.same&&e.point))
        assert(result.native.some(r=>r.world&&r.finite),'actual particle adapter received projectile object')
        report[mode]=result;console.log(mode,result)
      }finally{
        if(mode==='reflection')await p.mouse.up({button:'right'})
        await p.evaluate(()=>{window.__projectileProof?.cleanup();delete window.__projectileProof})
      }
    }
    assert.equal(await p.evaluate(()=>{const gl=lab.view.gl.getContext();return gl.getError()===0&&!gl.isContextLost()}),true)
    await p.close()
  }
  if(!process.argv.includes('--divina-only')){
    const p=await page({width:1280,height:800})
    await p.goto(pathToFileURL(build+'/test-studio.html').href)
    await p.locator('#lab-status').getByText(/Plano de 64/).waitFor()
    await p.click('[data-add="ball"]');await p.locator('#lab-canvas').click({position:{x:640,y:369}})
    assert.match(await p.locator('#lab-selection option:checked').textContent(),/Esfera/)
    await p.click('#lab-fire')
    await p.waitForFunction(()=>document.querySelector('#lab-metrics').textContent.includes('impacto em Esfera física'))
    const result=await p.locator('#lab-metrics').textContent()
    assert.match(result,/0 em voo · 1\/1 impactos/)
    await p.click('#lab-run');await p.click('#lab-reset')
    assert.match(await p.locator('#lab-metrics').textContent(),/0 em voo · 0\/0 impactos/)
    report.studio=result;await p.close()
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  console.log('Native projectile runtime PASS',JSON.stringify(report))
}finally{await browser.close()}
