import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const [html,folder]=process.argv.slice(2);mkdirSync(folder,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const cameras={
 side:[16.76572065837797,3.0155679054759745,.5707458338275764,.0026756171356600317,.988924405156388,-.017962639345652395,.14730480490047018,45],
 whole:[16.945258212827387,3.3355679054759744,1.8885721754000617,-.03970576961124948,.2013104852112108,.00816724543049774,.9786883244964574,54],
 walk2:[14.324297007283842,3.190647038471302,2.526326972339538,0,-.45399049973954686,0,.8910065241883679,58],
 walk6:[11.088229029784053,3.190647038471302,4.877467981509431,0,-.45399049973954675,0,.8910065241883679,58]
}
const runs=[];let refinedCamera
try{
 for(const arm of ['C','B','A']){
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
  const u=pathToFileURL(resolve(html));u.searchParams.set('matter','2');u.searchParams.set('rootChart','continuous');u.searchParams.set('barkPeel','v3')
  u.searchParams.set('barkRim',arm!=='A'?'1':'0');u.searchParams.set('barkEdge',arm==='C'?'1':'0')
  await page.goto(u.href);await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.evaluate(data=>{Object.assign(lab.settings,{quality:2,third:false,postprocessing:true,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.arm=true;void lab.begin(data)},{...fresh('Cascas'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
  await page.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:100})
  if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space')
  await page.waitForFunction(()=>window.still,null,{polling:100})
  const meta=await page.evaluate(()=>{
   const game=lab.game,v=lab.view,d=v.display,ctx=d.gl.getContext(),cam=v.cam
   const index=game.scenery.findIndex(o=>['tree','cypress'].includes(o.kind)&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001),tree=game.scenery[index]
   if(!tree)throw Error('Missing actual tree')
   const owned=game.forestVisit.tree(index),[data,indices,profile]=owned.model.wood[0],model=owned.model
   const mats=new Map(),renderCounts=new Set()
   v.scene.traverse(o=>{const ms=Array.isArray(o.material)?o.material:[o.material];for(const m of ms)if(m?.name==='PBR / forest-bark'){if(!mats.has(m))mats.set(m,{prior:m.onBeforeCompile,key:m.customProgramCacheKey});if(o.geometry)renderCounts.add(o.geometry.attributes.position.count)}})
   if(!mats.size)throw Error('Missing live PBR bark materials')
   let refined=null,best=0
   for(const p of profile.bark.panels)if(p.outline.length>8&&p.branch===0)for(const e of p.rim){
    const {vertices,weights}=p.substrate[e.top-p.firstVertex],base=[0,0,0]
    for(let j=0;j<3;j++)for(let k=0;k<3;k++)base[k]+=data[vertices[j]*5+k]*weights[j]
    const matrix=owned.descriptor.m.elements
    const transform=q=>[matrix[0]*q[0]+matrix[4]*q[1]+matrix[8]*q[2]+matrix[12],matrix[1]*q[0]+matrix[5]*q[1]+matrix[9]*q[2]+matrix[13],matrix[2]*q[0]+matrix[6]*q[1]+matrix[10]*q[2]+matrix[14]]
    const bottom=transform(data.slice(e.bottom*5,e.bottom*5+3)),origin=transform(base),top=transform(data.slice(e.top*5,e.top*5+3))
    const q=bottom.map((x,k)=>x-origin[k]),t=top.map((x,k)=>x-origin[k]),gap=q.reduce((sum,x,k)=>sum+x*t[k],0)/Math.hypot(...t)
    if(gap<=best)continue;best=gap
    const slot=game.forestVisit.reaction.branchPose?.owner(owned.row.id)?.slot,attr=profile.rootGround,extra=profile.rootGroundExtra,offsets=slot===undefined?null:game.forestVisit.grounding?.values.slice(slot*24,slot*24+24)
    if(attr&&offsets){
     const a=e.top*3,b=e.top*4,w=attr[a+2];let dy=offsets[attr[a]]*(1-w)+offsets[attr[a+1]]*w
     if(extra&&extra[b+3]){const t=extra[b+2],mix=extra[b+3];dy=dy*(1-mix)+(offsets[extra[b]]*(1-t)+offsets[extra[b+1]]*t)*mix}
     bottom[1]+=dy;origin[1]+=dy
    }
    const len=Math.hypot(q[0],q[2]),n=[q[0]/len,0,q[2]/len],tangent=[-n[2],0,n[0]],point=bottom.map((x,k)=>(x+origin[k])/2)
    const centre=point.map((x,k)=>x+(k===1?.12:0))
    cam.fov=52;cam.position.set(centre[0]+n[0]*.34+tangent[0]*.7,centre[1]+.02,centre[2]+n[2]*.34+tangent[2]*.7);cam.lookAt(...centre);cam.updateMatrixWorld(true)
    refined={plate:p.id,worldGap:gap,camera:[...cam.position,...cam.quaternion,cam.fov],points:p.outline.length}
   }
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   game.climate.set('clear');const phase=((12-(game.field.spec.hour??9)+24)%24)*(game.field.spec.daySeconds??360)/24
   const weather=game.climate.update(phase);game.environment.update(60,0);weather.windTravel=6;v.age=6;d.gl.info.autoReset=false
   window.rimShot=(mode,camera)=>{
    cam.fov=camera[7];cam.updateProjectionMatrix();cam.position.fromArray(camera);cam.quaternion.fromArray(camera,3);cam.updateMatrixWorld(true)
    for(let i=0;i<10;i++)v.animateLevel(6,0,cam,false)
    for(const [m,{prior,key}] of mats){
     m.onBeforeCompile=mode==='lit'?prior:function(shader,renderer){prior.call(this,shader,renderer)
      const opaque='#include <opaque_fragment>'
      if(!shader.fragmentShader.includes(opaque))throw Error('Missing diagnostic shader marker')
      shader.fragmentShader=shader.fragmentShader.replace(opaque,'outgoingLight=normal*.5+.5;\n'+opaque)
     }
     m.customProgramCacheKey=mode==='lit'?key:function(){return key.call(this)+'-rim-diagnostic-'+mode};m.needsUpdate=true
    }
    v.animateLevel.daylight.invalidate();d.post.reset();d.gl.info.reset();d.render(v.scene,cam);ctx.finish()
    if(ctx.getError()!==ctx.NO_ERROR)throw Error('Native GL error')
    return {camera:[...cam.position,...cam.quaternion,cam.fov],...d.gl.info.render,shot:d.gl.domElement.toDataURL('image/jpeg',.94)}
   }
   return {pos:[tree.x,tree.y,tree.z,tree.r],seed:game.seed,weather:[weather.hour,weather.rain,weather.wind,weather.cloud],backend:ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),triangles:model.stats.triangles,physicalVertices:data.length/5,physicalIndices:indices.length,ids:profile.bark.panels.map(p=>p.id),rim:!!profile.barkRimChart,edgeExtra:profile.bark.edgeExtraTriangles??0,renderCounts:[...renderCounts].sort((a,b)=>a-b),refined}
  })
  if(arm==='C'){assert.ok(meta.refined?.points>8);refinedCamera=meta.refined.camera}
  console.log(arm,meta)
  const rows=[]
  for(const [name,mode,camera] of [['side','lit',cameras.side],['side-normal','normal',cameras.side],['whole','lit',cameras.whole],['refined','lit',refinedCamera],['walk2','lit',cameras.walk2],['walk6','lit',cameras.walk6]]){
   const {shot,...row}=await page.evaluate(([m,c])=>rimShot(m,c),[mode,camera])
   writeFileSync(join(folder,arm+'-'+name+'.jpg'),Buffer.from(shot.split(',')[1],'base64'));rows.push({name,...row});console.log(arm,name,row.calls,row.triangles)
   assert.deepEqual(errors,[])
  }
  runs.push({arm,meta,rows});await page.close()
 }
 for(const run of runs.slice(1)){
  for(const key of ['pos','seed','weather','ids'])assert.deepEqual(runs[0].meta[key],run.meta[key])
  for(let j=0;j<runs[0].rows.length;j++)assert.deepEqual(runs[0].rows[j].camera,run.rows[j].camera)
 }
 assert.deepEqual(runs[1].meta.triangles,runs[2].meta.triangles);assert.equal(runs[1].meta.physicalVertices,runs[2].meta.physicalVertices);assert.equal(runs[1].meta.physicalIndices,runs[2].meta.physicalIndices)
 assert.equal(runs[0].meta.triangles[0]-runs[1].meta.triangles[0],runs[0].meta.edgeExtra)
 writeFileSync(join(folder,'receipt.json'),JSON.stringify(runs,null,2));console.log('PASS native rim/edge diagnostic')
}finally{await browser.close()}
