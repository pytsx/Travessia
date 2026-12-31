import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const [html,folder]=process.argv.slice(2);mkdirSync(folder,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const runs=[];let target
try{
 for(const arm of ['v3','1']){
  const page=await newNativeAudioPage(browser,{viewport:{width:840,height:560},offline:true}),errors=[]
  page.setDefaultTimeout(150000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/.test(m.text()))errors.push(m.text().slice(0,1000))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(t=>{if(window.still)return;fn(t);if(window.arm&&!lab.film&&lab.game?.mode==='play'&&document.querySelector('#loading').hidden)window.still=true})
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  })
  const u=pathToFileURL(resolve(html));u.searchParams.set('matter','2');u.searchParams.set('barkPeel',arm)
  await page.goto(u.href)
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.evaluate(data=>{Object.assign(lab.settings,{quality:2,third:false,postprocessing:true,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.arm=true;void lab.begin(data)},{...fresh('Cascas'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
  await page.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:100})
  if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space')
  await page.waitForFunction(()=>window.still,null,{polling:100})
  const meta=await page.evaluate(()=>{
   const game=lab.game,v=lab.view,d=v.display,ctx=d.gl.getContext()
   const index=game.scenery.findIndex(o=>['tree','cypress'].includes(o.kind)&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001)
   const tree=game.scenery[index];if(!tree)throw Error('Missing actual tree')
   const owned=game.forestVisit.tree(index),model=owned.model
   const [data,indices,{bark}]=model.wood[0],gap=({top,bottom},panel)=>{
    const {vertices,weights}=panel.substrate[top-panel.firstVertex],base=[0,0,0]
    for(let j=0;j<3;j++)for(let k=0;k<3;k++)base[k]+=data[vertices[j]*5+k]*weights[j]
    const delta=base.map((n,k)=>data[top*5+k]-n),bottomDelta=base.map((n,k)=>data[bottom*5+k]-n)
    return delta.reduce((n,x,k)=>n+x*bottomDelta[k],0)/Math.hypot(...delta)
   }
   let open=0,max=0,peak=null;for(const p of bark.panels)for(const e of p.rim){const g=gap(e,p);if(g>.0001){open++;if(g>max){max=g;peak={p,e}}}}
   let directed=null
   if(peak){
    const {p,e}=peak,{vertices,weights}=p.substrate[e.top-p.firstVertex],base=[0,0,0]
    for(let j=0;j<3;j++)for(let k=0;k<3;k++)base[k]+=data[vertices[j]*5+k]*weights[j]
    const matrix=owned.descriptor.m.elements
    const transform=q=>[matrix[0]*q[0]+matrix[4]*q[1]+matrix[8]*q[2]+matrix[12],matrix[1]*q[0]+matrix[5]*q[1]+matrix[9]*q[2]+matrix[13],matrix[2]*q[0]+matrix[6]*q[1]+matrix[10]*q[2]+matrix[14]]
    const top=transform(data.slice(e.top*5,e.top*5+3)),bottom=transform(data.slice(e.bottom*5,e.bottom*5+3)),origin=transform(base)
    const slot=game.forestVisit.reaction.branchPose?.owner(owned.row.id)?.slot,attr=model.wood[0][2].rootGround,extra=model.wood[0][2].rootGroundExtra
    const offsets=slot===undefined?null:game.forestVisit.grounding?.values.slice(slot*24,slot*24+24)
    if(attr&&offsets){
     const a=e.top*3,b=e.top*4,t=attr[a+2]
     let dy=offsets[attr[a]]*(1-t)+offsets[attr[a+1]]*t
     if(extra&&extra[b+3]){const w=extra[b+2],mix=extra[b+3];dy=dy*(1-mix)+(offsets[extra[b]]*(1-w)+offsets[extra[b+1]]*w)*mix}
     top[1]+=dy;bottom[1]+=dy;origin[1]+=dy
    }
    const q=bottom.map((v,k)=>v-origin[k]),len=Math.hypot(q[0],q[2])
    directed={point:bottom.map((v,k)=>(v+origin[k])/2),normal:[q[0]/len,0,q[2]/len],worldGap:Math.hypot(...q),plate:p.id}
   }
   const lobes=model.wood.slice(1).map(([a,i])=>({points:a.length/5,indices:i.length,sig:a.reduce((v,x,k)=>v+x*Math.sin(k+1),0)}))
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   game.climate.set('clear');const phase=((12-(game.field.spec.hour??9)+24)%24)*(game.field.spec.daySeconds??360)/24
   const weather=game.climate.update(phase);game.environment.update(60,0);weather.windTravel=6;v.age=6
   const pos=[tree.x,tree.y,tree.z,tree.r],backend=ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
   window.peelShot=(angle,distance,height,fov,directed=null)=>{
    const cam=v.cam,rad=distance+tree.r,a=angle*Math.PI/180
    cam.fov=fov;cam.updateProjectionMatrix()
    if(directed){
     const {point:p,normal:n}=directed,t=[-n[2],0,n[0]],side=angle<0?-1:1
     cam.position.set(p[0]+n[0]*.23+t[0]*distance*side,p[1]+height,p[2]+n[2]*.23+t[2]*distance*side)
     cam.lookAt(...p)
    }else{cam.position.set(tree.x+rad*Math.cos(a),tree.y+height,tree.z+rad*Math.sin(a));cam.lookAt(tree.x,tree.y+height,tree.z)}
    cam.updateMatrixWorld(true)
    d.gl.info.autoReset=false
    for(let i=0;i<10;i++)v.animateLevel(6,0,cam,false)
    v.animateLevel.daylight.invalidate();d.post.reset();d.gl.info.reset()
    d.render(v.scene,cam);ctx.finish()
    if(ctx.getError()!==ctx.NO_ERROR)throw Error('Native GL error')
    return {camera:[...cam.position,...cam.quaternion,cam.fov],...d.gl.info.render,shot:d.gl.domElement.toDataURL('image/jpeg',.92)}
   }
   return {pos,backend,seed:game.seed,tick:game.tick,weather:[weather.hour,weather.rain,weather.wind,weather.cloud],open,max,indices:indices.length,lobes,directed,triangles:model.stats.triangles,variant:owned.row.variant}
  })
  console.log('Native arm',arm,meta)
  if(arm==='v3'){target=meta.directed;assert.ok(target?.worldGap>.02)}
  const rows=[]
  for(const [name,angle,distance,height,fov,directed] of [
    ['lip-right',1,.50,.04,45,target],['lip-left',-1,.50,-.02,45,target],
    ['whole-lip',1,.83,.07,54,{...target,point:target.point.map((v,k)=>v+(k===1?.23:0))}],
    ['close-side',144,.32,1.2,58],['walk-2m',144,2,1.2,58],['walk-6m',144,6,1.2,58],
    ['mid',144,26,1.2,15],['far',144,49,1.2,9]]){
   const {shot,...row}=await page.evaluate(args=>peelShot(...args),[angle,distance,height,fov,directed])
   writeFileSync(join(folder,arm+'-'+name+'.jpg'),Buffer.from(shot.split(',')[1],'base64'));rows.push({name,...row});console.log('Shot',arm,name,row.calls,row.triangles)
  }
  assert.deepEqual(errors,[]);runs.push({arm,meta,rows});await page.close()
 }
 assert.ok(runs[0].meta.open>0&&runs[1].meta.open>0);assert.ok(runs[0].meta.max<runs[1].meta.max)
 for(const run of runs.slice(1)){
  for(const key of ['pos','seed','weather','indices','triangles','variant'])assert.deepEqual(runs[0].meta[key],run.meta[key])
  for(let j=0;j<runs[0].rows.length;j++)assert.deepEqual(runs[0].rows[j].camera,run.rows[j].camera)
 }
 assert.notEqual(runs[0].meta.lobes[0].sig,runs[1].meta.lobes[0].sig);assert.notEqual(runs[0].meta.lobes[1].sig,runs[1].meta.lobes[1].sig)
 writeFileSync(join(folder,'receipt.json'),JSON.stringify(runs,null,2));console.log('PASS native paired campaign')
}finally{await browser.close()}
