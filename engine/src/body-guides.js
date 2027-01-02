import {facialLandmarks} from './body-proportions.js'
import {Vector3} from 'three'

// Reference ids survive every facial edit. Project the posed points through
// the editor camera, including the game's view offset and the actor's root.
export function guideProjection(source,mesh,camera){
  const {reference,physics}=source
  const ids=facialLandmarks(reference)
  const v=new Vector3()
  return (face,height)=>{
    function project(id){
      const i=ids[id]/3
      v.fromBufferAttribute(mesh.geometry.attributes.position,i)
      mesh.applyBoneTransform(i,v)
      return (.5-.5*v.applyMatrix4(mesh.matrixWorld).project(camera).y)*height
    }
    if(face)return [['Topo','top'],['Olhos','eyes'],['Nariz','nose'],['Boca','mouth'],['Queixo','chin']]
      .map(([title,id])=>[title,project(id)])
    const top=project('top')
    const sole=(.5-.5*v.set(0,0,0).applyMatrix4(mesh.matrixWorld).project(camera).y)*height
    const heads=physics.proportions.heads
    const marks=[['0',top]]
    for(let i=1;i<heads-.22;i++)marks.push([String(i),top+(sole-top)*i/heads])
    marks.push([heads.toFixed(2).replace('.',','),sole])
    return marks
  }
}

export function drawGuides(ui,layout,marks,face){
  const {ctx,label,box}=ui
  const {cx,span,height,compact}=layout
  const width=Math.min(cx-16,Math.max(86,span*(face?.31:.222)))
  const badge=face?54:36
  const x=cx-width
  ctx.save()
  for(let i=0;i<marks.length;i++){
    const [title,y]=marks[i]
    if(y<12||y>height-12)continue
    const major=i===0||i===marks.length-1||i===1
    ctx.lineWidth=1
    ctx.strokeStyle=major?'#bdfff0da':'#efffffb8'
    ctx.setLineDash(major?[8,4]:[3,5])
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.lineTo(cx+width,y)
    ctx.stroke()
    ctx.setLineDash([])
    box(x-badge*.5,y-10,badge,20,9,major?'#075d58ee':'#173f50db',null)
    label(title,x,y,compact?10:11,'#f6ffff',650,'center')
  }
  ctx.restore()
}
