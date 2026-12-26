import * as T from '@travessia/engine/three'
import {streakBatch} from '@travessia/engine/graphics'

const c=n=>new T.Color(n)
const white=c(0xfff2df),fire=c(0xff6526),warm=c(0xffb549),ice=c(0x79d7ff),frost=c(0xdbfaff),mint=c(0x51eec1)
const palettes=Object.freeze({fire:[fire,warm],ice:[ice,frost],pull:[mint,c(0xb4ffdc)],heal:[c(0xffcc66),white],ward:[c(0xac76ff),c(0xeadbff)],bolt:[c(0x749dff),c(0xdde8ff)],gust:[c(0x7bffd3),c(0xe0fff5)],drain:[c(0xff3472),c(0xffb1cf)]})
const clamp=x=>Math.max(0,Math.min(1,x))
const v=()=>new T.Vector3()
// Preview scene only. The frozen Game never receives a cast, target,
// projectile, damage, resource or cooldown event. A captured release origin
// is independent of subsequent wrist/recovery animation.
export function createRankPreviewEffects(scene,camera){
  const batch=streakBatch(128),{point,segment}=batch
  batch.mesh.name='Prévia de evolução · emissão'
  batch.mesh.renderOrder=5
  scene.add(batch.mesh)
  const a=v(),b=v(),center=v(),primary=v(),support=v(),forward=v(),right=v(),up=v(),origin=v(),other=v(),emissionForward=v(),emissionRight=v(),emissionUp=v()
  let key=null,last=-1,captured=false,disposed=false,shape=null
  function basis(){
    camera.updateMatrixWorld(true)
    camera.getWorldDirection(forward)
    right.setFromMatrixColumn(camera.matrixWorld,0).normalize()
    up.setFromMatrixColumn(camera.matrixWorld,1).normalize()
  }
  function emitArc(at,r,u,base,core,count=18,width=.007){
    for(let i=0;i<count;i++){
      const angle=i*Math.PI*2/count,end=(i+.70)*Math.PI*2/count
      a.copy(at).addScaledVector(emissionRight,r*Math.cos(angle)).addScaledVector(emissionUp,r*Math.sin(angle)*.66)
      b.copy(at).addScaledVector(emissionRight,r*Math.cos(end)).addScaledVector(emissionUp,r*Math.sin(end)*.66)
      segment(a,b,width,base,.70*(1-u),width*.45)
      if(i%3===0)point(b,width*1.4,core,.85*(1-u))
    }
  }
  function update(frame,sockets={}){
    if(disposed)return
    batch.begin();shape=null
    if(!frame||!Object.hasOwn(palettes,frame.id)||!sockets.primary?.isObject3D){
      key=null;last=-1;captured=false;batch.end();return
    }
    const nkey=frame.id+':'+frame.to+':'+frame.variant
    if(nkey!==key||frame.elapsed<last){captured=false;key=nkey}
    last=frame.elapsed
    sockets.primary.getWorldPosition(primary)
    if(sockets.support?.isObject3D)sockets.support.getWorldPosition(support)
    else support.copy(primary)
    basis()
    const [base,core]=palettes[frame.id],rank=frame.to===3?1.18:1
    const charge=clamp(frame.charge??0),u=clamp(frame.power??0)
    if(!frame.released&&charge>.005){
      shape='formation'
      center.copy(primary).lerp(support,.35).addScaledVector(forward,.09).addScaledVector(up,.04)
      // Compact preparation leaves the fingers and hand silhouettes legible.
      const r=(.014+.025*charge)*rank
      if(frame.id==='fire'){
        point(center,r*1.6,base,.36*charge);point(center,r,core,.82*charge);point(center,r*.35,white,.92*charge)
      }
      for(let i=0;i<12;i++){
        const theta=i*2.399963+frame.elapsed*3,at=frame.id==='ice'?(i%2?primary:support):center
        const r0=frame.id==='ice'?.055:r*(1.25+.4*Math.sin(i+frame.elapsed*4))
        a.copy(at).addScaledVector(forward,.075).addScaledVector(right,r0*Math.cos(theta)).addScaledVector(up,r0*Math.sin(theta))
        b.copy(a).addScaledVector(up,.014+.02*charge).addScaledVector(forward,.02)
        segment(a,b,.0035,base,.65*charge,.001)
      }
    }
    if(frame.released&&u<1){
      if(!captured){
        origin.copy(primary);other.copy(support)
        emissionForward.copy(forward);emissionRight.copy(right);emissionUp.copy(up);captured=true
      }
      const fade=1-clamp((u-.68)/.32),strength=Math.max(.08,fade)
      if(frame.id==='fire'){
        shape='projectile'
        // Forward across the native scene (<5 m viewmodel far plane).
        center.copy(origin).addScaledVector(emissionForward,.08+u*2.65)
        const r=.058*rank*(1-.30*u)
        point(center,r*1.85,base,.32*strength);point(center,r,core,.92*strength);point(center,r*.46,white,.95*strength)
        for(let i=0;i<14;i++){
          const spiral=i*2.399963+u*8,trail=(i+1)/14
          a.copy(center).addScaledVector(emissionForward,-Math.min(.08+u*2.65,trail*.28))
            .addScaledVector(emissionRight,Math.cos(spiral)*r*.65*trail).addScaledVector(emissionUp,Math.sin(spiral)*r*.65*trail)
          b.copy(a).addScaledVector(emissionForward,-.055)
          segment(a,b,.0055*(1-.65*trail),i%3?base:core,.65*strength*(1-.5*trail),.001)
        }
      }else if(frame.id==='ice'||frame.id==='gust'){
        shape='area'
        // Expanding front of shards, across a broad fan; explicitly no
        // central projectile. A camera-depth offset keeps the spread in view.
        center.copy(origin).lerp(other,.5).addScaledVector(emissionForward,.20+u*1.65)
        const r=(.12+u*.78)*rank
        for(let i=0;i<24;i++){
          const angle=i*Math.PI*2/24+.08*Math.sin(i*3)
          a.copy(center).addScaledVector(emissionRight,r*Math.cos(angle)).addScaledVector(emissionUp,r*.56*Math.sin(angle))
          b.copy(a).addScaledVector(emissionRight,(.045+.055*u)*Math.cos(angle)).addScaledVector(emissionUp,.045*Math.sin(angle)+.035).addScaledVector(emissionForward,.06)
          segment(a,b,frame.id==='ice'?.010:.007,base,.82*strength,.001)
          if(frame.id==='ice'){
            const branch=v().copy(a).lerp(b,.45).addScaledVector(emissionRight,.025*Math.sin(angle)).addScaledVector(emissionUp,.020)
            segment(a,branch,.003,core,.78*strength,.001)
            if(i%3===0)point(b,.012,core,.65*strength)
          }
        }
      }else if(frame.id==='pull'||frame.id==='bolt'||frame.id==='drain'){
        shape=frame.id==='pull'?'filament':frame.id==='bolt'?'arc':'absorption'
        // No fabricated enemy: finite free-standing arcing demonstration.
        const length=frame.id==='pull'?(.95*Math.sin(Math.PI*u)+.10):frame.id==='drain'?(1.15*(1-u)+.08):(.22+1.75*u)
        for(let i=0;i<3;i++){
          a.copy(origin).addScaledVector(emissionForward,.025)
          for(let j=1;j<=10;j++){
            const f=j/10,wiggle=Math.sin(f*11+i*2.094+u*12)*f*.045
            b.copy(origin).addScaledVector(emissionForward,length*f).addScaledVector(emissionRight,wiggle).addScaledVector(emissionUp,Math.sin(f*15+i)*.02*f)
            segment(a,b,.005,base,.68*strength,.003);a.copy(b)
          }
          point(a,.012,core,.75*strength)
        }
      }else{
        shape=frame.id==='heal'?'restoration':'shield'
        center.copy(origin).lerp(other,.50).addScaledVector(emissionForward,.22+u*.40)
        emitArc(center,(.10+.38*u)*rank,u,base,core)
        if(frame.id==='heal')for(let i=0;i<8;i++){
          const angle=i*2.399963
          a.copy(center).addScaledVector(emissionRight,.13*Math.cos(angle)).addScaledVector(emissionUp,.18*u+.08*Math.sin(angle))
          point(a,.014,core,.68*strength)
        }
      }
    }
    batch.end()
  }
  return {update,stats:batch.stats,get shape(){return shape},dispose(){
    if(disposed)return
    disposed=true;batch.mesh.removeFromParent();batch.mesh.geometry.dispose();batch.mesh.material.dispose()
  }}
}
