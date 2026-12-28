import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Strict regression: real route, guard body contribution and GL draw errors.
// EXPECT_BROKEN=1 is only a diagnostic historical reproduction.
// Real campaign checkpoint -> actual mission exit -> native bridge combat ->
// actual Aqueronte. This fixture starts from a legitimate completed Selva
// checkpoint; it does not claim to replay the Selva boss itself here.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:1024,height:640},offline:true})
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,500));console.error(m.text().slice(0,500))}})
page.setDefaultTimeout(180000)
const out=process.env.SNAP_DIR??'dist/bridge-npc-visibility-proof',seamDir=process.env.SEAM_FRAMES
if(out)mkdirSync(out,{recursive:true})
if(seamDir)mkdirSync(seamDir,{recursive:true})
// Capture the actual renderer immediately after its present call, avoiding
// software Chromium's repeated compositor mailbox crash on page.screenshot.
const snap=async name=>{if(out){const image=await page.evaluate(()=>{lab.view.draw(0,null);return document.querySelector('#world').toDataURL('image/png')});const bytes=Buffer.from(image.split(',')[1],'base64');assert.ok(bytes.length>10000);writeFileSync(join(out,name+'.png'),bytes)}}
try{
  await page.addInitScript(()=>{let random=0x6f4d2c1;Math.random=()=>{random^=random<<13;random^=random>>>17;random^=random<<5;return(random>>>0)/4294967296};const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.bridgeFixtureFrozen)fn(t)})})
  console.log('open')
  await page.goto(pathToFileURL('dist/test-index.html').href)
  await page.waitForFunction(()=>window.lab)
  assert.equal(new URL(page.url()).search,'')
  await page.evaluate(()=>{
    lab.settings.quality=1;lab.settings.postprocessing=true;lab.settings.depthOfField=false;lab.settings.motionBlur=false;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined
    void lab.begin({name:'Peregrino · ponte',free:false,chapter:0,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}})
  })
  try { await page.waitForFunction(()=>lab.view?.campaignBridge&&document.querySelector('#loading').hidden) } catch(error) {console.error('bridge startup',await page.evaluate(()=>({chapter:lab.game?.i,mode:lab.game?.mode,view:!!lab.view,bridge:!!lab.view?.campaignBridge,mouth:lab.game?.connectionMouth,loading:document.querySelector('#loading').hidden,panel:document.querySelector('#panel').textContent.slice(0,300)})).catch(()=>null),errors);throw error}
  await page.evaluate(()=>{lab.endFilm();window.bridgeFixtureFrozen=true;window.proof={actor:lab.game.p,camera:lab.view.cam,game:lab.game,step:0,cam:0,loading:false}})
  if(process.env.EXPECT_SELVA_PROCEDURAL==='1'){
    const source=await page.evaluate(()=>{
      const scene=lab.view.scene;let terrain
      scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position?.count===193**2&&o.geometry.attributes.color)terrain=o})
      if(!terrain)throw Error('Selva terrain absent')
      const m=Array.isArray(terrain.material)?terrain.material[0]:terrain.material
      window.terrainReleased=0;m.addEventListener('dispose',()=>window.terrainReleased++)
      return {name:m.name,type:m.type,color:!!m.map?.isDataTexture,normal:!!m.normalMap?.isDataTexture,rough:!!m.roughnessMap?.isDataTexture}
    })
    assert.deepEqual(source,{name:'Procedural terrain · mineral layers',type:'MeshStandardMaterial',color:true,normal:true,rough:true})
    console.log('Selva default source',source)
  }
  await snap('01-real-selva')
  async function drive(goal,bridge=false,third=false){
    const result=await page.evaluate(async({goal,bridge,third,record})=>{
      const g=lab.game,v=lab.view,b=v.campaignBridge,p=g.p,proof=window.proof,dt=1/60
      lab.settings.third=third
      let tick=0,frames=[]
      for(;tick<5000&&g.mode==='play'&&!b.committed;tick++){
        const progress=b.progress
        if(bridge&&progress>=goal&&(goal!==62||g.alive.length===0))break
        if(!bridge&&b.active)break
        b.update()
        if(tick%12===0)await Promise.resolve()
        const enemy=bridge?g.alive.filter(m=>Math.hypot(m.x-p.x,m.z-p.z)<20).sort((a,c)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(c.x-p.x,c.z-p.z))[0]:null
        const globalZ=p.z+b.origin
        let target
        if(!bridge)target={x:Math.abs(p.x)<2?0:p.x*.7,z:p.z>21?18:p.z>8?2:p.z>0?-5:-49}
        else if(globalZ>-72)target={x:0,z:-72-b.origin}
        else if(globalZ<b.route.stations.at(-1).point.z)target={x:0,z:43}
        else {const point=b.route.stationAt(progress+2).point;target={x:point.x,z:point.z-b.origin}}
        if(enemy)target=enemy
        const d=Math.hypot(target.x-p.x,target.z-p.z),wanted=Math.atan2(target.x-p.x,p.z-target.z)
        const delta=Math.atan2(Math.sin(wanted-p.yaw),Math.cos(wanted-p.yaw))
        const guard=!!enemy&&enemy.wind>0&&d<4&&p.swing<=0
        const before={x:p.x,z:globalZ,origin:b.origin}, camera=v.cam.position.clone();camera.z+=b.origin
        g.tick(dt,{look:Math.max(-1,Math.min(1,delta/(dt*2.15))),z:Math.abs(delta)<.65&&(!enemy||d>1.9)?1:0,run:!enemy,primary:!!enemy&&d<2.8&&Math.abs(delta)<.55&&!guard,secondary:guard})
        b.update()
        if(before.origin!==b.origin){const after=v.cam.position.clone();after.z+=b.origin;proof.cam=Math.max(proof.cam,after.distanceTo(camera));v.draw(dt,null)}
        proof.step=Math.max(proof.step,Math.hypot(p.x-before.x,p.z+b.origin-before.z))
        if(record&&b.progress>=68&&b.progress<=92){
          if(tick%12===0){v.draw(dt,null);frames.push(document.querySelector('#world').toDataURL('image/png'))}
        }else if(tick%120===0){v.draw(dt,null);proof.loading||=!document.querySelector('#loading').hidden}
      }
      v.draw(dt,null)
      return {tick,progress:b.progress,origin:b.origin,pos:[p.x,p.z],hp:p.hp,active:b.active,committed:b.committed,chapter:g.i,kills:g.data.kills,assists:g.data.assists,alive:g.alive.length,checkpoint:b.checkpoint,events:b.events,sameActor:g.p===proof.actor,sameCamera:v.cam===proof.camera,sameGame:g===proof.game,step:proof.step,cam:proof.cam,loading:proof.loading,frames}
    },{goal,bridge,third,record:!!seamDir&&goal===92})
    if(result.frames.length){for(const [i,frame] of result.frames.entries())writeFileSync(join(seamDir,String(i).padStart(3,'0')+'.png'),Buffer.from(frame.split(',')[1],'base64'));console.log('Native seam frames',result.frames.length)}
    delete result.frames;console.log(result)
    assert.ok(result.hp>0);assert.ok(result.step<.42);assert.ok(result.cam<1e-5,'camera origin must not jump');assert.ok(result.sameActor&&result.sameCamera&&result.sameGame&&!result.loading)
    return result
  }
  const entered=await drive(0)
  assert.ok(entered.active,'walking through the actual exit should start the real connection without E')
  assert.ok(entered.pos[1]<=-43 && entered.pos[1]>-45)
  await snap('02-exit')
  await drive(20,true)
  await snap('03-bridge')
  await drive(62,true,true)
  await snap('04-combat-third')
  await drive(92,true)
  await snap('05-fog-seam')
  const arrived=await drive(999,true,true)
  assert.equal(arrived.chapter,1);assert.equal(arrived.committed,true)
  assert.ok(arrived.kills+arrived.assists>=3)
  await snap('06-aqueronte')
  async function inspect(label){
    const result=await page.evaluate(async()=>{
      const g=lab.game,v=lab.view,d=v.display,gl=d.gl,ctx=gl.getContext(),b=v.campaignBridge
      let terrain
      v.scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position?.count===193**2&&o.geometry.attributes.color)terrain=o})
      if(!terrain)throw Error('Destination terrain absent')
      const groundMaterial=Array.isArray(terrain.material)?terrain.material[0]:terrain.material
      const terrainInfo={name:groundMaterial.name,type:groundMaterial.type,dataTexture:!!groundMaterial.map?.isDataTexture}
      // Use native wave scheduler, no artificial NPC. Keep normal game pose
      // and compare actual main-pass contribution with its skin hidden.
      g.climate.set('rain')
      let actor
      for(let i=0;i<720;i++){
        if(!actor)g.tick(1/60,{})
        b?.update();b?.work()
        actor=g.mobs.find(m=>m.kind==='guarda'&&m.hp>0)
        if(i%12===0)await Promise.resolve()
        if(actor&&i>240)break
      }
      if(!actor)throw Error('No live guard spawned in native wave')
      const cam=v.cam,C=cam.position.constructor
      const y=g.field.height(actor.x,actor.z)+actor.y+(actor.support||0)
      const front=actor.yaw
      cam.position.set(actor.x+3.7*Math.sin(front),y+1.25,actor.z-3.7*Math.cos(front));cam.lookAt(actor.x,y+1.03,actor.z);cam.updateMatrixWorld(true)
      v.cast.draw(v.age+.25,cam,true,-1,0)
      v.animateLevel(v.age+.25,0,cam)
      const slot=v.cast.pool.get(actor)
      if(!slot||!slot.group.parent)throw Error('Guard was not presented')
      const skin=[],rig=[]
      slot.group.traverse(o=>{if(o.isSkinnedMesh)skin.push(o);else if(o.isMesh)rig.push(o)})
      if(!skin.length)throw Error('No body skin')
      const facts=()=>JSON.stringify([g.i,g.seed,g.p.hp,g.p.mana,g.data.kills,actor.x,actor.y,actor.z,actor.hp,actor.yaw])
      const before=facts(),receipts=new Map(),prior=skin.map(o=>o.onBeforeRender)
      for(const o of skin)o.onBeforeRender=function(renderer,scene,camera,geo,mat,group){const target=renderer.getRenderTarget()?.texture?.name||'canvas';receipts.set(o.uuid,{target,mat:mat.type});}
      const initialPrograms=gl.info.programs.length
      const desc=skin.map(o=>({name:o.name,visible:o.visible,layers:o.layers.mask,material:o.material.type,opacity:o.material.opacity,transparent:o.material.transparent,depthWrite:o.material.depthWrite,alphaTest:o.material.alphaTest,side:o.material.side,wrapper:o.material.customProgramCacheKey(),geometry:o.geometry.index?.count,skinWeights:o.geometry.attributes.skinWeight.count,meshWorld:o.matrixWorld.elements,boneMatricesFinite:[...o.skeleton.boneMatrices].every(Number.isFinite),boneTexture:!!o.skeleton.boneTexture,worldPoint:o.getVertexPosition(0,new C()).applyMatrix4(o.matrixWorld).toArray()}))
      const glTrace=[],drawElements=ctx.drawElements.bind(ctx)
      ctx.drawElements=function(...args){
        const errBefore=ctx.getError()
        const program=ctx.getParameter(ctx.CURRENT_PROGRAM)
        const result=drawElements(...args),err=ctx.getError()
        if(err||errBefore){const samplers=[];for(let i=0;program&&i<ctx.getProgramParameter(program,ctx.ACTIVE_UNIFORMS);i++){const u=ctx.getActiveUniform(program,i);if([ctx.SAMPLER_2D,ctx.SAMPLER_2D_SHADOW,ctx.SAMPLER_CUBE,ctx.SAMPLER_3D,ctx.SAMPLER_2D_ARRAY,ctx.INT_SAMPLER_2D,ctx.UNSIGNED_INT_SAMPLER_2D].includes(u.type)){const l=ctx.getUniformLocation(program,u.name);samplers.push([u.name,u.type,ctx.getUniform(program,l)])}}
          if(glTrace.length<50)glTrace.push({errBefore,err,samplers,count:args[1]})}
        return result
      }
      function draw(){
        d.post?.reset();d.present(v.scene,undefined,undefined,cam)
        const pix=new Uint8Array(gl.domElement.width*gl.domElement.height*4);ctx.readPixels(0,0,gl.domElement.width,gl.domElement.height,ctx.RGBA,ctx.UNSIGNED_BYTE,pix)
        return {pix,png:gl.domElement.toDataURL('image/png')}
      }
      const oldVisible=skin.map(o=>o.visible)
      const normal=draw(),actualReceipts=[...receipts.values()];const normalTrace=glTrace.splice(0);const warmedPrograms=gl.info.programs.length
      for(const o of skin)o.visible=false
      const hidden=draw();const hiddenTrace=glTrace.splice(0)
      for(const [i,o] of skin.entries())o.visible=oldVisible[i]
      const diff=(a,b)=>{let pixels=0,large=0,max=0;for(let i=0;i<a.pix.length;i+=4){let delta=0;for(let k=0;k<3;k++)delta+=Math.abs(a.pix[i+k]-b.pix[i+k]);pixels+=delta>3;large+=delta>30;max=Math.max(max,delta)}return {pixels,large,max}}
      // Force fresh program key on the exact same material, shader code,
      // skeleton and lighting. Reversible diagnostic only.
      const materials=[...new Set(skin.map(o=>o.material))],keys=materials.map(m=>m.customProgramCacheKey)
      for(const [i,m] of materials.entries()){const old=keys[i];m.customProgramCacheKey=()=>old.call(m)+'-diagnostic-recompile';m.needsUpdate=true}
      const recompiled=draw();const recompiledTrace=glTrace.splice(0)
      for(const [i,m] of materials.entries()){m.customProgramCacheKey=keys[i];m.needsUpdate=true}
      const restored=draw();const restoredTrace=glTrace.splice(0);ctx.drawElements=drawElements
      // Inspect skin geometry on CPU, actual program and uniforms after draw.
      const after=skin.map(o=>{const prop=gl.properties.get(o.material),tex=o.skeleton.boneTexture;return {boneTexture:!!tex,boneImageFinite:tex&&[...tex.image.data].every(Number.isFinite),boneTextureGpu:tex&&!!gl.properties.get(tex).__webglTexture,skinProgram:prop.skinning,program:prop.currentProgram?.id,solar:{vp:prop.uniforms?.solarVP?.value?.elements,air:prop.uniforms?.airColor?.value?.toArray?.()}}})
      for(const [i,o] of skin.entries())o.onBeforeRender=prior[i]
      return {terrainInfo,terrainReleased:window.terrainReleased??null,actor:{kind:actor.kind,id:actor.id,x:actor.x,y:actor.y,z:actor.z,yaw:actor.yaw},weather:g.climate.state.rain,seed:g.seed,desc,rig:rig.length,actualReceipts,after,normal:normal.png,hidden:hidden.png,recompiled:recompiled.png,restored:restored.png,contribution:diff(normal,hidden),recompileDiff:diff(normal,recompiled),recompiledContribution:diff(recompiled,hidden),restoredDiff:diff(normal,restored),same:facts()===before,error:ctx.getError(),initialPrograms,warmedPrograms,normalTrace,hiddenTrace,recompiledTrace,restoredTrace}
    })
    for(const k of ['normal','hidden','recompiled','restored']){writeFileSync(join(out,label+'-'+k+'.png'),Buffer.from(result[k].split(',')[1],'base64'));delete result[k]}
    writeFileSync(join(out,label+'.json'),JSON.stringify(result,null,2));console.log(label,result.contribution,result.recompileDiff,result.recompiledContribution,result.restoredDiff, 'skin',result.desc.length,'receipts',result.actualReceipts.length)
    if(process.env.EXPECT_SELVA_PROCEDURAL==='1'){
      const regional=process.env.EXPECT_REGIONAL_PROCEDURAL==='1'
      assert.equal(result.terrainInfo.type,regional?'MeshStandardMaterial':'MeshPhongMaterial');assert.equal(result.terrainInfo.dataTexture,regional)
      if(label==='crossed')assert.equal(result.terrainReleased,1,'source procedural material released exactly once')
      console.log(regional?'Aqueronte procedural':'Aqueronte original',label,result.terrainInfo,result.terrainReleased)
    }
    assert.ok(result.same);console.log('GL trace',label,result.normalTrace.length,result.hiddenTrace.length,result.recompiledTrace.length,result.restoredTrace.length,'error',result.error,'programs',result.initialPrograms,result.warmedPrograms)
    if(process.env.EXPECT_BROKEN==='1'&&label==='crossed'){
      assert.equal(result.contribution.pixels,0);assert.ok(result.normalTrace.some(e=>e.err===1282));assert.ok(result.recompiledContribution.large>1000)
    }else{
      assert.ok(result.contribution.large>1000,'body must contribute actual visible pixels')
      assert.equal(result.recompileDiff.pixels,0,'new shader key must not change correct rendered output')
      for(const k of ['normalTrace','hiddenTrace','recompiledTrace','restoredTrace'])assert.deepEqual(result[k],[],k+' GL draw errors')
      assert.equal(result.error,0)
    }
  }
  await inspect('crossed')
  // Separate page not needed: normal direct load rebuilds real regional view
  // from a legitimate campaign checkpoint, on same renderer/quality.
  await page.evaluate(()=>{window.bridgeFixtureFrozen=false;void lab.begin({name:'Peregrino · direto',free:false,chapter:1,origin:'ice',difficulty:.57,kills:1,assists:0,deaths:0,blades:0,spells:0,parries:0,stars:[],choices:{},done:false,seeds:{0:234890,1:234891},levels:{0:{taken:[0,1,2],dead:[3],heard:false}}})})
  await page.waitForFunction(()=>lab.game?.i===1&&lab.game.mode!=='loading'&&document.querySelector('#loading').hidden)
  await page.evaluate(()=>{lab.endFilm();window.bridgeFixtureFrozen=true})
  await inspect('direct')
  assert.deepEqual(errors,[])
}finally{await browser.close()}
