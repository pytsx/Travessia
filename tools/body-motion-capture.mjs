// Record the Studio body document in both worktrees with a common tripod.
// No second scene, pose solver, physics advance or replacement animation.
import { build } from 'esbuild'
import { readFile,writeFile,mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { actorMeshes } from './optimize-actors.mjs'
const backward=(a,b,view)=>({view,strength:a,commands:[a,b].map((force,i)=>({tick:i?140:40,move:0,turn:0,force,angle:180}))})
const review={
  'flat-strike':{view:'strike',commands:[{tick:1,move:1,turn:0,speed:1.55},{tick:40,move:0,turn:0,force:110.56,angle:180}]},
  'steps-brace':{view:'brace',commands:[{tick:45,force:100,angle:0,move:0,turn:0}]},
  'steps-back':{view:'ledge',commands:[{tick:10,move:1,turn:0},{tick:95,move:0,turn:0},{tick:140,move:0,turn:0,force:100,angle:180}]},
  'flat-press':{view:'press',commands:[{tick:40,move:0,turn:0,force:172.75,angle:Math.atan2(-.65844452,-.75262927)*180/Math.PI},
    {tick:140,move:0,turn:0,force:107.96875,angle:Math.atan2(-.66487436,-.74695521)*180/Math.PI}]},
  'flat-sit':backward(100,35,'side'),
  'flat-oblique':{view:'oblique',strength:172.75,commands:[
    {tick:40,move:0,turn:0,force:172.75,angle:Math.atan2(-.65844452,-.75262927)*180/Math.PI},
    {tick:140,move:0,turn:0,force:107.96875,angle:Math.atan2(-.66487436,-.74695521)*180/Math.PI}]},
  'flat-heavy':backward(172.75,107.96875,'front'),
  'flat-side':{view:'walk-side',strength:100,commands:[{tick:10,move:1,turn:0},{tick:159,move:0,turn:0}]},
  'flat-front':{view:'walk-front',strength:100,commands:[{tick:10,move:1,turn:0},{tick:159,move:0,turn:0}]},
  'flat-turn':{view:'walk-front',strength:100,commands:[{tick:1,move:1,turn:1},{tick:295,move:0,turn:0}]},
  'steps-side':{view:'walk-side',strength:100,commands:[{tick:16,move:1,turn:0},{tick:141,move:0,turn:0},{tick:190,move:-1,turn:0},{tick:371,move:0,turn:0}]},
}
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
      // Read the same geometric impulses in the unmodified #291 solver.
      if(path.endsWith('dynamics.js')&&contents.includes('control:response.status()}')){
        contents=contents.replace('contacts=[], joints=[]','contacts=[], reactions=[], joints=[]')
          .replace('if(own && collider.handle<',`if(response&&!own&&normal.y>=.55){
              let ns=0
              for(let i=0;i<m.numContacts();i++)if(m.contactDist(i)<=.002)ns+=Math.max(0,m.contactImpulse(i))*normal.y
              if(ns>0)reactions.push({id:p.s.id,ns})
            }
            if(own && collider.handle<`)
          .replace('control:response.status()}','control:response.status(),reactions}')
      }
      if(path.endsWith('body-stage.js')){
        contents=contents.replace('npc=driveNpc','canvas.observe(rig,mesh);npc=driveNpc')
        contents=contents.replace('far.lookAt(target)','far.lookAt(target); canvas.lens(far,elapsed,sim)')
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
import { createArticulatedContacts } from '@travessia/engine/articulated-body'
import { Vector3 } from '@travessia/engine/three'
globalThis.start=async()=>{
  await prepareCharacters()
  const lib=await actors(),canvas=document.querySelector('canvas')
  const native=bodyStage(canvas,lib)
  let setup,row,observer
  canvas.observe=(rig,mesh)=>{observer=createArticulatedContacts({rig,mesh})}
  globalThis.trial=options=>{
    setup=options
    const {commands,view,...npc}=options
    const spec=npcDocument(bindProfile(lib,'man'),npc)
    if(commands)spec.commands=commands
    native.reset(compileNpc(spec),'man',false)
    return spec
  }
  canvas.lens=(cam,t,sim)=>{
    if(setup.view){
      if(['brace','ledge','press','strike'].includes(setup.view)){
        const press=setup.view==='press',ledge=setup.view==='ledge'
        const at=setup.view==='strike'?new Vector3(0,.88,1.13):press?new Vector3(-.80,.76,-.93):new Vector3(0,.88,ledge?.72:.81)
        const eye=setup.view==='strike'?new Vector3(4.22,.64,-.72):press?new Vector3(2.9,.68,-2.5):new Vector3(3.72,.64,ledge?-.51:.41)
        cam.position.copy(at).add(eye)
        cam.lookAt(at)
        return
      }
      if(setup.view==='oblique'){
        const at=new Vector3(-.62,.79,-.8)
        cam.position.copy(at).add(new Vector3(3.37,.98,-1.65))
        cam.lookAt(at)
        return
      }
      const walking=setup.view.startsWith('walk')
      const z=walking?sim.body.z:-Math.min(1,Math.max(0,(t-2/3)/.95))*(setup.strength>120?1.15:1.04)
      const target=new Vector3(walking?sim.body.x:0,walking?.88+sim.field.height(sim.body.x,z)+sim.body.support:.80,z)
      const eye=setup.view.endsWith('front')?new Vector3(.04,.52,3.34):new Vector3(3.21,.52,.36)
      if(!walking)eye.multiplyScalar(setup.strength>120?1.24:1.17)
      cam.position.copy(target).add(eye)
      cam.lookAt(target)
      return
    }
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
    const overlaps=setup.view&&observer?observer.measure().contacts:[]
    const arms=overlaps.filter(c=>[c.a,c.b].some(id=>/arm_/.test(id)))
    const hands=(frame?.contacts??[]).filter(c=>/^(hand|lowerarm)_/.test(c.id)&&c.signed<=.002)
    const legs=setup.view&&observer?overlaps.filter(c=>[c.a,c.b].every(id=>/^(thigh|calf)_/.test(id))):[]
    const loaded=frame?.reactions?.filter(r=>hands.some(c=>c.id===r.id))
    row={owner,arms:Math.max(0,...arms.map(c=>c.depth)),armNs:loaded?.reduce((s,c)=>s+c.ns,0)??hands.reduce((s,c)=>s+c.impulse*c.normal.y,0),step:sim.ticks-1,legs:Math.max(0,...legs.map(c=>c.depth)),assist:frame?.control?.assistNm,
      effort:joints.find(j=>j.id==='calf_l')?.effort,phase:frame?.control?.stage??frame?.state??frame?.mode,center:frame?.center&&project(frame.center),
      contacts:(frame?.contacts??[]).filter(c=>c.planted??(c.signed<=.002&&(!frame.reactions||frame.reactions.some(r=>c.id===r.id)))).map(c=>[c.id,...project(c.point)]),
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
   if(review[name])Object.assign(options,review[name],{action:'free',direction:'forward'})
   const spec=await page.evaluate(x=>trial(x),options)
   const dir=resolve(out,name)
   await mkdir(dir,{recursive:true})
   await writeFile(dir+'/doc.json',JSON.stringify(spec))
   const rows={}
   for(let i=+from;i<=+to;i+=+stride){
     const {image,row}=await page.evaluate(i=>snap(i),i)
     if(review[name]&&row.step!==i)throw Error('Capture tick mismatch '+i+' / '+row.step)
     rows[i]=row
     await writeFile(dir+'/'+i+'.jpg',Buffer.from(image,'base64'))
     if((i-from)%(+stride*60)===0)console.log(name,i,row.phase)
   }
   await writeFile(dir+'/frames.json',JSON.stringify(rows))
 }
}finally{await browser.close()}
