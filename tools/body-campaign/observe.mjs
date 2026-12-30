// Use only with node --import ... tools/build.mjs --test. Keep the
// campaign entry, selection, controls and camera intact. In A only,
// withhold the new recovery profile on the same #396 motor path.
import {registerHooks} from 'node:module'
import assert from 'node:assert/strict'
assert.ok(process.argv.includes('--test'))
registerHooks({load(url,ctx,next){
  if(!url.endsWith('/tools/build.mjs'))return next(url,ctx)
  const current=next(url,ctx)
  const source=Buffer.from(current.source).toString()
  const key='plugins: ['
  assert.equal(source.split(key).length,2)
  const baseline=process.env.CONTROL==='396'
  const plugin=String.raw`{name:'body-witness',setup(b){
    b.onLoad({filter:/[\\/]campaign-patrol\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      return {contents:file+'\nglobalThis.readPatrol=campaignPatrolState',loader:'js'}
    })
    if(${baseline})b.onLoad({filter:/[\\/]guard-body\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const selection='recipe.recovery.bilateralReplant=true'
      if(file.split(selection).length!==2)throw Error('Campaign opt-in changed')
      return {contents:file.replace(selection,'recipe.recovery.bilateralReplant=false'),loader:'js'}
    })
    // Read the actual previous-frame reactions and predicates inside their
    // closures. Do not reconstruct decisions from the post-solve contacts.
    function inspect(src,marker,extra){
      if(src.split(marker).length!==2)throw Error('Diagnostic marker changed: '+marker)
      return src.replace(marker,extra)
    }
    b.onLoad({filter:/[\\/]articulation[\\/]arm-reach\.js$/},async args=>{
      let file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      file=inspect(file,'function armReach(r,parts,basis,dt,g,surfaces,scale)','function armReach(r,parts,basis,dt,g,surfaces,scale,probe)')
      const marker="if(!pivotFoot.normal||feet.some(f=>f!==pivotFoot&&f.normal)){"
      file=inspect(file,marker,"probe?.read('sweep',{plan,held,latency,baseAtReach,pivot:pivotFoot.s.id,feet:feet.map(p=>[p.s.id,p.normal]),lost:!pivotFoot.normal,other:feet.some(f=>f!==pivotFoot&&f.normal)});"+marker)
      const motor='arm.share=(arm.share??0)*(1-rate)+rate*gain'
      file=inspect(file,motor,motor+";probe?.read(palm.s.id,{seek,target,gain,share:arm.share})")
      return {contents:file,loader:'js'}
    })
    b.onLoad({filter:/[\\/]articulation[\\/]response\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const pick='lead=chooseRelease(f,groups.sole,parts,surfaces,gravity,scale,split,probe)'
      const src=process.env.CONTROL==='420'?inspect(file,pick,'lead=a.normal<b.normal?a:b'):file
      const marker='if(withinBase&&trailAtLoad*face>-reach'
      const sample="probe?.read('transfer',{stageTime,feet,normal:groups.sole.map(p=>[p.s.id,p.normal,p.loaded,p.parent.lower,p.parent.parent.home]),pressure:f.base.pressure,center:f.center,velocity:f.velocity,riseForward,reach,trailAtLoad,face,low,upper,hands,tilt:f.tilt,speed:f.velocity.length(),scale,lost,deepest:f.deepest,gates:{withinBase,forward:trailAtLoad*face>-reach,time:stageTime>=.69,both:feet===2,free:!low,tilt:f.tilt<1.05,slow:f.velocity.length()<.8*scale}});"
      return {contents:inspect(src,marker,sample+marker),loader:'js'}
    })
    b.onLoad({filter:/[\\/]articulation[\\/]dynamics\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const call='armReach(r,parts,basis,world.timestep,Math.abs(world.gravity.y),surfaces,scale)'
      let src=inspect(file,call,call.slice(0,-1)+',probe)')
      src=inspect(src,'probe?.contact(p,m,flipped,normal)','probe?.contact(p,m,flipped,normal,other)')
      src=inspect(src,'function clearance(){',"function clearance(){const pass=physicalClearance();probe?.read('clearance',{pass,rising});return pass} function physicalClearance(){")
      src=inspect(src,'stable=balanced?stable+1:0',"stable=balanced?stable+1:0;probe?.read('balance',{balanced,stable,rising})")
      return {contents:src,loader:'js'}
    })
    b.onLoad({filter:/[\\/]articulation[\\/]controller\.js$/},async args=>{
      const file=await (await import('node:fs/promises')).readFile(args.path,'utf8')
      const src=file
      const marker="adaptiveReach,loadShapes"
      if(src.split(marker).length!==2)throw Error("Changed controller")
      return {contents:src.replace(marker,"adaptiveReach,observeBody:globalThis.bodyLog&&globalThis.bodyObserver(row=>globalThis.bodyLog(id,row)),loadShapes"),loader:'js'}
    })
  }},`
  return {...current,source:source.replace(key,key+plugin)}
}})
