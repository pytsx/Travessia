// Record the Studio body document in both worktrees with a common tripod.
// No second scene, pose solver, physics advance or replacement animation.
import { build } from 'esbuild'
import { readFile,writeFile,mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { actorMeshes } from './optimize-actors.mjs'
const root=resolve(process.argv[2]||'.'),out=resolve(process.argv[3]||'dist/review')
await mkdir(out,{recursive:true})
const adapter={
  name:'record-studio',setup(b){
    b.onLoad({filter:/body-stage\.js$|articulation[\\/](dynamics|motors)\.js$/},async ({path})=>{
      let contents=await readFile(path,'utf8')
      // Read-only diagnostics on the original PD binding for A.
      if(path.endsWith('motors.js'))contents=contents.replace('  motor.configureMotor(target,0,','  motor.reviewK=j.stiffness*gain; motor.reviewD=j.damping*gain; motor.configureMotor(target,0,')
      if(path.endsWith('dynamics.js'))contents=contents.replace('joints.push({id:p.s.id,angle,',
        'joints.push({id:p.s.id,angle,reviewK:p.passive?0:(p.axes?.[0]??p).reviewK,reviewD:p.passive?0:(p.axes?.[0]??p).reviewD,')
      if(path.endsWith('body-stage.js')){
        contents=contents.replace('far.lookAt(target)','far.lookAt(target); canvas.lens(far,elapsed)')
        contents=contents.replace('renderer.render(scene,far)','renderer.render(scene,far); canvas.receipt(frame,far,rig,sim)')
      }
      return {contents,loader:'js'}
    })
  }
}
const source=`
import { bodyStage,bindProfile } from './studio/body-stage.js'
import { actors } from '@travessia/engine/humans'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { npcDocument,compileNpc } from './studio/body-npc.js'
import { Vector3 } from '@travessia/engine/three'
globalThis.start=async()=>{
  await prepareCharacters()
  const lib=await actors(),canvas=document.querySelector('canvas')
  const native=bodyStage(canvas,lib)
  let setup,row
  globalThis.trial=options=>{
    setup=options
    const spec=npcDocument(bindProfile(lib,'man'),options)
    native.reset(compileNpc(spec),'man',false)
    return spec
  }
  canvas.lens=(cam,t)=>{
    const {action,terrain,direction}=setup
    const sign=direction==='back'?-1:1
    const lateral=['left','right'].includes(direction)
    const route=action==='route'
    const travel=terrain==='steps'?1.69:1.83
    const z=route?Math.min(travel,Math.max(0,(t-.70)*1.1*travel/1.83)):0
    const pan=Math.min(1,Math.max(0,(t-(route?4.85:.6))/.9))
    const swing=pan*pan*(3-2*pan)*(setup.strength>40?1:0)
    const target=new Vector3(lateral?(direction==='left'?1:-1)*.64*swing:0,.88+(terrain==='steps'?z/travel*.2:0)-.14*swing,z+(lateral?0:.86*sign*swing))
    const f=lateral?new Vector3(.25,.24,.98):new Vector3(.95,.21,.32*sign)
    const eye=target.clone().addScaledVector(f,3.52)
    cam.position.copy(eye)
    cam.lookAt(target)
  }
  canvas.receipt=(frame,cam,rig,sim)=>{
    const project=p=>{const q=p.clone().project(cam);return [(1+q.x)*.5,(1-q.y)*.5]}
    const joints=frame?.joints??[]
    const owner=frame?.state?'rapier':'kcc'
    row={owner,phase:frame?.control?.stage??frame?.state??frame?.mode,center:frame?.center&&project(frame.center),
      contacts:(frame?.contacts??[]).filter(c=>c.planted??c.signed<=.002).map(c=>[c.id,...project(c.point)]),
      k:['upperarm_l','lowerarm_l','calf_l'].map(id=>{const p=joints.find(j=>j.id===id);return p?[p.stiffness??p.reviewK??0,p.damping??p.reviewD??0]:null}),
      margin:frame?.margin??frame?.base.margin,spin:frame?.spin,depth:frame?.penetration,view:cam.matrixWorld.elements.slice()}
  }
  globalThis.snap=i=>{
    native.advanceTo((i+1)/60)
    native.render()
    return {row,image:canvas.toDataURL('image/jpeg',.966).split(',')[1]}
  }
}
`
const {outputFiles:[file]}=await build({absWorkingDir:root,stdin:{contents:source,resolveDir:root},
  bundle:true,minify:true,write:false,plugins:[adapter,actorMeshes],
  define:{__TEST__:'false'},loader:{'.gz':'binary','.webp':'dataurl'},target:'es2022'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
try{
 const page=await browser.newPage({offline:true,viewport:{width:880,height:756}})
 page.on('pageerror',e=>console.error(e.message))
 await page.setContent('<body style="margin:0"><canvas style="width:880px;height:756px"></canvas></body>')
 await page.addScriptTag({content:file.text})
 await page.evaluate(()=>start())
 for(const arg of process.argv.slice(4)){
   const [name,from,to,stride]=arg.split(':')
   const [terrain,direction,amount]=name.split('-')
   const options={terrain,action:direction?'push':'route',direction:direction??'forward',strength:Number(amount??100)}
   const spec=await page.evaluate(x=>trial(x),options)
   const dir=resolve(out,name)
   await mkdir(dir,{recursive:true})
   await writeFile(dir+'/doc.json',JSON.stringify(spec))
   const rows={}
   for(let i=+from;i<=+to;i+=+stride){
     const {image,row}=await page.evaluate(i=>snap(i),i)
     rows[i]=row
     await writeFile(dir+'/'+i+'.jpg',Buffer.from(image,'base64'))
     if((i-from)%(+stride*60)===0)console.log(name,i,row.phase)
   }
   await writeFile(dir+'/frames.json',JSON.stringify(rows))
 }
}finally{await browser.close()}
