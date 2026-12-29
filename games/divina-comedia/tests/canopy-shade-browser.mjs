// Actual Selva, fixed clear noon, real current procedural canopy and native
// shadow depth. Diagnostic probe only samples existing depth/HDR buffers.
// No authored geometry, physical state, extra product render pass or new AO.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.CANOPY_PROOF_DIR??'dist/canopy-shade-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.canopyFixtureFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href);await p.getByRole('button',{name:'Modo livre',exact:true}).click()
 await p.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false});void lab.begin(data)},{...fresh('Prova copa',true),chapter:0,seeds:{0:234890}})
 await p.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
 const result=await p.evaluate(()=>{
  window.canopyFixtureFrozen=true;const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false});if(!d.post)throw Error('HDR required')
  const authored=rig.uniforms.solarShadeFloor.value.clone();if(authored.x!==.05||authored.y!==.25)throw Error('Production canopy profile absent')
  g.climate.set('clear');const climate=g.climate.update(975);if(climate.hour!==12||climate.rain!==0)throw Error('Clear noon required');g.environment.update(60,0)
  const tree=g.scenery.filter(o=>o.kind==='tree'&&o.x>15&&o.x<20&&o.z>-1&&o.z<4&&o.h>6&&o.h<12).sort((a,b)=>Math.abs(a.z-1)-Math.abs(b.z-1))[0];if(!tree)throw Error('Actual canopy fixture missing')
  const x=tree.x-8,z=tree.z+5;cam.position.set(x,g.field.height(x,z)+2.8,z);cam.lookAt(tree.x,g.field.height(tree.x,tree.z)+.15,tree.z);cam.updateMatrixWorld(true)
  const points=[];for(let a=-6;a<=6;a++)for(let b=-6;b<=6;b++){
   const x=tree.x+a,z=tree.z+b;if(g.field.bank(x,z)<.6||g.obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+.25))continue
   const q=cam.position.clone().set(x,g.field.height(x,z)+.08,z),p=q.clone().project(cam);if(Math.abs(p.x)>.92||Math.abs(p.y)>.92||p.z<0||p.z>1)continue;points.push(q)
  }
  if(points.length<20)throw Error('Insufficient actual visible ground probes '+points.length)
  // Sample the real comparison depth and *linear* HDR pixels, rejecting
  // points whose native camera depth shows intervening geometry. This tiny
  // test-only readback has no effect on product shadow passes or exposure.
  const sky=s.children.find(o=>o.name==='Firmamento'),target=new rig.map.constructor(points.length,1,{depthBuffer:false}),probeScene=new s.constructor(),geometry=sky.geometry.clone(),cameraVP=cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse)
  const material=new sky.material.constructor({depthTest:false,depthWrite:false,uniforms:{points:{value:points},solarDepth:rig.uniforms.solarDepth,solarVP:rig.uniforms.solarVP,solarBias:rig.uniforms.solarBias,cameraVP:{value:cameraVP},worldDepth:{value:d.post.world.depthTexture},worldColor:{value:d.post.world.texture},nearPlane:{value:cam.near},farPlane:{value:cam.far}},
   vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`uniform vec3 points[${points.length}];uniform highp sampler2DShadow solarDepth;uniform mat4 solarVP,cameraVP;uniform float solarBias,nearPlane,farPlane;uniform sampler2D worldDepth,worldColor;
   float eyeDepth(float z){return nearPlane*farPlane/(farPlane-(farPlane-nearPlane)*z);}
   void main(){vec3 point=points[int(gl_FragCoord.x)];vec3 sun=(solarVP*vec4(point,1.)).xyz;vec4 clip=cameraVP*vec4(point,1.);vec3 p=clip.xyz/clip.w*.5+.5;
    float sunlight=texture(solarDepth,vec3(sun.xy,sun.z-solarBias));float visible=step(abs(eyeDepth(texture2D(worldDepth,p.xy).r)-eyeDepth(p.z)),.4);
    float luma=dot(texture2D(worldColor,p.xy).rgb,vec3(.2126,.7152,.0722));float code=floor(clamp(luma/4.,0.,1.)*65535.+.5);gl_FragColor=vec4(sunlight,visible,floor(code/256.)/255.,mod(code,256.)/255.);}`})
  const quad=new sky.constructor(geometry,material);quad.frustumCulled=false;probeScene.add(quad)
  const facts=()=>JSON.stringify({scene:g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h]),player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],clock:g.climate.state}),lights=()=>s.children.filter(o=>o.isPointLight).map(o=>[o.intensity,o.color.getHex(),o.position.toArray()]),before=facts(),beforeLights=lights(),frames=[]
  function draw(mode){
   rig.uniforms.solarShadeFloor.value.copy(mode==='default'?authored:authored.clone().set(.12,1));v.age=3.1;v.animateLevel(3.1,0,cam);rig.invalidate();d.post.reset();for(let i=0;i<4;i++)d.render(s,cam)
   const png=gl.domElement.toDataURL('image/png'),old=gl.getRenderTarget(),pixels=new Uint8Array(points.length*4)
   gl.setRenderTarget(target);gl.render(probeScene,cam);gl.readRenderTargetPixels(target,0,0,points.length,1,pixels);gl.setRenderTarget(old)
   return {mode,png,shadeFloor:rig.uniforms.solarShadeFloor.value.toArray(),points:points.map((p,i)=>({point:p.toArray(),visibility:pixels[i*4]/255,visible:pixels[i*4+1]===255,luma:(pixels[i*4+2]*256+pixels[i*4+3])*4/65535})),gl:gl.getContext().getError(),world:before===facts(),lights:lights(),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],dimensions:[d.post.world.width,d.post.world.height],shadow:rig.map.width}
  }
  try{frames.push(draw('original'),draw('default'));return {tree,beforeLights,frames}}finally{rig.uniforms.solarShadeFloor.value.copy(authored);target.dispose();geometry.dispose();material.dispose()}
 })
 for(const f of result.frames){writeFileSync(join(out,f.mode+'.png'),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
 writeFileSync(join(out,'proof.json'),JSON.stringify({result,errors,network},null,2));for(const f of result.frames){assert.ok(f.world);assert.equal(f.gl,0)}assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const [a,b]=result.frames;console.log('Native local lights before animation / matched old/new',JSON.stringify({before:result.beforeLights,old:a.lights,new:b.lights}));assert.deepEqual(a.lights,b.lights,'same actual torch/spell lights after same-time animation');assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.dimensions,b.dimensions);assert.equal(a.shadow,b.shadow)
 const pairs=a.points.map((v,i)=>[v,b.points[i]]).filter(([p,q])=>p.visible&&q.visible&&Math.abs(p.visibility-q.visibility)<.01&&p.luma>.02)
 const open=pairs.filter(([p])=>p.visibility>.97),shade=pairs.filter(([p])=>p.visibility<.15)
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
 const stats={open:open.length,shade:shade.length,openAbs:median(open.map(([p,q])=>Math.abs(p.luma-q.luma))),shadeRelative:median(shade.map(([p,q])=>q.luma/p.luma))};console.log('Native exact shadow/HDR probe',stats)
 assert.ok(open.length>=3&&shade.length>=3,'actual open and shadowed ground coverage');assert.ok(stats.openAbs<.02,'unoccluded linear radiance preserved');assert.ok(stats.shadeRelative<.85,'native shaded radiance reduced')
 console.log('Native Selva clear noon actual shaded/open ground A/B PASS')
}finally{await browser.close()}
