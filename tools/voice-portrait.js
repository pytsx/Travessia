import * as T from 'three'
import {actors,humanCharacter} from '@travessia/engine/humans'
import {createFacialPresentation} from '@travessia/engine/facial'

const gl=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const size=480
gl.setSize(size*3,size)
document.body.style.margin=0
document.body.append(gl.domElement)
const cam=new T.PerspectiveCamera(16,1,.005,3)
let scene,rig,features,player
const library=actors()
let current
window.initPortrait=async model=>{
  if(current===model)return
  current=model
  if(scene){
    player.dispose()
    scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose()})
    rig.skeleton.dispose()
  }
  scene=new T.Scene()
  scene.background=new T.Color(0x253441)
  const key=new T.DirectionalLight(0xffefdf,2)
  key.position.set(3,4,5)
  const rim=new T.DirectionalLight(0xffefdb,2.2)
  rim.position.set(-3,2,-3)
  scene.add(key,rim,new T.HemisphereLight(0xfffbff,0xcbcfe6,1.3))
  rig=humanCharacter(scene,await library,{character:{model},actions:[]},{recipe:{model}})
  const skin=new T.Color(model==='man'?0xc58b66:0xd7a17d)
  features=rig.face({skin,hair:0x342328})
  player=createFacialPresentation(features)
  return [gl.getContext().getParameter(gl.getContext().getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),features.oral.landmarks]
}
function draw(wide){
  const c=features.oral.landmarks.center,scale=rig.source.headScale
  gl.setScissorTest(true)
  for(const [i,angle] of [0,42,90].entries()){
    const a=angle*Math.PI/180
    const portrait=wide&&i===0
    const z=c.z-(i===2?.025:0)
    const height=c.y+(portrait?.047:.008)*scale
    const distance=(portrait?.815:.367)*scale
    cam.position.set(Math.sin(a)*distance,height,z+Math.cos(a)*distance)
    cam.lookAt(0,height,z)
    gl.setViewport(i*size,0,size,size)
    gl.setScissor(i*size,0,size,size)
    gl.render(scene,cam)
  }
}

const film=document.createElement('canvas')
film.width=size*3
film.height=size+156
const ctx=film.getContext('2d')
const accent='#79e3c4'
function text(value,x,y,color='white',font='600 22px Segoe UI'){
  ctx.fillStyle=color
  ctx.font=font
  ctx.fillText(value,x,y)
}
let line,samples
window.startLine=async (clip,frames)=>{
  line=clip
  samples=frames
  await window.initPortrait(clip.speaker?'woman':'man')
  player.neutralize(true)
  player.play({version:1,layers:[
    {emotion:'smile',intensity:clip.speaker?.62:.27,duration:clip.expected+.25},
    {emotion:'glanceLeft',intensity:.4,duration:1.1},
  ]})
}
window.frameAt=i=>{
  const time=i/30
  const speech=samples[i]
  const pose=player.step(1/30,{time,speech})
  draw(['v0','b6'].includes(line.key))
  ctx.fillStyle='#111b26'
  ctx.fillRect(0,0,film.width,film.height)
  ctx.drawImage(gl.domElement,0,50)
  for(const [k,label] of ['Frente','Três quartos','Perfil'].entries()){
    text(label,24+k*size,33,'#ccdae8','600 20px Segoe UI')
    if(k){ctx.fillStyle='#111b26';ctx.fillRect(k*size-2,50,4,size)}
  }
  text('TRAVESSIA     /     PT-BR',1178,32,accent,'600 17px Segoe UI')
  text(line.speaker?'BEATRIZ':'VIRGÍLIO',24,568,accent,'600 17px Segoe UI')
  text(line.text,24,606,'white','500 26px Segoe UI')
  text((time.toFixed(2)+' s').replace('.',','),1280,600,'#c4d4e6','22px Consolas')
  text(({rest:'Pausa',MBP:'M / B / P',FV:'F / V',AA:'A',LN:'L / N',KG:'K / G',TD:'T / D',SZ:'S / Z'})[speech?.viseme]??speech?.viseme??'Pausa',1090,600,accent,'600 24px Segoe UI')
  ctx.fillStyle=accent
  ctx.fillRect(0,film.height-5,film.width*Math.min(1,time/line.expected),5)
  const {upper,lower}=features.oral,j=(upper.length-1)/2
  const pos=id=>features.jaw.getVertexPosition(id,new T.Vector3())
  const gap=pos(upper[j]).distanceTo(pos(lower[j]))*1000
  return {image:film.toDataURL('image/jpeg',.965).split(',')[1],gap,jaw:pose.jaw,viseme:speech?.viseme,press:pose.press}
}
