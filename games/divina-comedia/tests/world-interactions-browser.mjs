// Real bundled Divina, native Chromium input edges. Fixture placement only;
// no direct calls to use/commit, no state grants, no substitute collider.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { installNativeSilentSink } from './native-audio-browser.mjs'
import { watchWebGL } from '../../../tools/check-post.mjs'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined,
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'] })
try {
  const page=await browser.newPage({viewport:{width:860,height:520},offline:true})
  const issues=[]
  watchWebGL(page)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,400))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url().slice(0,180))})
  await installNativeSilentSink(page)
  page.setDefaultTimeout(90000)
  const wait=f=>page.waitForFunction(f,null,{polling:100})
  const click=name=>page.getByRole('button',{name,exact:true}).evaluate(b=>b.click())
  const playing=()=>wait(()=>!document.querySelector('#hud').hidden&&lab.game.mode==='play')
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
  await click('Modo livre');await click('Escolher destino')
  await page.locator('.card').nth(0).evaluate(b=>b.click())
  await playing()
  const start=await page.evaluate(()=>{
    const g=lab.game,o=g.crate,p=g.p
    if(!o?.strength)throw Error('Expected authored crate')
    // Select a physically clear approach and two legal pushes. Native E
    // retains authority: this only positions the player as an input fixture.
    const clear=(a,b,r)=>g.obstacles.filter(s=>s!==o).every(s=>{
      const dx=b.x-a.x,dz=b.z-a.z,den=dx*dx+dz*dz
      const t=den?Math.max(0,Math.min(1,((s.x-a.x)*dx+(s.z-a.z)*dz)/den)):0
      return Math.hypot(s.x-a.x-t*dx,s.z-a.z-t*dz)>s.r+r+.1
    })
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16,dx=Math.sin(a),dz=-Math.cos(a)
      const at={x:o.x+dx*2.4,z:o.z+dz*2.4},spot={x:o.x-dx*1.15,z:o.z-dz*1.15}
      if(!clear(o,at,o.r)||!clear(spot,spot,p.r)||g.field.bank(at.x,at.z)<=.6||
         g.field.bank(o.x+dx*1.2,o.z+dz*1.2)<=.6)continue
      Object.assign(p,{...spot,y:0,yaw:a,vy:0,vx:0,vz:0,support:0,grounded:true})
      if(g.interact()?.o===o)return {x:o.x,z:o.z}
    }
    throw Error('No clear approach to authored crate')
  })
  // Interaction hints are drawn on the shared game canvas. Require the
  // visible canvas to identify the exact authoritative E target.
  const waitForHint=kind=>page.waitForFunction(kind=>{
    const g=lab.game,target=g.interact(),canvas=document.querySelector('#game-context')
    return target?.o===(kind==='crate'?g.crate:g.mount.vehicle)&&!!target.text&&
      canvas?.getClientRects().length>0&&!canvas.hidden&&canvas.dataset.focus===target.text
  },kind,{polling:100})
  await waitForHint('crate')
  const position=()=>page.evaluate(()=>({x:lab.game.crate.x,z:lab.game.crate.z}))
  const displacement=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  await page.keyboard.down('e')
  await page.waitForFunction(a=>Math.hypot(lab.game.crate.x-a.x,lab.game.crate.z-a.z)>1,start)
  const first=await position()
  assert.ok(Math.abs(displacement(start,first)-1.2)<1e-9,'exact legacy push distance')
  await wait(()=>lab.game.interact()?.o===lab.game.crate)
  for(let j=0;j<3;j++)await page.keyboard.down('e')
  assert.deepEqual(await position(),first,'repeat while held must not commit')
  await page.keyboard.up('e')
  await page.keyboard.press('e')
  await page.waitForFunction(a=>Math.hypot(lab.game.crate.x-a.x,lab.game.crate.z-a.z)>1,first)
  const second=await position()
  assert.ok(Math.abs(displacement(first,second)-1.2)<1e-9)
  assert.ok(await page.evaluate(()=>{const g=lab.game,o=g.crate,s=g.level.props.objects.find(x=>x.id===o.id);return g.obstacles.includes(o)&&s.x===o.x&&s.z===o.z}))
  // Actual atlas selects Aqueronte, then the same native E edges own mount.
  await page.keyboard.press('m')
  await page.locator('.card').nth(1).evaluate(b=>b.click())
  await playing()
  await wait(()=>lab.game.i===1)
  await page.evaluate(()=>{
    const g=lab.game,b=g.mount.vehicle,p=g.p
    Object.assign(p,{x:b.x,z:b.z+2.5,yaw:0,y:0,vy:0,vx:0,vz:0,support:0,grounded:true})
  })
  await waitForHint('boat')
  await page.keyboard.down('e')
  await wait(()=>lab.game.mount.rider===lab.game.p&&!lab.game.obstacles.includes(lab.game.mount.vehicle))
  for(let j=0;j<3;j++)await page.keyboard.down('e')
  assert.ok(await page.evaluate(()=>lab.game.mount.rider===lab.game.p))
  await page.keyboard.up('e')
  await page.keyboard.press('e')
  await wait(()=>!lab.game.mount.rider&&lab.game.obstacles.includes(lab.game.mount.vehicle)&&lab.game.p.deck===0)
  assert.equal(await page.evaluate(()=>lab.game.obstacles.filter(o=>o===lab.game.mount.vehicle).length),1)
  assert.deepEqual(issues,[])
  console.log('Divina native contextual E: two authorized 1.2m crate pushes, no held repeats, persisted pose, boat mount and restored collider')
} finally { await browser.close() }
