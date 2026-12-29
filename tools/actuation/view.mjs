// Render only poses observed after Rapier steps. Handles and dial mark the
// measured orientations of two centred rotors. Only the tip is a collider.
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {bench} from './bench.mjs'
const canvas=document.createElement('canvas')
canvas.width=1440;canvas.height=900
const c=canvas.getContext('2d')
const W=674,H=440,ink='#10252b',grey='#496065',paper='#f4f3ee'
const colors=['#b04d22','#00776f']
const v=(...a)=>new T.Vector3(...a)
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
r.setSize(W,H)
r.outputColorSpace=T.SRGBColorSpace
const scene=new T.Scene(),camera=new T.OrthographicCamera(-.64,.64,.418,-.418,.01,6)
scene.background=new T.Color(0xe7e9e6)
const light=new T.DirectionalLight(0xfffbef,2.5)
light.position.set(-2,4,2)
scene.add(light,new T.HemisphereLight(0xffffff,0xcad7d9,1.72))
const base=new T.Group(),lever=new T.Group()
scene.add(base,lever)
function shape(parent,geo,color,x,y,z){
  const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.38,metalness:.16}))
  m.position.set(x,y,z)
  parent.add(m)
  return m
}
function rod(parent,sign,len,rad,col){
  const a=shape(parent,new T.CylinderGeometry(rad,rad,len,24),col,0,0,sign*len*.5)
  a.rotation.x=Math.PI/2
}
rod(base,-1,.32,.025,0x374d57)
shape(base,new T.SphereGeometry(.049,32,20),0x374d57,0,0,-.32)
const sleeve=shape(base,new T.CylinderGeometry(.07,.07,.091,48),0x405660,0,0,0)
sleeve.rotation.z=Math.PI/2
const cap=shape(lever,new T.CylinderGeometry(.051,.051,.111,48),0xc1ced1,0,0,0)
cap.rotation.z=Math.PI/2
const dial=shape(lever,new T.CylinderGeometry(.015,.015,.117,32),0x243843,0,0,0)
dial.rotation.z=Math.PI/2
rod(lever,1,.42,.022,0x00776f)
const tip=shape(lever,new T.SphereGeometry(.036,40,24),0x00776f,0,0,.42)
for(const p of [base,lever])for(const s of [.09,.18,.27]){
  const ring=shape(p,new T.CylinderGeometry(.026,.026,.006,28),0xdde3df,0,0,s*(p===base?-1:1))
  ring.rotation.x=Math.PI/2
}
const floor=shape(scene,new T.BoxGeometry(4,.024,4),0x697e80,0,-.012,0)
const grid=new T.GridHelper(4,40,0x829298,0x8fa1a6)
grid.position.y=.0001
scene.add(grid)
const orbit=new T.Quaternion().setFromAxisAngle(v(0,1,0),.71)
function label(s,x,y,size,color=ink,bold=500,align='left'){
  c.textAlign=align
  c.fillStyle=color
  c.font=bold+' '+size+'px "Segoe UI", Arial'
  c.fillText(s,x,y)
}
const fmt=(a,n=1)=>(Math.abs(a)<.5*10**-n?0:a).toFixed(n).replace('.',',')
function path(points,color){
  c.beginPath()
  for(const p of points)c.lineTo(...p)
  c.strokeStyle=color;c.lineWidth=3;c.stroke()
}
const shots=[
 ['hinge','release','Soltar o comando ainda freia a junta','5 rad/s iniciais  ·  sem contato  ·  mesmo impulso interno','Motor com K e D iguais a zero','Liberação com resistência mínima',0,16,1,4],
 ['ball','mixed','Uma direção em três eixos','Junta esférica  ·  duas inércias  ·  sem assistência externa','PD atual','Ativação por inércia',0,119,2,1],
 ['ball','mixed','O primeiro esforço do ombro','Junta esférica  ·  primeiros 0,40 s  ·  sem contato','PD atual','Ativação por inércia',0,23,1,3],
 ['hinge','contact','A aproximação do chão','Dobradiça  ·  mesmo piso  ·  câmera fixa','PD atual','Ativação com frenagem',0,24,2,1],
 ['hinge','contact','Frear sem perder o apoio','Dobradiça  ·  contato da ponta com o piso  ·  60 Hz','Freio antecipado','Freio pelo tempo de parada',0,24,1,4],
 ['ball','contact','O custo de frear antes de tocar','Junta esférica  ·  a chegada depende da velocidade','Freio antecipado','Freio pelo tempo de parada',0,24,1,4]
]
function draw(index,t){
  const [kind,trial,title,sub,A,B,first,last,skip,repeats]=shots[index]
  const collision=trial==='contact',release=trial==='release'
  const scale=skip/(2*repeats)
  c.fillStyle=paper;c.fillRect(0,0,1440,900)
  label('TRAVESSIA    /    CONTROLE MOTOR                                      MARCO A     •     DOIS CORPOS NO RAPIER',36,40,18,grey,700)
  label((index+1)+'   /   '+shots.length,1404,40,19,grey,600,'right')
  label(title,34,101,42,ink,660)
  label(sub,36,142,23,grey)
  label((scale===1?'1×':'1/'+Math.round(1/scale)+'×')+'     '+fmt((t+1)/60,3)+' s',1404,141,24,ink,600,'right')
  camera.position.copy(v(-2,collision?.55:.63,.27).applyQuaternion(orbit))
  camera.lookAt(0,collision?.387:.195,0)
  camera.zoom=collision?.77:.81
  base.scale.z=collision?.4:1
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  floor.visible=grid.visible=collision
  for(let i=0;i<2;i++){
    const series=cache[index][i],row=series[t],accent=colors[i],left=36+(W+20)*i
    base.quaternion.fromArray(row.a)
    lever.quaternion.fromArray(row.b)
    base.position.fromArray(row.origin)
    lever.position.fromArray(row.originB)
    lever.children[2].material.color.set(accent)
    tip.material.color.set(accent)
    r.render(scene,camera)
    c.drawImage(r.domElement,left,215)
    label((i?'B    ':'A    ')+(i?B:A),left,196,25,accent,670)
    const shown=series.slice(0,t+1)
    const x=left+20,y=251
    if(collision){
      const hit=shown.find(f=>f.normal>0)
      label(hit?'Primeira carga em t'+hit.t:'Sem carga',x,y,19,hit?accent:grey,680)
      label('Penetração máxima   '+fmt(Math.max(...shown.map(f=>f.depth))*1000)+' mm',x,y+30,19,ink,550)
    }else{
      label('Velocidade relativa    '+fmt(row.rate[0],2)+' rad/s',x,y,20,ink,600)
      label('Energia    '+fmt(row.energy,3)+' J',x,y+30,18,grey)
    }
    const f=collision?u=>u.normal:u=>u.actual[0],lim=collision?94:35
    const axis=collision?792:761
    label(collision?'Reação normal bruta':'Torque médio no eixo X',left,698,22,grey,580)
    label(fmt(f(row))+(collision?' N':' N·m'),left+W,698,29,accent,680,'right')
    path([[left,axis],[left+W,axis]],'#d8dbd7')
    const at=u=>[left+W*u.t/last,axis-(collision?74:48)*f(u)/lim]
    path(shown.map(at),accent)
    c.fillStyle=accent;c.beginPath();c.arc(...at(row),5,0,2*Math.PI);c.fill()
  }
  label(collision?'Somente a ponta colide. Sem gravidade. A curva mostra o impulso normal bruto dividido pelo passo.':'As hastes indicam a orientação dos rotores. O torque vem da variação do momento angular da base.',36,860,21,grey,500)
  return canvas.toDataURL('image/jpeg',.945).split(',')[1]
}
const cache=[]
R.init().then(()=>{
  for(const [kind,trial,,,,label] of shots)cache.push((label==='Freio pelo tempo de parada'?['brake','work']:['current','brake']).map(mode=>bench(kind,mode,trial)))
  window.draw=draw
  window.shots=shots
  window.records=cache
})
