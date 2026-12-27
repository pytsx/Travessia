import * as T from '@travessia/engine/three'
import { handStage } from '../studio/hand-stage.js'
import {actors} from '@travessia/engine/humans'
import {standardHandCatalog,composeHandGestures,createHandGestureLayers} from '@travessia/engine/hand-poses'
import {experimentCatalog,experimentPipeline,indexOverlay,experimentLayers} from '../games/divina-comedia/experiments/hand-pipeline.js'

async function start(){
const ui=Object.fromEntries(['motion','model','play','phase','status','screen'].map(id=>[id,document.getElementById(id)]))
const assets=await actors()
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
function prepare(){
 session?.stage.dispose()
 const source=assets[ui.model.value]
 const plan=ui.motion.value==='divina'?game:generic(ui.motion.value==='left'?'l':'r')
 const stage=handStage(ui.screen,{body:source,clips:assets.clips})
 session={stage,plan,
  world:createHandGestureLayers(stage.world,assets.clips,plan.catalog,plan.layers),
  first:createHandGestureLayers(stage.first,assets.clips,plan.catalog,plan.layers)}
 phase=0;playing=false;ui.play.textContent='Reproduzir';draw()
}
function draw(){
 const {stage,world,first,plan}=session
 stage.render(()=>{world(phase,plan.options(phase));first(phase,plan.options(phase))},{angle:.45})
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
