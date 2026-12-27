import * as T from '@travessia/engine/three'
import {actors,humanRig,humanMotion,fittedOutfit,firstPersonViewmodel} from '@travessia/engine/humans'
import {standardHandCatalog,composeHandGestures,createHandGestureLayers} from '@travessia/engine/hand-poses'
import {experimentCatalog,experimentPipeline,indexOverlay,experimentLayers} from '../games/divina-comedia/experiments/hand-pipeline.js'

async function start(){
const ui=Object.fromEntries(['motion','model','play','phase','status','screen'].map(id=>[id,document.getElementById(id)]))
const assets=await actors()
const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(1);renderer.setScissorTest(true);ui.screen.append(renderer.domElement)
const gait={speed:0,move:0,run:0,phase:0,bank:0}
const camera=new T.PerspectiveCamera(38,1,.03,10)
camera.position.set(.57,1.65,1.40);camera.lookAt(0,1.43,.24)
const forward=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
 new T.Vector3(-1,0,0),new T.Vector3(0,.8,.6),new T.Vector3(0,.6,-.8))).toArray()
// Generic content uses the same public API as any game. A wrist-only base
// holds a neutral frame while catalog finger shapes compose independently.
function generic(side){
 const names=['relaxed','point','palm','grasp','relaxed']
 const make=id=>({hands:[side],phases:[0,1].map(at=>({at,hands:{[side]:{pose:id}}}))})
 const sequence=composeHandGestures(standardHandCatalog,names.map((name,i)=>({
  gesture:i===0||i===4?make(name):name+'-'+side,duration:.35,...(i?{transition:.22}:{})
 })))
 const wrist={hands:[side],mask:{[side]:['wrist']},phases:[0,1].map(at=>({at,hands:{[side]:{
  pose:'relaxed',target:{space:'shoulders',position:[side==='l'?.16:-.16,.14,.40],orientation:forward}
 }}}))}
 return {catalog:standardHandCatalog,layers:[{id:'wrist',priority:0,gesture:wrist},{id:'digits',priority:0,gesture:sequence.gesture}],
  options:()=>({}),duration:sequence.duration,label:'Catálogo · repouso, apontar, palma, agarrar e soltar'}
}
const game={catalog:experimentCatalog,layers:[{id:'base',priority:0,gesture:experimentPipeline.gesture},{id:'indicators',priority:1,gesture:indexOverlay}],
 options:experimentLayers,duration:experimentPipeline.duration,label:'Divina · aproximação, concha, indicadores e separação (sem contato)'}
let session,phase=0,playing=false,last=0
function dispose(){
 if(!session)return
 session.view.dispose()
 session.scene.traverse(node=>{if(node.isMesh){node.geometry.dispose();if(Array.isArray(node.material))node.material.forEach(m=>m.dispose());else node.material.dispose()}})
 session.rig.skeleton.dispose();session=null
}
function prepare(){
 dispose()
 const source=assets[ui.model.value]
 const plan=ui.motion.value==='divina'?game:generic(ui.motion.value==='left'?'l':'r')
 const scene=new T.Scene();scene.background=new T.Color(0x243642)
 const key=new T.DirectionalLight(0xffedd8,2.5);key.position.set(1.6,3,4)
 scene.add(key,new T.HemisphereLight(0xd8ebff,0xc3a58c,1.65))
 const rig=humanRig(scene,source)
 fittedOutfit(rig,source,{coat:new T.Color(0x305a69),trousers:new T.Color(0x262e40),skin:new T.Color(0xb78364),shoes:new T.Color(0x29252b)})
 const motion=humanMotion(rig,assets.clips,{keys:['idle']})
 const view=firstPersonViewmodel(rig,assets.clips);view.scene.background=new T.Color(0x243642)
 session={scene,rig,motion,view,plan,
  world:createHandGestureLayers(rig.bones,assets.clips,plan.catalog,plan.layers),
  first:createHandGestureLayers(view.bones,assets.clips,plan.catalog,plan.layers)}
 phase=0;playing=false;ui.play.textContent='Reproduzir';draw()
}
function draw(){
 const {rig,motion,view,world,first,scene,plan}=session
 const width=Math.max(320,Math.min(1280,Math.floor(ui.screen.clientWidth/2)*2)),height=Math.max(240,Math.min(620,Math.floor(width*.46)))
 const size=renderer.getSize(new T.Vector2())
 if(size.x!==width||size.y!==height)renderer.setSize(width,height)
 camera.aspect=width/2/height;camera.updateProjectionMatrix();view.resize(camera.aspect)
 motion.sample({idle:1},0,null);rig.root.updateWorldMatrix(true,true);view.capture(0,gait,{},false)
 world(phase,plan.options(phase));first(phase,plan.options(phase))
 rig.root.updateWorldMatrix(true,true);view.root.updateWorldMatrix(true,true)
 renderer.setViewport(0,0,width/2,height);renderer.setScissor(0,0,width/2,height);renderer.render(view.scene,view.camera)
 renderer.setViewport(width/2,0,width/2,height);renderer.setScissor(width/2,0,width/2,height);renderer.render(scene,camera)
 ui.phase.value=String(phase);ui.status.textContent=plan.label+' · '+Math.round(phase*100)+'%'
 document.body.dataset.ready='true'
 document.body.dataset.phase=String(phase)
}
ui.motion.addEventListener('change',prepare);ui.model.addEventListener('change',prepare)
ui.phase.addEventListener('input',()=>{playing=false;ui.play.textContent='Reproduzir';phase=Number(ui.phase.value);draw()})
ui.play.addEventListener('click',()=>{playing=!playing;if(playing&&phase===1)phase=0;last=performance.now();ui.play.textContent=playing?'Pausar':'Reproduzir'})
window.addEventListener('resize',()=>{if(session)draw()})
function frame(now){
 if(playing){
  phase=Math.min(1,phase+Math.max(0,Math.min(.1,(now-last)/1000))/session.plan.duration)
  if(phase===1){playing=false;ui.play.textContent='Reproduzir'}
  draw()
 }
 last=now;requestAnimationFrame(frame)
}
prepare();requestAnimationFrame(frame)

}
start().catch(error=>{document.getElementById("status").textContent="Não foi possível preparar o rig.";throw error})
