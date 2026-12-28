// Real Selva, one loaded scene and one renderer. Normal Game action/projectile
// authoritative ignition; only the observer camera is positioned for A/B.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {fresh} from '../src/memoria.js'
import {installNativeSilentSink} from './native-audio-browser.mjs'
import {watchWebGL,checkGL} from '../../../tools/check-post.mjs'

const out='dist/crate-fire-proof'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
 const page=await browser.newPage({viewport:{width:1040,height:640},offline:true}),errors=[],network=[]
 watchWebGL(page)
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,400))})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await installNativeSilentSink(page)
 page.setDefaultTimeout(120000)
 await page.addInitScript(()=>{
  const raf=requestAnimationFrame.bind(window)
  window.requestAnimationFrame=fn=>raf(t=>{if(!window.crateFixtureFrozen)fn(t)})
 })
 await page.goto(pathToFileURL('dist/test-index.html').href+'?crateFireComparison=1')
 await page.waitForFunction(()=>window.lab)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Prova da chama',true),origin:'fire',seeds:{0:234890}})
 await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 await checkGL(page,'view','crate before ignition')
 const prep=await page.evaluate(()=>{
  window.crateFixtureFrozen=true
  const g=lab.game,v=lab.view,o=g.crate,p=g.p,fx=v.animateLevel.crateFireComparison
  if(!fx||!o?.strength)throw Error('Expected authored native crate and test A/B')
  const before={heat:o.heat,strength:o.strength,x:o.x,z:o.z}
  if(o.heat)throw Error('Fixture starts cold')
  // Same accepted push and projectile path proved by environment.test.mjs.
  Object.assign(p,{x:o.x,z:o.z+1.6,yaw:0,pitch:0,y:0,vy:0,grounded:true})
  if(g.interact()?.o!==o)throw Error('No valid authored crate approach')
  g.use()
  if(!(o.z<before.z))throw Error('Expected accepted push')
  p.yaw=0;p.pitch=-.25
  if(!g.equip('fire'))throw Error('Brasa unavailable')
  const casts=g.data.spells
  g.action('primary')
  for(let i=0;i<18&&!o.heat;i++)g.tick(1/60)
  if(o.heat!==1||!(g.data.spells>casts)||!g.obstacles.includes(o))throw Error('Real Brasa projectile did not ignite crate')
  const torch=g.scenery.filter(q=>q.kind==='torch').sort((a,b)=>Math.hypot(a.x-o.x,a.z-o.z)-Math.hypot(b.x-o.x,b.z-o.z))[0]
  if(!torch||Math.hypot(torch.x-o.x,torch.z-o.z)>5)throw Error('Expected nearby real authored torch')
  const t=v.age+.5,cam=v.cam,d=v.display,gl=d.gl
  d.adapt=()=>1;d.scale=1;d.resize(1)
  cam.position.set((o.x+torch.x)/2,g.field.height(o.x,o.z)+1.77,o.z+4.2)
  cam.lookAt((o.x+torch.x)/2,g.field.height(o.x,o.z)+1.3,(o.z+torch.z)/2)
  cam.fov=54;cam.updateProjectionMatrix();cam.updateMatrixWorld()
  const state=()=>JSON.stringify({time:g.time,seed:g.seed,chapter:g.i,props:g.environment.snapshot(),
    obstacles:g.obstacles.map(x=>[x.kind,x.x,x.z,x.r]),hp:g.p.hp,mana:g.p.mana,spells:g.data.spells,climate:g.climate.state})
  const lit=state()
  const fixed={crate:[o.x,o.z],torch:[torch.x,torch.z],camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov]}
  function present(legacy,time=t){
   fx.useLegacy(legacy);v.animateLevel(time,0,cam);d.post?.reset()
   // Same warmup/exposure, no simulation tick between A/B variants.
   for(let i=0;i<3;i++)d.render(v.scene,cam)
   gl.info.autoReset=false;gl.info.reset()
   d.render(v.scene,cam)
   const glError=gl.getContext().getError()
   return {legacy,calls:gl.info.render.calls,triangles:gl.info.render.triangles,memory:{...gl.info.memory,programs:gl.info.programs.length},
    camera:fixed.camera,stateUnchanged:lit===state(),
    visible:[fx.oldFire.visible,fx.boxFire.visible,fx.organicFire.flame.mesh.visible],
    flameMesh:fx.organicFire.flame.mesh.uuid,flameGeometry:fx.organicFire.flame.mesh.geometry.uuid,
    hdr:d.postprocessing,gl:glError}
  }
  window.crateProbe={
   present, fixed, lifecycle(){
    fx.useLegacy(false)
    const life=[]
    for(const dt of [.25,1]){
      g.environment.update(dt,1);v.animateLevel(t+dt,0,cam);d.render(v.scene,cam)
      life.push({heat:o.heat,visible:fx.boxFire.visible,mesh:fx.organicFire.flame.mesh.visible,
        opacity:fx.organicFire.flame.mesh.material.uniforms.flameOpacity.value,gl:gl.getContext().getError()})
    }
    g.changeCrate('hit');g.changeCrate('hit');v.animateLevel(t+1.1,0,cam);d.render(v.scene,cam)
    return {life,destroyed:o.strength===0,notSolid:!g.obstacles.includes(o),rootHidden:!fx.crate.visible,
      flameHidden:!fx.organicFire.flame.mesh.visible,gl:gl.getContext().getError()}
   }
  }
  return {before,after:{heat:o.heat,strength:o.strength,x:o.x,z:o.z},casts:g.data.spells-casts,
    fixed,legacyCones:fx.oldFire.children.filter(x=>x.geometry?.type==='ConeGeometry').length,
    flameTriangles:fx.organicFire.flame.mesh.geometry.index.count/3}
 })
 console.log('native ignition and fixed view',JSON.stringify(prep))
 assert.equal(prep.legacyCones,3);assert.equal(prep.flameTriangles,2)
 assert.ok(prep.after.heat===1&&prep.casts>0)
 // Warm both representations first; then compare exactly one frozen frame.
 for(const legacy of [true,false])await page.evaluate(legacy=>crateProbe.present(legacy),legacy)
 const a=await page.evaluate(()=>crateProbe.present(true))
 await page.locator('#world').screenshot({path:out+'/before.png'})
 const b=await page.evaluate(()=>crateProbe.present(false))
 await page.locator('#world').screenshot({path:out+'/after.png'})
 const a2=await page.evaluate(()=>crateProbe.present(true)),b2=await page.evaluate(()=>crateProbe.present(false))
 assert.deepEqual(a.visible,[true,false,false]);assert.deepEqual(b.visible,[false,true,true])
 for(const row of [a,b,a2,b2]){
  assert.ok(row.stateUnchanged&&row.gl===0&&row.hdr);assert.deepEqual(row.camera,prep.fixed.camera)
 }
 assert.ok(b.calls<a.calls,'organic sheet reduces native draws for three cones')
 assert.ok(b.triangles<a.triangles)
 assert.equal(a.memory.textures,b.memory.textures)
 assert.deepEqual(a.memory,a2.memory);assert.deepEqual(b.memory,b2.memory)
 assert.equal(b.flameMesh,b2.flameMesh);assert.equal(b.flameGeometry,b2.flameGeometry)
 const lifecycle=await page.evaluate(()=>crateProbe.lifecycle())
 assert.ok(lifecycle.life[0].heat>0&&lifecycle.life[0].heat<1&&lifecycle.life[0].visible)
 assert.ok(lifecycle.life[1].heat===0&&!lifecycle.life[1].visible&&!lifecycle.life[1].mesh)
 assert.ok(lifecycle.destroyed&&lifecycle.notSolid&&lifecycle.rootHidden&&lifecycle.flameHidden&&lifecycle.gl===0)
 assert.ok(lifecycle.life.every(x=>x.gl===0))
 await checkGL(page,'view','crate after extinguish/destroy')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(out+'/report.json',JSON.stringify({prep,a,b,a2,b2,lifecycle,errors,network},null,2))
 console.log('Native crate flame A/B PASS',JSON.stringify({prep,a,b,a2,b2,lifecycle}))
}finally{await browser.close()}
