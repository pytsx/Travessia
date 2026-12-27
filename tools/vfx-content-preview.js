// Isolated content proof only. No game, second simulation, or production
// renderer: the same public VFX factory and native Three scene used by clients.
import * as T from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import stone from '../engine/examples/vfx/stone-impact.json'
import metal from '../engine/examples/vfx/metal-contact.json'
import water from '../engine/examples/vfx/water-splash.json'
import steam from '../engine/examples/vfx/steam-vent.json'

const entries=[
 {doc:stone,name:'Impacto em pedra',description:'Lascas minerais, grãos e poeira de curta duração.',height:.23},
 {doc:metal,name:'Contato metálico',description:'Flashes breves e faíscas quentes que se apagam em voo.',height:.12},
 {doc:water,name:'Respingo na água',description:'Gotas e duas ondulações sobre a superfície informada pelo host.',height:.08},
 {doc:steam,name:'Válvula de vapor',description:'Jato finito e condensação que se dissipam sem textura externa.',height:.33},
]
const canvas=document.querySelector('canvas'),renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false})
renderer.setPixelRatio(1);renderer.setSize(920,560,false)
renderer.outputColorSpace=T.SRGBColorSpace
renderer.toneMapping=T.ACESFilmicToneMapping
const scene=new T.Scene();scene.background=new T.Color('#17212b')
const camera=new T.PerspectiveCamera(35,920/560,.05,30)
camera.position.set(2.15,1.75,3.5);camera.lookAt(0,.55,0)
camera.updateMatrixWorld(true)
scene.add(new T.HemisphereLight(0xc1d9ea,0x645743,1.55))
const key=new T.DirectionalLight(0xffe2b7,3.1);key.position.set(3,5,4);scene.add(key)
const rim=new T.DirectionalLight(0x91c9ff,1.4);rim.position.set(-4,2,-2);scene.add(rim)
function mesh(geometry,color,roughness=.8,metalness=0){
 return new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness,metalness}))
}
const floor=mesh(new T.PlaneGeometry(20,20),0x303842,.92)
floor.rotation.x=-Math.PI/2;scene.add(floor)
const fixtures=entries.map(()=>{const g=new T.Group();scene.add(g);g.visible=false;return g})
const slab=mesh(new T.BoxGeometry(1.15,.22,.84),0x837766,.93);slab.position.y=.11;fixtures[0].add(slab)
const plate=mesh(new T.CylinderGeometry(.53,.53,.12,48),0x687780,.36,.7);plate.position.y=.06;fixtures[1].add(plate)
const pool=mesh(new T.CylinderGeometry(.84,.84,.06,64),0x255364,.28,.23);pool.position.y=.03;fixtures[2].add(pool)
const rimWater=mesh(new T.TorusGeometry(.84,.022,8,64),0x485c63,.55,.35)
rimWater.rotation.x=-Math.PI/2;rimWater.position.y=.035;fixtures[2].add(rimWater)
const pipeBase=mesh(new T.CylinderGeometry(.19,.24,.13,28),0x5b6267,.46,.6);pipeBase.position.y=.065;fixtures[3].add(pipeBase)
const nozzle=mesh(new T.CylinderGeometry(.112,.112,.2,28,1,true),0x7c8283,.35,.6);nozzle.material.side=T.DoubleSide;nozzle.position.y=.23;fixtures[3].add(nozzle)
const nozzleRim=mesh(new T.TorusGeometry(.112,.016,8,32),0xa6a09a,.42,.55);nozzleRim.rotation.x=-Math.PI/2;nozzleRim.position.y=.33;fixtures[3].add(nozzleRim)
const fx=createVfx(scene,{particles:128,effects:4,segments:256,spheres:4,instances:48,near:8,far:32})
const plans=entries.map(e=>compileVfx(e.doc));fx.prepare(plans)
let chosen=0,time=0,manual=false,last=0,accum=0
const status=document.querySelector('#status'),title=document.querySelector('#title'),note=document.querySelector('#note')
function render(){
 renderer.render(scene,camera)
 status.textContent=time.toFixed(2)+' s · '+fx.stats.particles+' partículas · '+fx.stats.segments+' segmentos · '+fx.stats.instances+' instâncias'
}
function start(name=entries[chosen].doc.id){
 const index=entries.findIndex(e=>e.doc.id===name)
 if(index<0)throw Error('Unknown content recipe')
 chosen=index;time=accum=0;fx.reset()
 fixtures.forEach((g,i)=>g.visible=i===index)
 title.textContent=entries[index].name;note.textContent=entries[index].description
 document.querySelector('#recipe').value=name
 if(!fx.play(plans[index],{position:new T.Vector3(0,entries[index].height,0)}))throw Error('Native VFX pool refused recipe')
 render()
}
function step(n=1){
 for(let i=0;i<n;i++){fx.update(1/60,camera.position);time+=1/60}
 render()
}
function frame(now){
 if(!manual){
  accum+=Math.min(.1,Math.max(0,(now-last)/1000))
  let n=0;while(accum>=1/60){accum-=1/60;n++}
  if(time>plans[chosen].duration+.45)start()
  else if(n)step(n)
 }
 last=now;requestAnimationFrame(frame)
}
for(const e of entries)document.querySelector('#recipe').add(new Option(e.name,e.doc.id))
document.querySelector('#recipe').onchange=e=>start(e.target.value)
document.querySelector('#repeat').onclick=()=>start()
window.vfxContentProof={
 manual(value=true){manual=!!value},start,step,
 stats(){return {time,...fx.stats,rendererCalls:renderer.info.render.calls,glError:renderer.getContext().getError()}},
}
start();requestAnimationFrame(frame)
