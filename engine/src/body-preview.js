import {flexionClip,muscleOverlay} from './body-muscle-view.js'
import {tissueInfluence} from './body-layers.js'
import {guideProjection} from './body-guides.js'
import {brushGrid} from './body-brush-grid.js'
import * as T from 'three'
import {humanCharacter,bodyMesh} from './humans.js'
import {sculptPatch} from './body-sculpt.js'

export function preview(stage,library,editor,world){
  const scene=world?.scene??new T.Scene()
  const camera=world?new T.PerspectiveCamera(32,1,.025,450):new T.OrthographicCamera(-1,1,1,-1,.01,20)
  const floor=stage.querySelector('.floor')
  let renderer,resize,canvas=stage,actor,raf
  if(world)world.enter(stage)
  else{
    renderer=new T.WebGLRenderer({alpha:true,antialias:true})
    canvas=renderer.domElement
    renderer.setPixelRatio(Math.min(2,devicePixelRatio))
    stage.append(canvas)
    canvas.setAttribute('aria-label','Modelo 3D · esculpir e girar')
    scene.add(new T.HemisphereLight(0xfff7ed,0xe2cfdf,1.48))
    for(const [x,y,z,power] of [[-3,4,5,1.95],[4,2,-3,2.55],[3,1,4,.43],[1,-3,4,.36]]){
      const light=new T.DirectionalLight(0xfffaf8,power)
      light.position.set(x,y,z)
      scene.add(light)
    }
    resize=new ResizeObserver(()=>renderer.setSize(stage.clientWidth,stage.clientHeight,false))
    resize.observe(stage)
  }
  let overlay,layer,flexClip,angle=90
  let rig,mesh,project,grid,hover,helper,mixer,face,yaw=.06,pitch=world?.12:0,view='Corpo',bones=false,pose='idle',zoom=1
  function clear(){
    if(!rig)return
    overlay?.dispose();overlay=null
    grid.dispose()
    scene.remove(helper)
    helper?.dispose()
    mixer?.stopAllAction()
    if(actor){actor.dispose();actor=null;rig=null;return}
    scene.remove(rig.root)
    rig.root.traverse(n=>{n.geometry?.dispose();n.material?.dispose()})
    rig.skeleton.dispose()
    rig=null
  }
  function play(){
    mixer.stopAllAction()
    if(pose==='flex'){
      flexClip??=flexionClip(rig,mesh.units)
      const action=mixer.clipAction(flexClip).play()
      action.paused=true
      action.clampWhenFinished=true
      action.setLoop(T.LoopOnce,1)
      action.time=angle
      mixer.update(0)
      return
    }
    const clip=rig.clips[pose]
    if(clip)mixer.clipAction(clip).play()
    mixer.setTime(clock)
  }
  function show(recipe,mode='final'){
    layer=mode
    if(drag)cancelDrag()
    const built=world?.build(recipe,mode)
    const next=built?.rig??humanCharacter(scene,library,{character:{model:recipe.model},actions:[]},{recipe})
    clear()
    rig=next
    actor=built
    if(actor){mesh=actor.mesh;face=actor.face}
    else{
      const skin=new T.Color(recipe.look.skin),hair=recipe.look.hair
      mesh=bodyMesh(rig.root,rig.skeleton,rig.source,{fullHead:true,hair:new T.Color(hair),color:()=>skin})
      face=rig.face({hair,skin,mesh})
    }
    if((!actor||!['final','clothes'].includes(mode))&&!['skeleton','muscle','soft','physics','flexors'].includes(mode)){
      // Bind coordinates keep the sportswear on the same vertices for all proportions.
      mesh.geometry.setAttribute('pattern',mesh.geometry.attributes.complexion)
      const mat=mesh.material,shaderHook=mat.onBeforeCompile
      mat.customProgramCacheKey=()=>'travessia-preview-'+recipe.model
      mat.onBeforeCompile=shader=>{
        shaderHook(shader)
        shader.vertexShader='attribute vec3 pattern; varying vec3 cloth;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncloth=pattern;')
        shader.fragmentShader='varying vec3 cloth;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
          float u=abs(cloth.x);
          float neck=1.356+.076*smoothstep(.0,.095,u);
          float side=.17-.055*smoothstep(1.31,1.435,cloth.y);
          bool top=cloth.y>${recipe.model==='woman'?'1.195':'.988'} && u<side &&
            (cloth.y<neck || (u>.075 && cloth.y<1.527));
          if(top || (cloth.y<1.019 && cloth.y>.704+.14*u))
            diffuseColor.rgb=vec3(.021,.055,.061)*(1.-.45*float(abs(cloth.y-1.0)<.017 || cloth.y>1.195 && cloth.y<1.215));`)
      }
    }
    if(mode==='flexors'){
      face.detail.visible=false
      overlay=muscleOverlay(rig,mesh)
    }else if(['skeleton','muscle','soft','physics'].includes(mode)){
      face.detail.visible=false
      const colors=mesh.geometry.getAttribute('color')
      const influence=tissueInfluence(rig.source,mode)
      if(mode==='muscle')for(const {delta} of mesh.regions){
        for(let i=0;i<influence.length;i++)influence[i]+=1000*Math.hypot(delta[3*i],delta[3*i+1],delta[3*i+2])
      }
      const low=new T.Color(0x29465b),high=new T.Color({muscle:0xfa6345,soft:0xffbf52,skeleton:0x7be4dc,physics:0x6096ac}[mode])
      const color=new T.Color()
      for(let i=0;i<colors.count;i++){
        color.copy(low).lerp(high,1-Math.exp(-influence[face.oral?.original(i)??i]/2))
        colors.setXYZ(i,color.r,color.g,color.b)
      }
      colors.needsUpdate=true
      if(mode==='physics')overlay=collisionOverlay(rig)
    }
    project=null
    grid=brushGrid(scene,mesh,rig.source)
    flexClip=null
    mixer=new T.AnimationMixer(rig.root)
    play()
    helper=new T.SkeletonHelper(rig.root)
    helper.material.depthTest=false
    helper.renderOrder=10
    scene.add(helper)
    return rig.source
  }
  const center=new T.Vector3(),tip=new T.Vector3()
  let drag,clock=0,last=0,units=.001
  const ray=new T.Raycaster(),pointer=new T.Vector2()
  function frame(ms){
    if(!rig||!stage.clientHeight)return
    const dt=last?Math.max(0,Math.min(.05,(ms-last)*.001)):0
    const automatic=!!actor?.idleFace && pose==='idle'
    const animateIdle=automatic&&!drag&&editor.idle?.(ms)&&['final','clothes','skin'].includes(layer)
    if(!drag&&(!automatic||animateIdle))clock+=dt
    last=ms
    if(!world)rig.root.rotation.y=yaw
    if(pose!=='flex')mixer.setTime(clock)
    const cues=layer==='expression'?editor.expression:null
    if(animateIdle)actor.idleFace(dt,clock)
    else{
      actor?.resetIdleFace?.()
      face.animate(clock,cues?.open??0,cues?.blink??0,cues??undefined)
    }
    helper.visible=bones||layer==='skeleton'
    overlay?.update()
    const {width,height,cx,cy,span}=editor.layout()
    let h=rig.source.physics.height
    center.set(0,h*.495,0)
    if(world){
      center.add(world.origin)
      if(view==='Corpo')h*=1.075
    }
    if(view==='Rosto'){
      face.head.getWorldPosition(center)
      center.y-=.016
      h=Math.max(world?.236:.219,.119*height/span)
    }else if(view==='Mãos'||view==='Pés'){
      const hand=view==='Mãos'
      rig.bones[hand?'hand_l':'foot_l'].getWorldPosition(center)
        .lerp(rig.bones[hand?'middle_03_l':'ball_l'].getWorldPosition(tip),.61)
      h=Math.max(.181,.16*height/span)
    }else if(view==='Tronco'){
      rig.bones.spine_02.getWorldPosition(center)
      h=Math.max(.5,.37*height/span)
    }else{
      h=Math.max(h*.608,(pose?.415:1.07)*height/span)
    }
    h*=zoom
    units=2*h/height
    floor.hidden=!!world||view!=='Corpo'||Math.abs(pitch)>.6
    if(!floor.hidden)Object.assign(floor.style,{width:.98/units+'px',left:cx+'px',top:(cy+center.y*Math.cos(pitch)/units)+'px'})
    const distance=h/Math.tan((world?camera.fov:32)*Math.PI/360)
    if(world){
      const angle=world.heading-yaw
      camera.position.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch))
        .multiplyScalar(distance).add(center)
      camera.setViewOffset(width,height,width/2-cx,height/2-cy,width,height)
    }else camera.position.set(center.x,center.y+4*Math.sin(pitch),center.z+4*Math.cos(pitch))
    camera.lookAt(center)
    if(!world)Object.assign(camera,{left:-cx*units,right:(width-cx)*units,top:cy*units,bottom:(cy-height)*units})
    camera.updateProjectionMatrix()
    const brush=editor.brush()
    if((hover||drag)&&brush.tool!=='Girar'&&drag?.mode!=='Girar'){
      rig.root.updateMatrixWorld(true)
      camera.updateMatrixWorld()
      grid.pose()
      const region=drag??pick(hover.x,hover.y)
      grid.highlight(region?{...brush,at:region.at,radius:drag?.radius??brush.radius,mirror:drag?.mirror??brush.mirror}:null)
      editor.cursor(region&&hover&&!drag?hover.x:null,hover?.y)
    }else{
      editor.cursor(null)
      grid.highlight(null)
    }
    if(world)world.present(camera)
    else renderer.render(scene,camera)
    editor.frame(units,drag?.mode)
  }
  function tick(ms){raf=requestAnimationFrame(tick);frame(ms)}
  raf=requestAnimationFrame(tick)

  // Raycast the posed skin, interpolate the matching neutral triangle and
  // invert the local skinning transform for camera-relative translation.
  function pick(x,y){
    const rect=canvas.getBoundingClientRect()
    pointer.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height)
    ray.setFromCamera(pointer,camera)
    const hit=grid.hit(ray)
    if(!hit)return null
    const {face:{a,b,c},barycoord:bc}=hit
    const at=new T.Vector3(),normal=new T.Vector3(),v=new T.Vector3()
    const transform=new T.Matrix4().multiplyScalar(0)
    const {pattern,weights,joints,normals}=rig.source
    for(const [i,weight] of [[a,bc.x],[b,bc.y],[c,bc.z]]){
      at.addScaledVector(v.fromArray(pattern,3*i),weight)
      normal.addScaledVector(v.fromArray(normals,3*i),weight)
      for(let j=i*4;j<i*4+4;j++){
        const w=weight*weights[j]
        if(!w)continue
        const k=joints[j]*16
        for(let n=0;n<16;n++)transform.elements[n]+=w*mesh.skeleton.boneMatrices[k+n]
      }
    }
    transform.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix).premultiply(mesh.matrixWorld)
    const inverse=transform.invert().multiply(camera.matrixWorld)
    return {at:at.toArray(),normal:normal.normalize(),direction:new T.Matrix3().setFromMatrix4(inverse)}
  }

  const cursor=e=>{hover={x:e.clientX,y:e.clientY}}
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onpointerdown=e=>{
    if(drag||!rig||!e.isPrimary||!editor.ready())return
    canvas.setPointerCapture(e.pointerId)
    grid.pose()
    const settings=editor.brush()
    const point=e.button===0&&!e.altKey&&settings.tool!=='Girar'?pick(e.clientX,e.clientY):null
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch,mode:'Girar'}
    if(point){
      const {at,normal,direction}=point
      const {radius,mirror,tool,force}=settings
      const patch=sculptPatch(rig.source,at,radius,mirror)
      Object.assign(drag,{at,normal,direction,patch,mode:tool,radius,mirror,force})
    }
    cursor(e)
    canvas.style.cursor=point?'crosshair':'grabbing'
  }
  function move(e){
    cursor(e)
    if(!drag||drag.id!==e.pointerId)return
    const {x,y,at,normal,direction,patch,mode,radius,mirror,force}=drag
    const dx=e.clientX-x,dy=e.clientY-y
    if(mode==='Girar'){
      yaw=drag.yaw+dx*.012
      pitch=T.MathUtils.clamp(drag.pitch+dy*.009,-1.48,1.48)
      return
    }
    const gain=(e.shiftKey?.22:1)*force
    const delta=new T.Vector3()
    let erase=0
    if(mode==='Mover'){
      delta.set(dx,-dy,0).applyMatrix3(direction).multiplyScalar(units*gain)
    }else if(mode==='Volume'){
      // A vertical drag changes depth even when the surface faces the lens.
      // A lateral drag follows the outward direction on a silhouette.
      const lateral=at[0]<-.004?-1:1
      const travel=Math.abs(dy)>=Math.abs(dx)?-dy:dx*lateral
      delta.copy(normal).multiplyScalar(travel*units*gain*.64)
    }else erase=Math.min(1,Math.hypot(dx,dy)*gain/32)
    delta.clampLength(0,radius*.25)
    const stroke={at,delta:delta.toArray(),radius,mirror,erase}
    const attr=mesh.geometry.attributes.position
    const changed=patch(attr.array,stroke)
    face.oral?.syncLip()
    drag.stroke=changed?stroke:null
    attr.needsUpdate=true
    mesh.geometry.computeVertexNormals()
  }
  function finish(commit){
    if(!drag)return
    const {id,mode,stroke}=drag
    drag=null
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)
    canvas.style.cursor=''
    if(mode!=='Girar'){
      const {position,normal}=mesh.geometry.attributes
      position.array.set(rig.source.points)
      face.oral?.syncLip()
      normal.array.set(rig.source.normals)
      position.needsUpdate=normal.needsUpdate=true
      if(commit&&stroke)editor.stroke(stroke)
    }
    editor.cursor(null)
  }
  function cancelDrag(){finish(false)}
  canvas.onpointermove=move
  canvas.onpointerleave=()=>{hover=null;editor.cursor(null)}
  canvas.onpointercancel=canvas.onlostpointercapture=cancelDrag
  canvas.onpointerup=e=>{
    if(drag?.id!==e.pointerId)return
    move(e)
    finish(true)
    if(e.pointerType==='touch')hover=null
  }
  canvas.ondblclick=e=>{
    if(!rig||drag)return
    grid.pose()
    const hit=pick(e.clientX,e.clientY)
    if(hit)editor.focus(hit.at[1]>1.54?'Rosto':'Corpo')
  }
  canvas.onwheel=e=>{
    e.preventDefault()
    if(drag)return
    if(e.shiftKey)editor.radius(e.deltaY>0?-1:1)
    else zoom=T.MathUtils.clamp(zoom*Math.exp(.001*e.deltaY),.46,1.42)
  }
  function guides(face,height){
    project??=guideProjection(rig.source,mesh,camera)
    return project(face,height)
  }
  return {show,cancelDrag,guides,pose(id,degrees=angle){pose=id;angle=degrees;play()},toggle(){return bones=!bones},
    turn(angle){yaw+=angle;pitch=0},
    align(angle){yaw=angle;pitch=0;zoom=1},
    focus(id){view=id;zoom=1;yaw=id==='Mãos'?-1.32:id==='Pés'?-.75:0;pitch=id==='Pés'?.6:world&&id==='Corpo'?.12:0},
    dispose(){resize?.disconnect();cancelAnimationFrame(raf);clear();world?.leave();renderer?.dispose();renderer?.forceContextLoss()}}
}

// Live in the same pose as the preview. This is a diagnostic view of the
// measured segments, not a second physics world or another body mesh.
function collisionOverlay(rig){
  const group=new T.Group()
  group.name='Volumes anatômicos'
  rig.root.add(group)
  const material=new T.MeshBasicMaterial({color:0xffc064,wireframe:true,transparent:true,opacity:.46,depthTest:false,depthWrite:false})
  const segments=Object.entries(rig.source.physics.segments).map(([name,part])=>{
    const {radius:r,length}=part
    const head=name==='neck_01'
    const sole=name.startsWith('foot_')&&rig.source.physics.soles[name.at(-1)]
    const geometry=sole?new T.BoxGeometry(2*sole.radius,2*r,sole.toe-sole.heel):head||length<=2*r?new T.SphereGeometry(r,12,8):new T.CapsuleGeometry(r,length-2*r,4,10)
    const mesh=new T.Mesh(geometry,material)
    mesh.renderOrder=9
    group.add(mesh)
    const from=rig.bones[name],to=rig.bones[part.target]
    if(sole){
      const inverse=rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(from)]
      mesh.matrixAutoUpdate=false
      const bind=inverse.clone().multiply(new T.Matrix4().makeTranslation(sole.x,sole.floor+r,(sole.heel+sole.toe)/2))
      return {mesh,from,bind}
    }
    return {mesh,from,to,head}
  })
  const a=new T.Vector3(),b=new T.Vector3(),axis=new T.Vector3(0,1,0)
  return {
    update(){
      rig.root.updateWorldMatrix(true,true)
      for(const {mesh,from,to,head,bind} of segments){
        if(bind){
          mesh.matrix.copy(rig.root.matrixWorld).invert().multiply(from.matrixWorld).multiply(bind)
          mesh.matrixWorldNeedsUpdate=true
          continue
        }
        rig.root.worldToLocal(from.getWorldPosition(a))
        rig.root.worldToLocal(to.getWorldPosition(b))
        if(head)b.sub(a).setLength(rig.source.physics.height-rig.source.physics.landmarks.neck_01[1]).add(a)
        mesh.position.lerpVectors(a,b,.5)
        mesh.quaternion.setFromUnitVectors(axis,b.sub(a).normalize())
      }
    },
    dispose(){
      group.removeFromParent()
      for(const {mesh} of segments)mesh.geometry.dispose()
      material.dispose()
    }
  }
}
