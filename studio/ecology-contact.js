// Admission uses the same resident KCC shapes as locomotion. Ecology owns
// selection/custody and supplies the exact native descriptor.
export function studioEcologyContact({body,field,physics,action}){
 const ecology=field?.ecology
 if(!ecology||typeof physics?.clearSegment!=='function'||typeof field.height!=='function'||
    !['take','place'].includes(action)||body?.grounded!==true||
    ![body.x,body.y,body.z,body.yaw].every(Number.isFinite))return false
 const support=field.voxelDatum?ecology.sample('height',body.x,body.z):field.height(body.x,body.z)
 if(!Number.isFinite(support)||(field.voxelDatum?Math.abs(support-body.y)>1.2:Math.abs(body.y)>.45))return false
 const from={x:body.x,y:(field.voxelDatum?body.y:support+body.y)+.9,z:body.z}
 if(!Number.isFinite(from.y))return false
 return ecology.interact(body,action,({action:selected,obstacle})=>{
  if(selected!==action||![obstacle?.x,obstacle?.z,obstacle?.bottom,obstacle?.top].every(Number.isFinite)||
     !Number.isSafeInteger(obstacle.id))return false
  const to={x:obstacle.x,y:Math.min(obstacle.bottom+.38,(obstacle.bottom+obstacle.top)/2),z:obstacle.z}
  // Exclude only the selected boulder's actual physical ID. A deposit
  // has no resident target to exclude.
  return physics.clearSegment(from,to,action==='take'?obstacle.id:null)
 })
}
