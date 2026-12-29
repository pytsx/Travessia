// Run after node tools/build.mjs --test divina-comedia. Optionally set
// CANOPY_BASE and CANOPY_REVIEW to two separate no-query test builds.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'

const task=process.argv[2]??'smoke',dir=process.env.TREE_PROOF_DIR??'dist/canopy'
const path=(name)=>dir+'/'+name
const save=(name,value)=>writeFileSync(path(name+'.json'),JSON.stringify(value,null,2))
const digest=value=>createHash('sha256').update(value).digest('hex')
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--enable-unsafe-swiftshader','--enable-precise-memory-info','--disable-background-timer-throttling']})
mkdirSync(dir,{recursive:true})
const runData=chapter=>({...fresh('Copa',true),chapter,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890]))})
async function visit(chapter,quality,mode){
  const errors=[],page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true})
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){errors.push(m.text());console.error(m.text())}})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=f=>raf(t=>{
      if(window.frozen)return
      f(t)
      if(window.holdOnLoad&&window.lab?.game?.mode==='play'&&document.querySelector('#loading').hidden)window.frozen=true
    })
  })
  const file=mode==='A'?process.env.CANOPY_BASE:process.env.CANOPY_REVIEW
  const url=pathToFileURL(file||'dist/test-index.html')
  if(!file)url.search='proceduralTree='+(mode==='A'?'classic':'directional')+'&proceduralWood=legacy'
  await page.goto(url.href)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(({data,quality})=>{
    Object.assign(lab.settings,{quality,depthOfField:false,motionBlur:false})
    document.querySelector('#world').requestPointerLock=undefined
    void lab.begin(data)
  },{data:runData(chapter),quality})
  await page.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,chapter)
  const facts=await page.evaluate(({slot,quality})=>{
    window.frozen=true
    const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext()
    d.adapt=()=>1;d.scale=1;d.resize(quality)
    d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
    if(!d.postprocessing)throw Error('HDR required')
    const trees=g.scenery.filter(o=>g.obstacles.includes(o)&&(o.kind==='tree'||o.kind==='cypress'))
    const tree=trees.find(o=>Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001)
    const {x,y,z,h,r}=tree,from={x:x-r-.35,y:y+1,z},to={x:x+r+.35,y:y+1,z}
    if(g.character.clearSegment(from,to)||!g.character.clearSegment(from,to,tree))throw Error('Native tree LOS')
    const roster=()=>JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h,o.spin,g.obstacles.includes(o)]))
    const saved=()=>localStorage.getItem(slot)
    const models=[],resources=new Set(),arrays=new Set()
    const add=attr=>{if(attr?.array)arrays.add(attr.array)}
    v.scene.traverse(o=>{
      if(!o.userData.campaignTree)return
      models.push(o)
      resources.add(o);resources.add(o.material);resources.add(o.geometry)
      add(o.instanceMatrix);add(o.geometry.index)
      for(const a of Object.values(o.geometry.attributes))add(a)
    })
    let disposed=0
    for(const r of resources)r.addEventListener('dispose',()=>disposed++)
    window.released=()=>[resources.size,disposed]
    const initial=roster(),save=saved()
    window.unchanged=()=>initial===roster()&&save===saved()
    g.climate.set('clear');g.climate.update(6);g.environment.update(60,0)
    const state=g.climate.state
    const render=gl.render
    let mainCalls=0,mainTriangles=0
    gl.info.autoReset=false
    gl.render=function(root,eye){
      const target=root===v.scene&&gl.getRenderTarget()?.texture?.name==='Linear HDR'
      const {calls,triangles}=gl.info.render
      const result=render.call(this,root,eye)
      if(target){mainCalls=gl.info.render.calls-calls;mainTriangles=gl.info.render.triangles-triangles}
      return result
    }
    const pixel=new Uint8Array(4)
    window.drawCanopy=(pose,time,diagnostic=false,sync=false)=>{
      const [distance,angle,height,target,offset=0,fov=56]=pose
      const a=angle*Math.PI/180,px=x+Math.cos(a)*distance,pz=z+Math.sin(a)*distance
      cam.fov=fov;cam.updateProjectionMatrix()
      cam.position.set(px,height<0?g.field.height(px,pz)-height:y+height*h,pz)
      cam.lookAt(x+Math.cos(a)*offset,y+h*target,z+Math.sin(a)*offset)
      cam.updateMatrixWorld(true)
      state.windTravel=time
      gl.info.reset();mainCalls=mainTriangles=0
      v.age=time;v.animateLevel(time,0,cam)
      const fog=v.scene.fog,density=fog.density
      if(diagnostic)fog.density=.0001
      d.present(v.scene,undefined,undefined,cam)
      fog.density=density
      if(sync)ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel)
    }
    window.snapshot=()=>({
      mainCalls,mainTriangles,calls:gl.info.render.calls,triangles:gl.info.render.triangles,
      ...gl.info.memory,detail:models.reduce((n,m)=>n+(m.userData.campaignTree.sector!=null?m.count:0),0),
      camera:[...cam.position,...cam.quaternion,cam.fov],gl:ctx.getError(),
    })
    window.imageURI=(type='png')=>gl.domElement.toDataURL('image/'+type,.97).split(',')[1]
    return {seed:g.seed,trees:g.scenery.filter(o=>o.kind==='tree'||o.kind==='cypress').length,solid:trees.length,tree:[x,y,z,h,r,tree.spin],roster:initial,save,weather:[state.hour,state.mode,state.wind,state.rain],
      bytes:[...arrays].reduce((sum,a)=>sum+a.byteLength,0),sectors:models.filter(o=>o.userData.campaignTree.sector!=null).length,
      gpu:ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
  },{slot:key('Copa',true),quality})
  assert.ok(facts.save);facts.save=digest(facts.save);facts.roster=digest(facts.roster)
  assert.equal(facts.sectors,mode==='A'?0:8);assert.equal(facts.seed,234890)
  console.log(chapter,quality,mode,facts.gpu,facts.bytes,facts.weather)
  return {page,facts,async close(){
    if(task!=='life')assert.ok(await page.evaluate(()=>unchanged()))
    assert.deepEqual(errors,[]);await page.close()
  }}
}

async function lifecycle(page,chapter){
  const slot=key('Copa',true)
  const saved=await page.evaluate(k=>localStorage.getItem(k),slot)
  const reload=async data=>{
    await page.evaluate(data=>{
      window.holdOnLoad=true
      window.frozen=false
      void lab.begin(data)
    },data)
    await page.waitForFunction(i=>window.frozen&&lab.game?.i===i&&document.querySelector('#loading').hidden,data.chapter,{polling:50})
    const result=await page.evaluate(k=>{
      let count=0
      lab.view.scene.traverse(o=>{if(o.userData.campaignTree)count++})
      return {releases:released(),count,save:localStorage.getItem(k)}
    },slot)
    assert.equal(result.releases[0],result.releases[1])
    return result
  }
  const away=await reload(runData(5-chapter))
  const checks=await page.evaluate(()=>{
    const found=new Set()
    lab.view.scene.traverse(o=>{if(o.userData.campaignTree)for(const r of [o,o.geometry,o.material])found.add(r)})
    let n=0
    for(const r of found)r.addEventListener('dispose',()=>n++)
    window.released=()=>[found.size,n]
    return found.size
  })
  const back=await reload(JSON.parse(saved))
  assert.ok(checks>0&&away.count>0&&back.count>0)
  assert.equal(back.save,saved)
  const route=await page.evaluate(()=>{
    const g=lab.game,v=lab.view,d=v.display,gl=d.gl,ctx=gl.getContext(),pixel=new Uint8Array(4)
    d.adapt=()=>1;d.scale=1;d.resize(lab.settings.quality)
    const start=[g.p.x,g.p.z,g.p.yaw],poses=[],ms=[]
    const input={x:0,z:1,aim:false,walk:true,free:false,run:false,primary:false,secondary:false,look:0,tilt:0}
    let meters=0,turn=0
    for(let i=0;i<300;i++){
      const {x,z,yaw}=g.p
      input.look=i>=60&&i<255?.9:0
      input.tilt=i<21?.46:0
      const t=performance.now()
      gl.info.reset()
      g.tick(1/60,input);v.draw(1/60,null)
      ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel)
      if(i>=60)ms.push(performance.now()-t)
      meters+=Math.hypot(g.p.x-x,g.p.z-z)
      turn+=Math.abs(Math.atan2(Math.sin(g.p.yaw-yaw),Math.cos(g.p.yaw-yaw)))
      poses.push([g.p.x,g.p.y,g.p.z,g.p.yaw,...v.cam.position,...v.cam.quaternion])
    }
    ms.sort((a,b)=>a-b)
    return {start,meters,turn,poses,p95:ms[Math.ceil(.95*ms.length)-1],p99:ms[Math.ceil(.99*ms.length)-1],
      gl:ctx.getError(),mode:g.mode,frames:ms.length}
  })
  route.poses=digest(JSON.stringify(route.poses))
  console.log('lifecycle',away.releases,back.releases,route)
  assert.ok(route.meters>1&&route.turn>2);assert.equal(route.gl,0)
  return {away:away.releases,back:back.releases,save:digest(back.save),route}
}

const stills={
  close:[5.3,142,.62,.68,2.2,48],
  under:[1.55,142,-1.65,.72,0,68],
  inside:[1.42,138,.535,.80,0,70],
  mid:[22,142,.55,.66,0,46],
  far:[49,142,.79,.70,0,39],
  walk:[8,142,-1.65,.55,0,70],
}

// All transitions in the footage are camera motion or hard cuts. Keep
// temporal history on the continuous orbit and throughout the dolly.
const shotsInOrder=[
  ['close',72,t=>[6.2-1.4*t,132+20*t,.57+.09*t,.69,2.2,48]],
  ['under',60,t=>[1.80-.43*t,111+62*t,-1.65,.73,0,68]],
  ['inside',60,t=>[1.65-.4*t,126+24*t,.516+.04*t,.80,0,70]],
  ['orbit',216,t=>[8.5,142+360*t,.35+.12*Math.sin(t*Math.PI),.681,0,66]],
  ['dolly',144,t=>[8.5+40.5*t,142,.35+.44*t,.68+.02*t,0,66-27*t]],
]
async function movie(page,name){
  const frames=[],folder=path(name)
  mkdirSync(folder,{recursive:true})
  for(const [kind,count,pose] of shotsInOrder){
    console.log(name,kind,frames.length)
    for(let i=0;i<count;i+=6){
      const rows=await page.evaluate(({poses,reset,frame})=>{
        if(reset){
          lab.view.display.post.reset()
          for(let j=0;j<5;j++)drawCanopy(poses[0],6+frame/24,true)
        }
        return poses.map((p,k)=>{
          drawCanopy(p,6+(frame+k)/24,true)
          return {info:snapshot(),jpeg:imageURI('jpeg')}
        })
      },{poses:Array.from({length:6},(_,j)=>pose((i+j)/(count-1))),reset:i===0&&kind!=='dolly',frame:frames.length})
      for(const {info,jpeg} of rows){
        assert.equal(info.gl,0);assert.ok(info.mainCalls>0)
        writeFileSync(folder+'/'+String(frames.length).padStart(4,'0')+'.jpg',Buffer.from(jpeg,'base64'))
        frames.push({kind,...info})
      }
    }
  }
  return frames
}

async function atlasAudit(page){
  // Independent WebGL context, actual image decoded by the game. Read the
  // driver-generated mips, sample a regular bilinear sub-texel grid and
  // compare the two cutoffs at each *integer sampled mip*, before bias.
  return page.evaluate(()=>{
    const source=lab.view.tex.plants.leaf.tex.image
    const gl=document.createElement('canvas').getContext('webgl2')
    const texture=gl.createTexture(),fbo=gl.createFramebuffer(),results=[]
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.SRGB8_ALPHA8,gl.RGBA,gl.UNSIGNED_BYTE,source)
    gl.generateMipmap(gl.TEXTURE_2D);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
    for(let mip=0,w=source.width;w>0;mip++,w>>=1){
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,mip)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Unreadable foliage mip')
      const data=new Uint8Array(w*w*4)
      gl.readPixels(0,0,w,w,gl.RGBA,gl.UNSIGNED_BYTE,data)
      const cut=.31+.115*Math.min(mip*.5,1)+.045*Math.min(1,Math.max(0,(mip-2)*.5))-.037*Math.max(mip-5,0)
      let raw=0,corrected=0
      for(let y=0;y<w;y++)for(let x=0;x<w;x++){
        const a=(y*w+x)*4+3,b=(y*w+(x+1)%w)*4+3,c=(a+w*4)%data.length,d=(b+w*4)%data.length
        for(let j=.0625;j<1;j+=.125)for(let i=.0625;i<1;i+=.125){
          const v=((data[a]*(1-j)+data[c]*j)*(1-i)+(data[b]*(1-j)+data[d]*j)*i)/255
          if(v>=.31)raw++
          if(v>=cut)corrected++
        }
      }
      results.push({mip,w,raw:raw/(w*w*64),candidate:mip>7?null:corrected/(w*w*64)})
    }
    gl.deleteTexture(texture);gl.deleteFramebuffer(fbo)
    if(gl.getError())throw Error('Atlas GL error')
    return results
  })
}
async function shots(page,name){
  const frames={}
  for(const [view,pose] of Object.entries(stills)){
    const {png,info}=await page.evaluate(p=>{
      lab.view.display.post.reset()
      for(let j=0;j<4;j++)drawCanopy(p,6,true)
      return {png:imageURI(),info:snapshot()}
    },pose)
    assert.equal(info.gl,0);assert.ok(info.mainCalls>0)
    frames[view]=info
    writeFileSync(path(name+'-'+view+'.png'),Buffer.from(png,'base64'))
    console.log(view,info.mainCalls,info.mainTriangles,info.detail)
  }
  return frames
}

async function benchmark(page){
  const samples=Number(process.env.FRAMES??360)
  const client=await page.context().newCDPSession(page)
  await page.evaluate(n=>{
    // One orbit at eye height and one out-and-back dolly through both
    // distance boundaries. No screenshots, sleep or encoding inside timing.
    const poses=Array.from({length:n},(_,i)=>{
      const f=i/n,a=142+Math.min(1,f*2)*360
      const t=f<.5?0:Math.sin((f-.5)*2*Math.PI)**2
      return [5.8+45*t,a,-1.65,.61,0,62-30*t]
    })
    window.sample=(count,stride)=>{
      const records=new Float64Array(count*7)
      for(let i=0;i<count;i++){
        const pose=poses[(i*stride)%n],time=6+i/30
        const start=performance.now()
        drawCanopy(pose,time,false,true)
        const ms=performance.now()-start,info=snapshot(),k=i*7
        if(info.gl||!info.mainCalls)throw Error('Missing native render')
        records[k]=ms;records[k+1]=info.calls;records[k+2]=info.triangles
        records[k+3]=info.mainCalls;records[k+4]=info.mainTriangles
        records[k+5]=info.detail;records[k+6]=info.textures
      }
      return Array.from(records)
    }
    sample(60,Math.max(1,Math.floor(n/60)))
  },samples)
  const heap=async()=>{
    await client.send('HeapProfiler.collectGarbage')
    return (await client.send('Runtime.getHeapUsage')).usedSize
  }
  const before=await heap()
  const result=await page.evaluate(n=>sample(n,1),samples)
  const after=await heap()
  const rows=Array.from({length:samples},(_,i)=>result.slice(i*7,i*7+7))
  const times=rows.map(r=>r[0]).sort((a,b)=>a-b)
  const percentile=p=>times[Math.ceil(samples*p)-1]
  // Sampling is a separate lap and includes short lived GC'd JS objects.
  await client.send('HeapProfiler.startSampling',{samplingInterval:4096,
    includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true})
  await page.evaluate(n=>{sample(90,Math.max(1,Math.floor(n/90)))},samples)
  const {profile}=await client.send('HeapProfiler.stopSampling')
  const sampledBytes=profile.samples.reduce((sum,s)=>sum+s.size,0)
  await client.detach()
  const summary={p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),before,after,allocationEstimate:Math.round(sampledBytes/90)}
  console.log(summary)
  return {summary,columns:['ms','calls','triangles','hdrCalls','hdrTriangles','detail','textures'],rows}
}

const chapters=(process.env.CHAPTERS??'0,5').split(',').map(Number)
const modes=process.env.MODES??'AB'
const qualities=(process.env.QUALITIES??'1').split(',').map(Number)
try{
  for(const chapter of chapters)for(const q of qualities)for(const mode of modes){
    const {page,facts,close}=await visit(chapter,q,mode)
    const name=chapter+'-q'+q+'-'+mode
    if(chapter===0&&mode==='B'&&task==='smoke')save('atlas',await atlasAudit(page))
    const data=task==='bench'?await benchmark(page):task==='life'?await lifecycle(page,chapter):
      task==='movie'?await movie(page,name):await shots(page,name)
    save(name+'-'+task,{facts,data});await close()
  }
}finally{await browser.close()}
