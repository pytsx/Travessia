// Installed before navigation, including in frames. Never drain getError or change GL state.
export async function traceFramebuffers(page, route) {
  console.log('WebGL',page.context().browser().version(),route)
  await page.addInitScript(route=>{
    const ids=new WeakMap(), seen=new WeakSet(), recent=new WeakMap(), contexts=[]
    const canvas=HTMLCanvasElement.prototype, getContext=canvas.getContext
    canvas.getContext=function(type,...args){
      const ctx=getContext.call(this,type,...args)
      if(type==='webgl2'&&ctx&&!ids.has(ctx)){
        contexts.push(new WeakRef(ctx))
        console.info('Studio.gl '+JSON.stringify({route,phase,canvas:this.id,context:id(ctx),
          antialias:ctx.getContextAttributes()?.antialias}))
      }
      return ctx
    }
    window.studioFramebufferState=()=>contexts.flatMap(ref=>{
      const gl=ref.deref()
      if(!gl)return []
      return [{route,phase,context:id(gl),canvas:gl.canvas.id,jsBlit:seen.has(gl),
        read:id(gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)),draw:id(gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)),
        recent:recent.get(gl)??[]}]
    })
    let serial=0, phase='open'
    const id=o=>{
      if(!o)return 'default'
      if(!ids.has(o))ids.set(o,++serial)
      return ids.get(o)
    }
    for(const name of ['click','change','keydown'])addEventListener(name,e=>{
      phase=name+' '+(e.target?.closest?.('[id]')?.id||e.target?.tagName)+(e.key?' '+e.key:'')
    },true)
    const proto=WebGL2RenderingContext.prototype, original=proto.blitFramebuffer
    proto.blitFramebuffer=function(...args){
      const read=id(this.getParameter(this.READ_FRAMEBUFFER_BINDING))
      const draw=id(this.getParameter(this.DRAW_FRAMEBUFFER_BINDING))
      // A bounded JS receipt distinguishes engine calls from native browser compositing.
      const calls=recent.get(this)??[]
      calls.push({phase,at:performance.now(),read,draw,args})
      if(calls.length>8)calls.shift()
      recent.set(this,calls)
      if(read===draw || !seen.has(this)){
        seen.add(this)
        console.info('Studio.blit '+JSON.stringify({route,phase,context:id(this),canvas:this.canvas.id,
          read,draw,args,stack:new Error().stack.split('\n').slice(1,10)}))
      }
      return original.apply(this,args)
    }
  },route)
  page.on('console',m=>{
    if(/^Studio\.(blit|gl) /.test(m.text()))console.log(m.text())
    if(/GL_INVALID/.test(m.text())){
      console.error('WebGL error',m.text(),m.location())
      framebufferStates(page).then(s=>console.error('After error',JSON.stringify(s)),
        e=>console.error('Context unavailable',e.message))
    }
  })
}

async function framebufferStates(page){
  return Promise.all(page.frames().map(async frame=>{
    try{return {frame:frame===page.mainFrame()?'main':'embedded',contexts:await frame.evaluate(()=>window.studioFramebufferState?.()??[])}}
    catch(e){return {frame:'detached',unavailable:e.message}}
  }))
}

export async function framebufferCheckpoint(page,phase){
  const contexts=await framebufferStates(page)
  console.log('Studio.frame',phase,JSON.stringify(contexts))
}
