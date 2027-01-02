// Run after the tests have stopped. Uncached pairs, interleaved frame order,
// identical lighting, projection and flexion clip, GPU completion via readback.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {verify} from './verify.mjs'

const out=process.argv[2]??'.cache/anatomy'
await mkdir(out,{recursive:true})
const profile=await readFile('engine/src/shoulder-v1.json','utf8')
function memory(){
  if(!global.gc)return null
  global.gc()
  const before=process.memoryUsage().heapUsed
  const copies=Array.from({length:4096},()=>JSON.parse(profile))
  global.gc()
  const retained=process.memoryUsage().heapUsed-before
  return Math.round(retained/copies.length)
}
const release={...verify(),approxParsedBytes:memory()}
const {outputFiles:[bundle]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {compileHumanBody} from './engine/src/body-factory.js'
  import {humanRig,bodyMesh} from './engine/src/humans.js'
  import {flexionClip} from './engine/src/body-muscle-view.js'
  window.api={T,compileHumanBody,humanRig,bodyMesh,flexionClip}`},
  bundle:true,write:false,loader:{'.gz':'binary','.webp':'empty'}})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:780}})
  await page.addScriptTag({content:bundle.text})
  const stats=await page.evaluate(()=>{
    const {T,compileHumanBody,humanRig,bodyMesh,flexionClip}=window.api
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
    renderer.setSize(640,360)
    const gl=renderer.getContext(),pixel=new Uint8Array(4)
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
    const camera=new T.OrthographicCamera(-.32,.32,.18,-.18,.01,10)
    const build=(mode,height)=>compileHumanBody(null,{model:'man',body:{height,muscle:.56,fat:-.26},
      ...(mode?{referenceProfile:'shoulder-v1'}:{})})
    const generation=[[],[]],frames=[[],[]]
    for(let n=-4;n<20;n++)for(const mode of n%2?[1,0]:[0,1]){
      const start=performance.now()
      build(mode,1.77+n*.002)
      if(n>=0)generation[mode].push(performance.now()-start)
    }
    const pair=[0,1].map(mode=>{
      const source=build(mode,1.83)
      const scene=new T.Scene()
      scene.background=new T.Color(0x17232f)
      const key=new T.DirectionalLight(0xfff6e8,2.6)
      key.position.set(-2,4,2)
      const rim=new T.DirectionalLight(0xc2e2ff,1.8)
      rim.position.set(3,2,-3)
      scene.add(key,rim,new T.HemisphereLight(0xe3f5ff,0xd5bcac,1.25))
      const rig=humanRig(scene,source)
      rig.source=source
      const clay=new T.Color(0xc9ae99)
      const mesh=bodyMesh(rig.root,rig.skeleton,source,{fullHead:true,color:()=>clay})
      const mixer=new T.AnimationMixer(rig.root)
      const action=mixer.clipAction(flexionClip(rig,mesh.units))
      action.setLoop(T.LoopOnce,1)
      action.clampWhenFinished=true
      const g=mesh.geometry
      const attrs=[g.index,...Object.values(g.attributes),...Object.values(g.morphAttributes).flat()]
      const bytes=attrs.reduce((n,a)=>n+a.array.byteLength,0)
      return {scene,mixer,action,bytes,triangles:g.index.count/3,vertices:g.attributes.position.count}
    })
    function render(item,angle){
      if(angle!==null){
        item.action.play()
        item.action.paused=true
        item.action.time=angle
        item.mixer.update(0)
      }
      renderer.render(item.scene,camera)
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      if(gl.getError()||renderer.info.render.triangles!==item.triangles)throw Error('Invalid frame')
    }
    const canvas=document.createElement('canvas')
    canvas.width=1280
    canvas.height=780
    document.body.style.margin='0'
    document.body.append(canvas)
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#101b26'
    ctx.fillRect(0,0,1280,780)
    for(const [row,angle] of [null,80].entries()){
      const x=angle===null?.275:.181,y=angle===null?1.416:1.371
      camera.position.set(x+.34,y+.18,2)
      camera.lookAt(x,y,0)
      for(const [i,item] of pair.entries()){
        render(item,angle)
        ctx.drawImage(renderer.domElement,i*640,60+360*row)
        ctx.font='600 19px sans-serif'
        ctx.fillStyle=i?'#8be6c4':'#d5dae2'
        ctx.fillText(i?'B    Ombros e braços · Perfil v1':'A    Padrão',i*640+26,37)
      }
    }
    for(let n=-10;n<60;n++)for(const mode of n%2?[1,0]:[0,1]){
      const start=performance.now()
      render(pair[mode],60+50*Math.sin(n*.18))
      if(n>=0)frames[mode].push(performance.now()-start)
    }
    const summary=a=>{
      a.sort((x,y)=>x-y)
      return {p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1]}
    }
    return {gpu,pair:pair.map(({bytes,vertices,triangles},i)=>({bytes,vertices,triangles,
      generateMs:summary(generation[i]),frameMs:summary(frames[i]),
      fps:1000*frames[i].length/frames[i].reduce((a,b)=>a+b,0)}))}
  })
  await page.screenshot({path:out+'/shoulder-ab.jpg',quality:94})
  const report=JSON.stringify({release,chrome:browser.version(),...stats},null,2)
  await writeFile(out+'/comparison.json',report+'\n')
  console.log(report)
}finally{await browser.close()}
