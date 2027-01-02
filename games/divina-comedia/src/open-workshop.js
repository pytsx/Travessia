import * as T from '@travessia/engine/three'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {snapFloorPlan} from '@travessia/engine/floor-plan'
import {workshopCanvas,paints,pieces,buildPieces} from './workshop-canvas.js'
import {workshopCatalogue} from './workshop-catalogue.js'

const edgePieces=new Set(['wall','window','door'])
const stairs=[[1,0],[0,-1],[-1,0],[0,1]]
function preferredTurns(kind,from,to,grid,player,parts,level){
  const dx=to.x-from.x,dz=to.z-from.z,stroke=Math.hypot(dx,dz)>.12*grid
  if(edgePieces.has(kind)){
    const edgeDistance=n=>Math.abs(n-Math.round(n/grid)*grid)
    const acrossX=stroke?Math.abs(dx)>=Math.abs(dz):edgeDistance(to.z)<=edgeDistance(to.x)
    return acrossX?[0,1]:[1,0]
  }
  if(kind==='stairs'){
    const score=q=>stairs[q][0]*(from.x-player.x)+stairs[q][1]*(from.z-player.z)
    return [0,1,2,3].sort((a,b)=>score(b)-score(a))
  }
  if(kind==='roof'||kind==='room'){
    if(stroke)return Math.abs(dx)>=Math.abs(dz)?[1,0]:[0,1]
    const adjacent=parts.find(p=>p.kind==='roof'&&p.level===level&&Math.hypot(p.x-from.x,p.z-from.z)<1.5*grid)
    if(adjacent)return adjacent.key.endsWith('0')?[0,1]:[1,0]
  }
  return [0]
}

const standard={wood:0,wall:2,stone:4,frame:1,tile:3}
const recipe=i=>({version:1,preset:paints[i][1],color:paints[i][2],seed:1265+i})
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))

// Keep GPU resources only for the nearby, compiled parts. The ghost has
// its own materials, so highlighting never changes the committed surface.
export function workshopView(scene,world){
  const built=new Map(),pool=surfacePool(),cache=new Map()
  let revision=-1
  function material(r){
    const id=JSON.stringify(r)
    if(!cache.has(id))cache.set(id,pool.acquire(r,0))
    return cache.get(id).material
  }
  function update(editor){
    if(revision!==world.revision){
      revision=world.revision
      const wanted=new Map(world.parts.map(p=>[p.key,p]))
      for(const [key,b] of built){
        const p=wanted.get(key)
        if(!p||b.part.instantiate!==p.instantiate){b.dispose();built.delete(key)}
      }
      for(const p of wanted.values()){
        if(!built.has(p.key)){
          const materials={}
          for(const slot of p.finishSlots){
            const r=p.finishRecipes[slot]??(slot in standard?recipe(standard[slot]):null)
            if(r)materials[slot]=material(r)
          }
          const b=p.instantiate({materials})
          scene.add(b.root)
          built.set(p.key,{...b,part:p})
        }
        built.get(p.key).root.position.set(p.x,p.y,p.z)
      }
    }
    for(const {part:p,root} of built.values()){
      root.visible=!editor||p.level<=editor.level&&(p.kind!=='roof'||editor.roofs)
    }
  }
  function hit(ray,level){
    const roots=new Map()
    for(const [key,b] of built)if(b.part.level===level&&b.root.visible)roots.set(b.root,key)
    const mesh=ray.intersectObjects([...roots.keys()],true)[0]?.object
    for(let node=mesh;node;node=node.parent){
      if(roots.has(node))return {key:roots.get(node),slot:mesh.name}
    }
    return {}
  }
  return {update,hit,root:key=>built.get(key)?.root,dispose(){
    for(const b of built.values())b.dispose()
    for(const lease of cache.values())lease.release()
    pool.dispose()
  }}
}

export function openWorkshop(view,canvas,exit){
  const {scene,cam,game:g}=view,w=g.open,plan=w.homestead,{grid,storey}=plan.session.doc
  const originalNear=cam.near
  const keys=new Set(),ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0))
  const editor={level:0,roofs:true,camera,draw,present,keydown,keyup:e=>keys.delete(e.code),dispose}
  let kind='room',turn=0,manualTurn=null,flat=false,paint=0,yaw=g.p.yaw,pitch=.78,zoom=13
  let x=g.p.x+Math.sin(yaw)*2,z=g.p.z-Math.cos(yaw)*2,y=0
  let shown,signature,press,orbit,pointer,drop,presented,outline,rendered=false
  const ghosts=[]
  const mesh=new T.GridHelper(grid*12,12,0xffbc5a,0xffefd2)
  mesh.name='Grade de construção'
  mesh.material.fog=false
  mesh.material.transparent=true
  mesh.material.opacity=.64
  mesh.material.depthWrite=mesh.material.depthTest=false
  mesh.renderOrder=14
  scene.add(mesh)
  const rain=scene.getObjectByName('Rain')
  const fill=new T.HemisphereLight(0xfff4dd,0x8e9bac,1.45)
  fill.visible=false
  scene.add(fill)
  view.display.post?.reset()
  const hud=workshopCanvas(plan),{info}=hud
  const hint=()=>info(kind==='erase'?'Aponte para a peça que deseja remover':kind==='finish'?'Escolha um material e clique na superfície':'Grade de 2,5 m · '+(kind==='room'?'Casa a partir de 6 lenhas':'1 lenha por peça'))
  const clear=()=>{
    for(const b of ghosts)b.dispose()
    ghosts.length=0;shown=signature=drop=presented=null
  }
  function reset(){
    clear();pointer=press=orbit=null;closeContext()
    keys.clear();hint()
  }
  function closeContext(){
    hud.close()
    catalogue.sync(kind,false)
    if(!outline)return
    outline.removeFromParent()
    outline.dispose()
    outline=null
  }
  function select(id){kind=id;turn=0;manualTurn=null;reset()}
  function apply(proposal){
    if(!plan.commit(proposal)){info(proposal?.reason||'Aponte para a grade',true);return}
    reset()
    info(proposal.cost<0?'Peça devolvida · +'+(-proposal.cost)+' lenha':proposal.cost?'Construção salva · −'+proposal.cost+' lenha':'Alteração salva')
  }
  function command(id){
    if(id==='close'){exit();return}
    if(id==='redo'||id==='undo'){apply(plan.preview({kind:id}));return}
    if(id==='flat')flat=!flat
    if(id==='roofs')editor.roofs=!editor.roofs
    if(id==='level')editor.level=1-editor.level
    if(id==='rotate')turn=manualTurn=(turn+1)%(kind==='stairs'?4:2)
    const last=pointer
    reset();pointer=last
  }
  function camera(dt){
    const side=Number(keys.has('KeyD'))-Number(keys.has('KeyA')),forward=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    x=clamp(x+(side*Math.cos(yaw)+forward*Math.sin(yaw))*dt*7,g.p.x-12,g.p.x+12)
    z=clamp(z+(side*Math.sin(yaw)-forward*Math.cos(yaw))*dt*7,g.p.z-12,g.p.z+12)
    const near=w.parts.filter(p=>p.kind==='floor'&&!p.level).sort((a,b)=>
      Math.hypot(x-a.x,z-a.z)-Math.hypot(x-b.x,z-b.z))[0]
    const deck=near&&Math.hypot(x-near.x,z-near.z)<6?near.y:g.field.height(x,z)+.1
    y=deck+editor.level*storey
    plane.constant=-y
    mesh.position.set(Math.round(x/grid)*grid,y+.025,Math.round(z/grid)*grid)
    const a=flat?Math.PI/2-.0001:pitch,r=zoom*Math.cos(a)
    cam.fov=48
    cam.near=Math.max(originalNear,zoom*(flat?.65:.4))
    cam.userData.buildFocus={x,z}
    cam.position.set(x-Math.sin(yaw)*r,y+.4+zoom*Math.sin(a),z+Math.cos(yaw)*r)
    cam.lookAt(x,y+.4,z);cam.updateProjectionMatrix();cam.updateMatrixWorld()
    view.outside=true
    rendered=true
  }
  function point(e){
    if(!rendered)return null
    const b=canvas.getBoundingClientRect()
    ray.setFromCamera({x:(e.clientX-b.left)/b.width*2-1,y:1-(e.clientY-b.top)/b.height*2},cam)
    return ray.ray.intersectPlane(plane,new T.Vector3())
  }
  function inspect(e){
    const at=point(e)
    if(!at){clear();return}
    const level=editor.level,hit=kind==='erase'||kind==='finish'?view.workshop.hit(ray,level):{}
    const from=press?.from??at
    const base={kind,from,to:at,level,...hit,...(kind==='finish'?{recipe:recipe(paint)}:{})}
    const turns=manualTurn===null?preferredTurns(kind,from,at,grid,g.p,w.parts,level):[manualTurn]
    let candidates
    try{
      candidates=turns.map(angle=>{
        const command={...base,turn:angle}
        return {command,steps:snapFloorPlan(plan.session.doc,command)}
      })
    }catch{clear();info('Traço muito longo',true);return}
    const id=JSON.stringify([candidates.map(c=>c.steps),hit,paint])
    if(id===signature)return
    clear();signature=id
    let steps
    for(const candidate of candidates){
      const proposal=plan.preview(candidate.command)
      if(!shown||!proposal.reason){
        shown=proposal;turn=candidate.command.turn;steps=candidate.steps
      }
      if(!proposal.reason)break
    }
    const {reason,cost,added,removed,repainted}=shown
    const tint=reason?0xff4934:kind==='erase'?0xffa534:0x51f4b8
    const parts=kind==='finish'?repainted??[]:added.length?added:removed
    for(const part of parts){
      const b=part.instantiate(),p=plan.local(part)
      b.root.position.set(p.x,p.y,p.z)
      b.root.traverse(m=>{
        if(!m.isMesh)return
        m.castShadow=false
        Object.assign(m.material,{transparent:true,opacity:.58,depthWrite:false,depthTest:kind!=='erase'&&kind!=='finish'})
        m.material.color.set(kind==='finish'?paints[paint][2]:tint)
        m.material.emissive.copy(m.material.color).multiplyScalar(.33)
        m.renderOrder=15
      })
      ghosts.push(b);scene.add(b.root)
    }
    if(!ghosts.length&&kind!=='erase'&&kind!=='finish'){
      const mark=new T.Mesh(new T.BoxGeometry(grid,.025,grid),new T.MeshBasicMaterial({color:tint,transparent:true,opacity:.46,depthTest:false,depthWrite:false}))
      mark.position.set((steps[0].x+.5)*grid,y+.05,(steps[0].z+.5)*grid)
      mark.renderOrder=15;scene.add(mark)
      ghosts.push({dispose(){mark.removeFromParent();mark.geometry.dispose();mark.material.dispose()}})
    }
    info(reason||(kind==='finish'?paints[paint][0]+' · Sem custo':cost<0?'Devolver '+(-cost)+' lenha':cost?added.length+' peça'+(added.length===1?'':'s')+' · '+cost+' lenha':'Substituir peça · Sem custo'),!!reason)
  }
  function draw(){
    if(pointer&&!orbit&&!drop&&!hud.active)inspect(pointer)
    // Release only after this exact snapped proposal has been presented.
    if(drop&&presented===drop){const pending=drop;drop=null;pointer=null;apply(pending)}
    presented=shown
    hud.draw({kind,level:editor.level,angle:turn*90,automatic:manualTurn===null,wood:w.state.wood,paint})
    catalogue.sync(kind,hud.active)
  }
  function present(render){
    const fog=scene.fog,raining=rain?.visible
    const {depthOfField,motionBlur}=view.display.opticalPrefs
    scene.fog=null
    if(rain)rain.visible=false
    fill.visible=true
    view.display.setOpticalPreferences({depthOfField:false,motionBlur:false})
    try{return render()}
    finally{
      fill.visible=false
      if(rain)rain.visible=raining
      scene.fog=fog
      view.display.setOpticalPreferences({depthOfField,motionBlur})
    }
  }
  const abort=new AbortController(),listen=(target,event,fn)=>target.addEventListener(event,fn,{signal:abort.signal,passive:false})
  const leave=()=>{clear();pointer=null;hint()}
  const over=e=>document.elementFromPoint(e.clientX,e.clientY)===canvas
  const release=e=>{pointer=e;inspect(e);drop=shown;press=null}
  const catalogue=workshopCatalogue(buildPieces,hud.samples,{
    select,over,leave,drop:release,
    preview:e=>{pointer=e;inspect(e)},
    available:()=>!press&&!drop&&!orbit&&!hud.active,
  })
  const cancel=()=>{catalogue.cancel();reset()}
  const state=()=>({level:editor.level,flat,roofs:editor.roofs})
  function context(e,page){
    const from=point(e)
    if(!from)return
    const hit=view.workshop.hit(ray,editor.level)
    hit.part=w.parts.find(p=>p.key===hit.key)
    hit.from=from
    reset()
    const root=view.workshop.root(hit.key)
    if(root){
      outline=new T.BoxHelper(root,0xffcb7a)
      outline.material.depthTest=false
      outline.renderOrder=16
      scene.add(outline)
    }
    hud.open(e,hit,state(),page)
    catalogue.sync(kind,true)
  }
  function choose(e){
    const choice=hud.choose(e)
    if(!hud.active)closeContext()
    if(!choice)return
    const {id,target}=choice,level=editor.level
    if(id.startsWith('paint')){
      paint=Number(id.at(-1))
      if(!target?.key){select('finish');return}
      apply(plan.preview({kind:'finish',key:target.key,slot:target.slot,recipe:recipe(paint),level}))
    }else if(target?.key&&id==='erase'){
      apply(plan.preview({kind:'erase',key:target.key,from:target.from,level}))
    }else if(target?.part&&id in pieces){
      // Reuse the hit edge (including its orientation), even if the ray
      // continued into a different floor cell behind the wall.
      apply(plan.preview({kind:id,level,from:target.part,turn:Number(target.key.at(-1))}))
    }else if(id in pieces)select(id)
    else command(id)
  }
  listen(canvas,'pointerdown',e=>{
    if(press||drop||orbit||catalogue.dragging)return
    e.preventDefault()
    if(hud.active){
      if(e.button===0)choose(e)
      else closeContext()
      return
    }
    if(e.button===2){orbit={first:e,last:e,moved:false};leave();return}
    const from=point(e)
    if(e.button===0&&from){
      press={from,id:e.pointerId};pointer=e
      if(e.pointerType==='touch'){
        const start=press
        setTimeout(()=>{if(press===start&&pointer&&Math.hypot(pointer.clientX-e.clientX,pointer.clientY-e.clientY)<10)context(e)},480)
      }
    }
  })
  listen(window,'pointermove',e=>{
    if(catalogue.dragging)return
    if(hud.active){hud.hover(e);return}
    if(drop)return
    if(orbit){
      if(!orbit.moved&&Math.hypot(e.clientX-orbit.first.clientX,e.clientY-orbit.first.clientY)<5)return
      orbit.moved=true
      yaw-=(e.clientX-orbit.last.clientX)*.008
      pitch=clamp(pitch+(e.clientY-orbit.last.clientY)*.006,.32,1.44)
      orbit.last=e;return
    }
    if(over(e))pointer=e
    else if(pointer)leave()
  })
  listen(window,'pointerup',e=>{
    if(orbit?.first.pointerId===e.pointerId){
      const {moved}=orbit;orbit=null
      if(!moved&&over(e))context(e)
      return
    }
    if(press?.id!==e.pointerId)return
    if(over(e))release(e)
    else {press=null;leave()}
  })
  listen(window,'pointercancel',cancel)
  listen(window,'blur',cancel)
  listen(canvas,'wheel',e=>{
    if(!e.ctrlKey){e.preventDefault();if(!hud.active)zoom=clamp(zoom+Math.sign(e.deltaY),6,24)}
  })
  function keydown(e){
    if(hud.active&&e.code==='Escape'){e.preventDefault();reset();return}

    const code=e.code
    if(e.altKey)return
    if(e.ctrlKey||e.metaKey){
      if(!['KeyZ','KeyY'].includes(code))return
      e.preventDefault()
      if(!e.repeat){catalogue.cancel();command(code==='KeyY'||e.shiftKey?'redo':'undo')}
      return
    }
    if(['KeyW','KeyS','KeyA','KeyD'].includes(code))keys.add(code)
    const id={Escape:'close',KeyB:'close',KeyR:'rotate',KeyV:'flat',KeyT:'roofs',PageUp:'level',PageDown:'level'}[code]
    if(!id&&!/^Digit[1-9]$/.test(code))return
    e.preventDefault()
    if(!e.repeat){
      catalogue.cancel()
      if(id)command(id)
      else if(code==='Digit9')context({clientX:innerWidth/2,clientY:innerHeight/2},'paint')
      else select(Object.keys(pieces)[Number(code.slice(-1))-1])
    }
  }
  function dispose(){
    cam.near=originalNear;cam.updateProjectionMatrix()
    delete cam.userData.buildFocus
    press=null;abort.abort();catalogue.cancel();catalogue.dispose();closeContext();hud.dispose();clear()
    mesh.removeFromParent();mesh.material.dispose();mesh.geometry.dispose()
    fill.removeFromParent()
    view.follow.reset();view.display.post?.reset()
  }
  reset()
  return editor
}
