import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { installNativeSilentSink } from '../games/divina-comedia/tests/native-audio-browser.mjs'

const dir='dist/articulated'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
try {
  const page=await browser.newPage({offline:true,viewport:{width:960,height:660}})
  page.setDefaultTimeout(120000)
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await installNativeSilentSink(page)
  const live=process.argv.includes('--live')
  await page.goto(pathToFileURL('dist/test-index.html').href+'?trial=body'+(live?'&articulated=1':''))
  await page.waitForFunction(()=>window.lab && window.inspectBody)
  await page.evaluate(()=>{
    Object.assign(lab.settings,{quality:0,motion:false,vol:0,music:0,voices:false,third:true})
    document.querySelector('#world').requestPointerLock=undefined
  })
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  const seed=234896
  await page.evaluate(data=>{void lab.begin(data)},{...fresh('Corpo',true),chapter:0,seeds:{0:seed}})
  await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
  if(process.argv.includes('--motion')){
    const result=await page.evaluate(()=>window.reviewSocial({x:13.5,z:14.5,yaw:Math.PI}))
    for(const f of result.frames){
      await writeFile(dir+'/'+f.style+'-'+f.tick+'.jpg',Buffer.from(f.image.split(',')[1],'base64'))
      delete f.image
    }
    console.log(result.frames)
    await writeFile(dir+'/social.json',JSON.stringify({seed,...result},null,2))
    assert.deepEqual(errors,[])
    assert.deepEqual(result.before,result.after)
    assert.ok(result.grounded && result.frames.length===8 && result.frames.every(s=>s.feet===2&&s.margin>.02))
  }else if(live) {
    const route=await page.evaluate(()=>{
      const g=lab.game,cast=lab.view.cast,p=g.p,hero=cast.hero
      Object.assign(p,{x:13.5,z:14.5,yaw:Math.PI,y:0,vy:0,grounded:true,support:0,moving:0})
      hero.run.reset()
      const root=hero.group.getObjectByName('Humano')
      let tick=0, active=0, grounded=0, peak=0
      function show(full=true){
        cast.show(hero,p,1+(++tick)/60,full)
        return root.userData.bodyFrame
      }
      const times=[]
      for(let i=0;i<90;i++){
        const speed=i<24?0:i<50?1.2:i<68?3.6:0
        if(i>68)p.yaw+=.015
        g.character.step(p,1/60,{dx:0,dz:speed/60})
        const start=performance.now(),f=show()
        times.push(performance.now()-start)
        if(p.grounded)grounded++
        if(f){
          active++
          for(const c of f.contacts)if(c.planted)peak=Math.max(peak,Math.abs(c.signed))
        }
      }
      const first=show(false)
      p.shield=true
      const guard=show()
      p.shield=false
      p.swing=.15
      const attack=show()
      p.swing=0
      p.grounded=false
      const air=show()
      p.grounded=true
      const land=show()
      times.sort((a,b)=>a-b)
      return {active,grounded,peak,first:!!first,guard:!!guard,attack:!!attack,air:!!air,
        land:!!land,p50:times[45],p95:times[85]}
    })
    console.log(route)
    const actions=await page.evaluate(()=>window.auditBodyActions())
    await writeFile(dir+'/actions.json',JSON.stringify(actions,null,2))
    console.log(actions)
    assert.deepEqual(actions.after,actions.before)
    assert.ok(actions.locked)
    assert.ok(actions.sword.every(s=>s.tip<.001&&s.base<.001))
    assert.ok(actions.palms.every(s=>s.span>.01&&Number.isFinite(s.span)))
    await writeFile(dir+'/route.json',JSON.stringify(route,null,2))
    const animal=await page.evaluate(()=>{
      const {game:g,view:v}=lab
      const m=g.alive.find(m=>m.creatureVisualKey&&!m.boss)
      const slot=v.cast.pool.get(m)??v.cast.pool.acquire(m)
      const original=[m.x,m.z,m.hp,m.postureDistance]
      const snapshots=[]
      const pictures={}
      for(const [label,x,z] of [['slope',13.5,14.5],['bank',-3.6,8.8],['clearing',0,43]]){
        const actor={...m,x,z,y:0,vy:0,grounded:true,wind:0,hurt:0,stun:0,swing:0,deck:0,support:0}
        for(let i=0;i<6;i++)g.character.step(actor,1/60,{dx:0,dz:0})
        const camera=v.cam.clone(),frames=[]
        camera.position.set(actor.x+1.95,g.field.height(actor.x,actor.z)+1.35,actor.z+1.75)
        camera.lookAt(actor.x,g.field.height(actor.x,actor.z)+.65,actor.z)
        camera.updateMatrixWorld(true)
        v.animateLevel(v.age,0,camera)
        let tick=0
        slot.run.reset()
        for(const state of ['seated','alert','patrol','chase'])for(let i=0;i<30;i++){
          actor.postureFrame={state,elapsed:i/60}
          actor.postureDistance=i*.03
          actor.moving=state==='chase'?3:0
          actor.yaw=Math.PI+.8+i*.012
          v.cast.show(slot,m,v.age+1+(++tick)/60,true,false,0,actor)
          const contact=slot.group.getObjectByName(m.kind).userData.creatureContacts
          const f=contact.body
          if(!f)throw Error('Missing native support '+state)
          frames.push({state,tick,mode:f.mode,planted:f.contacts.filter(c=>c.planted).length,
            pads:f.contacts.map(c=>[c.id,c.signed,c.error]),skin:f.contacts.filter(c=>c.planted).map(c=>c.skin),margin:f.base.margin,
            pair:f.self?.pair,shift:f.shift.toArray(),depth:f.self?.after.max,raw:f.self?.before.max})
          if(i===29 && label==='clearing'){
            v.cast.updateBatches()
            v.display.present(v.scene,undefined,undefined,camera)
            pictures[state]=v.gl.domElement.toDataURL('image/jpeg',.9)
          }
        }
        snapshots.push({label,position:[actor.x,actor.z],frames})
      }
      return {kind:m.kind,original,after:[m.x,m.z,m.hp,m.postureDistance],snapshots,pictures}
    })
    for(const [key,url] of Object.entries(animal.pictures))
      await writeFile(dir+'/native-'+key+'.jpg',Buffer.from(url.split(',')[1],'base64'))
    delete animal.pictures
    await writeFile(dir+'/creature.json',JSON.stringify(animal))
    assert.deepEqual(animal.original,animal.after)
    for(const s of animal.snapshots){
      assert.equal(s.frames.length,120)
      assert.ok(s.frames.some(f=>f.planted===4))
      assert.ok(s.frames.every(f=>f.depth<.015 && f.skin.every(n=>Math.abs(n)<.003)))
      assert.ok(s.frames.filter(f=>f.state==='seated'||f.state==='patrol').every(f=>f.planted===4))
    }
    const impact=await page.evaluate(()=>window.auditAcceptedImpact())
    await writeFile(dir+'/accepted.json',JSON.stringify(impact,null,2))
    console.log(impact)
    assert.equal(impact.calls,1)
    assert.ok(Math.abs(impact.damage-impact.expected)<1e-7)
    assert.deepEqual(impact.before,impact.after)
    assert.ok(impact.samples[0].spin>0 && impact.states.includes('controlled'))
    assert.ok(route.active>50 && route.land && route.peak<.012)
    assert.ok(!route.first && !route.guard && !route.attack && !route.air)
    assert.deepEqual(errors,[])
  }else{
  const input={x:25.5,z:35,yaw:2.8}
  const result=await page.evaluate(input=>({input,...window.inspectBody(input)}),input)
  const {imageA,imageB,...metrics}=result
  for(const [id,url] of [['before',imageA],['after',imageB]])
    await writeFile(dir+'/'+id+'.jpg',Buffer.from(url.split(',')[1],'base64'))
  await writeFile(dir+'/native.json',JSON.stringify({seed,...metrics},null,2))
  console.log(JSON.stringify(metrics))
  assert.deepEqual(errors,[])
  assert.deepEqual(result.before,result.after)
  assert.equal(result.b.feet.length,2)
  assert.equal(result.b.mode,'supported')
  assert.ok(result.b.feet.every(f=>Number.isFinite(f.skin) && Math.abs(f.skin)<.005))
  assert.ok(result.a.feet.some(f=>f.plane>.7))
  assert.ok(result.a.feet.some(f=>f.skin>.01))
  assert.ok(result.b.feet.every(f=>f.plane<.225 && f.error<.008 && f.signed!==null && Math.abs(f.signed)<.012))
  assert.notEqual(imageA,imageB)
  }
} finally { await browser.close() }
