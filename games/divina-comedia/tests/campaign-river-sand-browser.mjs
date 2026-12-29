// Native normal campaign, exact matched camera and real linked WebGL programs.
// The test camera is positioned instrumentally; footfalls use existing KCC.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {Game} from '../src/jogo.js'
const out=resolve(process.env.SNAP_DIR??'dist/sand-identity-proof/native');mkdirSync(out,{recursive:true})
const data={...fresh('Areia da Selva'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}},fixture=new Game(data);fixture.mode='play';fixture.time=975;fixture.climate.update(975,fixture.p.x,fixture.p.z,975);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
// The original control predates sand. In packing mode both builds have the
// same authored deposit and only the four active roughness samplers differ.
const packing=process.env.SAND_PACKING==='1'
const results=[]
try{for(const [id,quality,html] of [['baseline',1,process.argv[2]],...([0,1,2].map(q=>['candidate',q,process.argv[3]]))].filter(([id,q,html])=>html&&html!=='-'&&(!process.env.SAND_QUALITY||q===Number(process.env.SAND_QUALITY)))){
 const p=await newNativeAudioPage(browser,{viewport:{width:940,height:620},offline:true}),errors=[],network=[];p.setDefaultTimeout(180000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k,quality})=>{Element.prototype.requestPointerLock=undefined;localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality,vol:0,music:0,voices:false,third:false,postprocessing:true}));const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.fixtureFrozen)raf(tick);else fn(t)})},{data,k:key(data.name,false),quality})
 await p.goto(pathToFileURL(resolve(html)).href);assert.equal(new URL(p.url()).search,'')
 await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:150});if(await p.evaluate(()=>!!lab.film))await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game.mode==='play')
 const row=await p.evaluate(({id,quality})=>{window.fixtureFrozen=true
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,ctx=gl.getContext(),cam=v.cam,rig=v.animateLevel.daylight;d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false});const terrain=new Set();s.traverse(o=>{if(o.isMesh&&[o.material].flat().some(m=>m?.name==='Procedural terrain · mineral layers'))terrain.add(o)})
  const calls=[],targets=new Set(),raw=gl.renderBufferDirect,setTarget=gl.setRenderTarget.bind(gl);let counts
  gl.setRenderTarget=(t,...args)=>{if(t?.texture?.name)targets.add(t.texture.name);return setTarget(t,...args)}
  gl.renderBufferDirect=function(camera,scene,geometry,material,object,group){const a=gl.info.render.calls,b=gl.info.render.triangles,res=raw.apply(this,arguments);if(counts&&terrain.has(object)){const k=gl.getRenderTarget()?.texture?.name??'screen',r=counts[k]??={calls:0,triangles:0};r.calls+=gl.info.render.calls-a;r.triangles+=gl.info.render.triangles-b}return res}
  const frames=[];try{for(const [label,x,z,y,tx,tz] of [['bank',17,21.8,2.1,17,18.5],['wide',21,23,4.2,16,16],['river',17,19.8,2.4,18,14.5]]){
   cam.position.set(x,g.field.height(x,z)+y,z);cam.lookAt(tx,g.field.height(tx,tz)+.08,tz);cam.updateMatrixWorld(true);v.animateLevel(v.age,0,cam);rig.invalidate();d.post?.reset();targets.clear();const timings=[],draw=[];for(let i=0;i<4;i++){counts={};const t=performance.now();d.render(s,cam);ctx.finish();timings.push(performance.now()-t);draw.push(counts);counts=null}
   const p=cam.position.clone().set(17,g.field.height(17,18.5)+.05,18.5).project(cam);frames.push({label,projection:[(p.x*.5+.5)*gl.domElement.width,(.5-p.y*.5)*gl.domElement.height],camera:cam.position.toArray(),draw,targets:[...targets],timings,glError:ctx.getError(),png:gl.domElement.toDataURL('image/png')})
  }}finally{gl.renderBufferDirect=raw;gl.setRenderTarget=setTarget}
  const samplerTypes=new Set([ctx.SAMPLER_2D,ctx.SAMPLER_CUBE,ctx.SAMPLER_3D,ctx.SAMPLER_2D_SHADOW,ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_2D_ARRAY_SHADOW,ctx.SAMPLER_CUBE_SHADOW,ctx.INT_SAMPLER_2D,ctx.UNSIGNED_INT_SAMPLER_2D]);const programs=[];for(const entry of gl.info.programs){const p=entry.program;if(!p||!ctx.getProgramParameter(p,ctx.LINK_STATUS))continue;const samplers=[];for(let i=0,n=ctx.getProgramParameter(p,ctx.ACTIVE_UNIFORMS);i<n;i++){const u=ctx.getActiveUniform(p,i);if(samplerTypes.has(u.type))samplers.push({name:u.name,size:u.size})}if(samplers.some(u=>u.name==='terrainTrailColor'))programs.push({outside:entry.cacheKey.includes('outside-point-lights'),deposit:samplers.some(u=>u.name==='terrainDepositColor'),samplers,count:samplers.reduce((s,u)=>s+u.size,0)})}
  const max=ctx.getParameter(ctx.MAX_TEXTURE_IMAGE_UNITS);return {quality,id,mode:g.mode,chapter:g.i,voxel:g.voxelSelva,seed:g.seed,hour:g.climate.state.hour,max,programs,terrainMeshes:terrain.size,textureCount:gl.info.memory.textures,frames,field:g.field.terrainDeposit?.bytes??0,weight:g.field.terrainDeposit?.weightAt(17,18.5)??0}
 },{id,quality});for(const f of row.frames){writeFileSync(join(out,`${id}-q${quality}-${f.label}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.glError,0)}
 row.errors=errors;row.network=network;results.push(row);writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));console.log(id,quality,row.max,row.programs.map(p=>({count:p.count,outside:p.outside,deposit:p.deposit})),errors);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.ok(row.programs.length>=2&&row.programs.every(p=>p.count<=row.max&&p.deposit===(packing||id==='candidate')))
 if(packing){
  const expected=['roughnessMap','terrainDepositRoughness','terrainRockRoughness','terrainTrailRoughness']
  for(const program of row.programs){
   const names=program.samplers.map(s=>s.name)
   assert.deepEqual(names.filter(n=>expected.includes(n)).sort(),id==='baseline'?expected:[])
   for(const normal of ['normalMap','terrainTrailNormal','terrainRockNormal','terrainDepositNormal'])
    assert.ok(names.includes(normal))
  }
  if(id==='candidate'){
   const a=results.find(r=>r.id==='baseline')
   assert.ok(a,'packing mode requires the baseline build')
   assert.equal(a.seed,row.seed)
   assert.equal(a.weight,row.weight)
   assert.deepEqual(a.frames.map(f=>f.camera),row.frames.map(f=>f.camera))
   for(const program of row.programs)
    assert.equal(program.count,a.programs.find(x=>x.outside===program.outside).count-4)
  }
 }
 await p.close()
}}finally{await browser.close()}
