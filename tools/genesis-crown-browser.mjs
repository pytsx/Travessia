// Native scene capture with a fixed camera and real campaign daylight.
// Run once per HTML to compare commits without a release-only test switch.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import assert from 'node:assert/strict'
const [page,out]=process.argv.slice(2),age=Number(process.env.AGE??0)
await mkdir(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const p=await b.newPage({offline:true,viewport:{width:960,height:620}})
const errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,850))})
p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,1200))}})
p.setDefaultTimeout(410000)
await p.addInitScript(()=>{
 const raf=requestAnimationFrame.bind(window)
 window.requestAnimationFrame=fn=>raf(function tick(t){
  if(window.ready)return
  fn(t)
  if(window.lab?.view?.scene&&lab.game?.forestVisit&&document.querySelector('#loading')?.hidden)window.ready=true
 })
 Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
})
try{
 await p.goto(pathToFileURL(page).href)
 await p.getByText('Campanha',{exact:true}).first().click()
 const seed=234890
 await p.evaluate(data=>{
   Object.assign(lab.settings,{quality:1,cloudDetail:0,postprocessing:true,third:false,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false})
   void lab.begin(data)
 },{...fresh('Talude'),origin:'fire',seeds:{0:seed,1:(seed+0x9e3779b9)>>>0},...(age?{genesis:1,genesisAge:age,genesisWindSeed:seed}:{})})
 await p.waitForFunction(()=>window.ready,undefined,{polling:300})
 console.log('Campaign ready',page,age)
 const frames=[]
 const places=[
  ['encosta',0,7,3.9,3.7,1.65],['galho',175,4,3.25,3.1,1.65],
  ['copa',335,8,5,4.2,1],['casca',303,1.65,1.8,1.6,0],
  ['perfil',7,4.4,3.3,3.5,2.35]]
 for(const [name,angle,r,h,look,dz] of places){
  const frame=await p.evaluate(({angle,r,h,look,dz})=>{
   const g=lab.game,v=lab.view,d=v.display,gl=d.gl,cam=v.cam,ctx=gl.getContext()
   const o=g.scenery.find(o=>o.kind==='tree'&&Math.hypot(o.x+43.2767873,o.z-13.95128589)<.001)
   if(!o)throw Error('Missing reference tree')
   const {x,y,z}=o,a=angle*Math.PI/180,wind=6
   g.climate.set('clear')
   const phase=((12-(g.field.spec.hour??9)+24)%24)*(g.field.spec.daySeconds??360)/24
   const weather=g.climate.update(phase)
   cam.fov=59;cam.updateProjectionMatrix()
   cam.position.set(x+Math.cos(a)*r,y+h,z+Math.sin(a)*r)
   cam.lookAt(x,y+look,z+dz);cam.updateMatrixWorld(true)
   weather.windTravel=wind;v.age=wind;v.animateLevel(wind,0,cam);v.animateLevel.daylight.invalidate()
   d.post?.reset();gl.info.reset()
   d.render(v.scene,cam)
   ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,new Uint8Array(4))
   return {png:gl.domElement.toDataURL('image/png'),owner:[x,y,z,o.h,o.r,o.spin],
     trees:g.forestVisit.manifest.trees.length,seed:g.seed,age:g.field.genesis?.year??0,
     camera:[...cam.position,...cam.quaternion,cam.fov],hour:weather.hour,wind,gl:ctx.getError()}
  },{angle,r,h,look,dz})
  assert.equal(frame.gl,0)
  await writeFile(out+'/'+name+'.png',Buffer.from(frame.png.split(',')[1],'base64'))
  delete frame.png;frames.push({name,...frame})
  console.log('Frame',name,frame.trees,frame.age)
  await writeFile(out+'/cameras.json',JSON.stringify(frames,null,2))
 }
 assert.deepEqual(errors,[])
}finally{await b.close()}
