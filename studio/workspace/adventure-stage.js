// This view borrows the game's camera, terrain, mesh factories and renderer.
// Only handles and pointer navigation belong to the workspace.
import {serialize} from './adventure-document.js'

export function writeFrame(frame,html){
 const doc=frame.contentDocument
 doc.open();doc.write(html);doc.close()
}
export async function stage(frame,library,score,index,pose,update){
 writeFrame(frame,'<!doctype html><style>body{margin:0;overflow:hidden}canvas{width:100vw;height:100vh}</style><canvas></canvas>'+
   '<script id="adventure-data" type="application/json">'+serialize(score)+'</script><script>'+library.replace(/<\/script/gi,'<\\/script')+'</script>')
 const win=frame.contentWindow,A=win.Adventure
 if(!A)throw Error('O pacote de cena não iniciou.')
 const g=new A.Game({...A.fresh('Autor'),chapter:index},()=>{})
 await g.prepareMotion();g.prepareForestVisit()
 const view=new A.View(win.document.querySelector('canvas'),await A.atlas(),{
   ...score.presentation,quality:score.spec.visuals.quality,cloudDetail:2,
   fov:score.spec.camera.fov,motion:false,postprocessing:true
 })
 const jobs=view.build(g,true)
 if(jobs)await A.prepare(jobs)
 const cam=view.cam,point=(x,z)=>g.field.height(x,z)
 view.camera=()=>{
   view.outside=true
   const {x,z,angle,tilt,distance:d}=pose,h=point(x,z)
   cam.position.set(x+d*Math.sin(angle)*Math.cos(tilt),h+Math.sin(tilt)*d,z+d*Math.cos(angle)*Math.cos(tilt))
   cam.lookAt(x,h,z);cam.updateProjectionMatrix();cam.updateMatrixWorld()
 }
 const draw=()=>{view.draw(.016,null);update(view,g)}
 draw()
 function pick(x,y){
   const dir=new A.Vector3(x/win.innerWidth*2-1,1-y/win.innerHeight*2,.5).unproject(cam).sub(cam.position).normalize()
   let prev
   for(let t=.25;t<180;t+=.25){
     const u=cam.position.x+t*dir.x,v=cam.position.z+t*dir.z
     if(Math.max(Math.abs(u),Math.abs(v))>52){prev=undefined;continue}
     const delta=cam.position.y+t*dir.y-point(u,v)
     if(prev>0&&delta<=0)return {x:+u.toFixed(2),z:+v.toFixed(2)}
     prev=delta
   }
 }
 return {draw,pick,view,g}
}
