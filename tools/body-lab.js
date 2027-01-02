import {openBodyEditor} from '@travessia/engine/body-editor'
import * as T from 'three'
import {actors, humanCharacter, bodyMesh, upperBody} from '@travessia/engine/humans'
import {bodyAttributes} from '@travessia/engine/body-factory'
import {actors as procedural} from '../games/divina-comedia/src/procedural-pilgrim.js'

const $=id=>document.getElementById(id)
const main=document.querySelector('main')
const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.01,20)
const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(2,devicePixelRatio))
main.prepend(renderer.domElement)
scene.add(new T.HemisphereLight(0xfff8f3,0xf6dae4,1.26))
for(const [x,y,z,intensity] of [[-3,4,5,1.85],[4,2,-3,2.28],[3,1,4,.48]]){
  const light=new T.DirectionalLight(0xfffaff,intensity)
  light.position.set(x,y,z)
  scene.add(light)
}

const libraries=await Promise.all([procedural(),actors()])
let recipe,shape={}, rig, mixer, upper, helper, face, yaw=.32, pitch=0, view="body", skeleton=false, dirty=true
const labels=['Massa','Musculatura','Ombros','Peito','Cintura','Abdômen','Quadril','Glúteos',
  'Braços','Antebraços','Coxas','Panturrilhas','Mandíbula','Maçãs do rosto','Largura nasal',
  'Projeção nasal','Boca','Lábio superior','Lábio inferior']
const sliders=[]
for(const [i,key] of bodyAttributes.entries()){
  const section={0:'Tronco',8:'Membros',12:'Rosto'}[i]
  if(section)$('controls').insertAdjacentHTML('beforeend','<h2>'+section+'</h2>')
  const row=document.createElement('label')
  row.innerHTML=labels[i]+'<input type="range" min="-1" max="1" step=".05" value="0"><output>0</output>'
  const input=row.querySelector('input')
  input.oninput=()=>{
    const value=Number(input.value)
    if(recipe)recipe={...recipe,body:{...recipe.body,[key]:value}}
    if(value) shape[key]=value
    else delete shape[key]
    row.lastChild.value=value.toFixed(2)
    dirty=true
  }
  sliders.push(input)
  $('controls').append(row)
}
for(const [name,values] of Object.entries({
  Base:{},Leve:{mass:-.6,waist:-.25,upperArms:-.25,thighs:-.2},
  Atlético:{muscle:.85,shoulders:.4,chest:.3,waist:-.15,jaw:.25},
  Amplo:{mass:.9,belly:.55,hips:.2,cheeks:.45},Curvas:{hips:.45,waist:-.45,glutes:.4,thighs:.35,lowerLip:.3},
})){
  const button=document.createElement('button')
  button.textContent=name
  button.onclick=()=>sliders.forEach((el,i)=>{el.value=values[bodyAttributes[i]]??0;el.oninput()})
  $('profiles').append(button)
}
for(const id of ['source','model','motion'])$(id).onchange=()=>{
  if(id==='source')recipe=undefined
  if(id==='model'&&recipe)recipe={...recipe,model:$('model').value}
  dirty=true
}
$('factory').onclick=()=>openBodyEditor({library:libraries[0],initial:recipe??{model:$('model').value,body:shape},
  onApply(next){
    recipe=next
    $('model').value=recipe.model
    $('source').selectedIndex=0
    sliders.forEach((el,i)=>{el.step=.01;el.value=recipe.body[bodyAttributes[i]];el.oninput()})
    view='body'
    dirty=true
  }
})
$('resetView').onclick=()=>{yaw=0;pitch=0}
$('side').onclick=()=>{yaw=-Math.PI/2;pitch=0}
const views={zoom:'Rosto',hands:'Mão',feet:'Pé'}
for(const id of Object.keys(views))$(id).onclick=()=>{
  view=view===id?'body':id
  yaw=view==='hands'?-1.33:view==='feet'?-.73:.24
  pitch=view==='feet'?.61:view==='hands' && !$('motion').value?1.38:0
  for(const [key,label] of Object.entries(views)){
    $(key).setAttribute('aria-pressed',view===key)
    $(key).textContent=view===key?'Corpo':label
  }
}
$('bones').onclick=()=>{skeleton=!skeleton;$('bones').setAttribute('aria-pressed',skeleton)}
$('save').onclick=()=>{
  const link=document.createElement('a')
  link.download='corpo.json'
  link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(recipe??{model:$('model').value,body:shape},null,2))
  link.click()
}
const canvas=renderer.domElement
canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId)
canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId)){yaw+=e.movementX*.012;pitch=T.MathUtils.clamp(pitch+e.movementY*.01,-1.54,1.54)}}

function rebuild(){
  if(rig){
    scene.remove(rig.root,helper)
    helper.dispose()
    rig.root.traverse(node=>{node.geometry?.dispose();node.material?.dispose()})
    rig.skeleton.dispose()
  }
  const lib=libraries[$('source').selectedIndex],model=$('model').value
  rig=humanCharacter(scene,lib,{character:{model,body:shape},actions:[]},{closeup:true,recipe})
  const skin=new T.Color(model==='woman'?0xda9471:0xba7d5c),hair=0x38231d
  const mesh=bodyMesh(rig.root,rig.skeleton,rig.source,{fullHead:true,hair:new T.Color(hair),color:()=>skin})
  // Preview sportswear in bind coordinates, so the hems move with the skin.
  if(recipe)mesh.geometry.setAttribute('pattern',new T.BufferAttribute(rig.source.pattern,3))
  const surface=mesh.material.onBeforeCompile
  mesh.material.onBeforeCompile=shader=>{
    surface(shader)
    shader.vertexShader=(recipe?'attribute vec3 pattern;':'')+'varying vec3 rest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n rest='+(recipe?'pattern':'position')+';')
    shader.fragmentShader='varying vec3 rest;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float x=abs(rest.x);
      if(${model==='man'?'true':'false'} && rest.z>.034){
        vec2 p=vec2(x-.101,rest.y-${lib===libraries[0]?'1.334':'1.322'});
        float d=length(p*vec2(1.,1.12));
        float pigment=1.-smoothstep(.009,.0145,d);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.79,.57,.57),pigment);
        diffuseColor.rgb*=.67+.33*smoothstep(.0015,.005,d);
      }
      if(rest.y>.735 && rest.y<.993) diffuseColor.rgb=vec3(.017,.034,.054);
      if(rest.y>.968 && rest.y<.99) diffuseColor.rgb=vec3(.055,.105,.13);
      if(${model==='woman'?'true':'false'}){
        float height=1.375-.017*exp(-x*x/.0007)+.014*smoothstep(.014,.095,x);
        bool strap=abs(x-.113)<.017 && rest.y<1.53;
        if(rest.y>1.199 && ((rest.y<height && x<.204) || strap))
          diffuseColor.rgb=vec3(.018,.121,.119);
        if(rest.y>1.199 && rest.y<1.222 && x<.201) diffuseColor.rgb=vec3(.012,.067,.073);
      }`)
  }
  mesh.material.customProgramCacheKey=()=>model+Boolean(rig.source.physics)+(lib===libraries[0]?'lab-procedural':'lab-native')
  face=rig.face({hair})
  upper=lib===libraries[1]?upperBody(rig.bones):null
  mixer=new T.AnimationMixer(rig.root)
  const clip=rig.clips[$('motion').value]
  if(clip)mixer.clipAction(clip).play()
  helper=new T.SkeletonHelper(rig.root)
  helper.material.depthTest=false
  helper.renderOrder=10
  scene.add(helper)
  dirty=false
}
new ResizeObserver(()=>renderer.setSize(main.clientWidth,main.clientHeight)).observe(main)
const focus=new T.Vector3(),tip=new T.Vector3()
renderer.setAnimationLoop(ms=>{
  if(document.querySelector('dialog.tr-body[open]'))return
  if(dirty)rebuild()
  rig.root.rotation.y=yaw
  upper?.restore()
  mixer.setTime(ms/1000)
  upper?.save()
  if($('motion').value)upper?.relax(.8,0)
  face.animate(ms/1000,0,0)
  helper.visible=skeleton
  const aspect=main.clientWidth/main.clientHeight
  let h
  if(view==='zoom'){
    face.head.getWorldPosition(focus)
    h=Math.max(.2,.14/aspect)
  }else if(view==='hands' || view==='feet'){
    const hand=view==='hands'
    const a=rig.bones[hand?'hand_l':'foot_l'],b=rig.bones[hand?'middle_03_l':'ball_l']
    a.getWorldPosition(focus).lerp(b.getWorldPosition(tip),.59)
    h=hand?Math.max(.17,.15/aspect):Math.max(.18,.185/aspect)
  }else{
    const size=rig.source.physics?.height??1.8
    focus.set(0,size*.49,0)
    h=Math.max(size*.59,($('motion').value ? .46 : .99)/aspect)
  }
  camera.position.set(focus.x,focus.y+5*Math.sin(pitch),focus.z+5*Math.cos(pitch))
  camera.lookAt(focus)
  Object.assign(camera,{left:-h*aspect,right:h*aspect,top:h,bottom:-h})
  camera.updateProjectionMatrix()
  renderer.render(scene,camera)
})

if(!new URLSearchParams(location.search).has('comparar'))$('factory').click()
