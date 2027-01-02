// Matched A/B, one cached torso geometry and independent rigs.
// Read back one pixel to include completion of submitted GPU work.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'

const {outputFiles:[bundle]}=await build({
  stdin:{contents:"import * as T from 'three';import * as H from './engine/src/humans.js';window.api={T,H}",resolveDir:process.cwd()},
  bundle:true,write:false,loader:{'.gz':'binary','.webp':'empty'}
})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({offline:true})
  page.on('pageerror',e=>console.error(e))
  page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  await page.addScriptTag({content:bundle.text})
  const result=await page.evaluate(async()=>{
    const {T,H}=window.api
    const source=(await H.actors()).man
    const renderer=new T.WebGLRenderer({antialias:false})
    renderer.setSize(640,480)
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
    const camera=new T.OrthographicCamera(-8,8,7,-5,.01,30)
    camera.position.z=10
    const base=H.humanRig(new T.Group(),source)
    const template=H.bodyMesh(base.root,base.skeleton,source,{color:()=>({r:1,g:1,b:1})})
    const geometry=template.geometry
    const plain=new T.BufferGeometry()
    for(const [id,a] of Object.entries(geometry.attributes))plain.setAttribute(id,a)
    plain.setIndex(geometry.index)
    const scenes=[plain,geometry].map(g=>{
      const scene=new T.Scene(),rigs=[]
      scene.add(new T.HemisphereLight(0xffffff,0xaaaaaa,2))
      for(let i=0;i<32;i++){
        const rig=H.humanRig(scene,source)
        const mesh=H.bindHumanMesh(rig.root,rig.skeleton,{geometry:g,material:template.material,boundingSphere:template.boundingSphere})
        mesh.frustumCulled=false
        rig.root.position.set(i%8*2-7,Math.floor(i/8)*2.5-4,0)
        rigs.push({rig,mesh,rest:rig.bones.upperarm_l.quaternion.clone()})
      }
      return {scene,rigs}
    })
    const pixel=new Uint8Array(4),rows=[]
    for(const count of [1,8,32]){
      const times=[[],[]]
      for(const {scene,rigs} of scenes){
        for(const [i,{rig}] of rigs.entries()){
          if(i<count)scene.add(rig.root)
          else rig.root.removeFromParent()
        }
      }
      for(let n=-12;n<100;n++)for(const mode of n%2?[1,0]:[0,1]){
        const {scene,rigs}=scenes[mode]
        const start=performance.now()
        for(let i=0;i<count;i++){
          const {rig,rest}=rigs[i]
          rig.bones.upperarm_l.quaternion.copy(rest)
          rig.bones.upperarm_l.rotateX(.7*Math.sin(i+n*.17))
        }
        renderer.render(scene,camera)
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        if(n>=0)times[mode].push(performance.now()-start)
        if(renderer.info.render.calls!==count||gl.getError())throw Error('invalid render')
      }
      rows.push({count,ms:times.map(a=>{a.sort((a,b)=>a-b);return {p50:a[49],p95:a[94]}})})
    }
    const attrs=geometry.morphAttributes
    const bytes=Object.values(attrs).flat().reduce((sum,a)=>sum+a.array.byteLength,0)
    const active=scenes[1].rigs[0].mesh.morphTargetInfluences.some(x=>x>0)
    return {gpu,active,channels:attrs.position.length,vertices:geometry.attributes.position.count,bytes,rows}
  })
  assert.ok(result.active&&result.channels===18)
  console.log(JSON.stringify(result,null,2))
}finally{await browser.close()}
