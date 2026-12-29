import {Vector3} from 'three'
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const referenceLength=1.5,referenceRadius=.045
export function branchFlexibility(length,radius,youngModulusRelative=1){
 if(![length,radius,youngModulusRelative].every(x=>Number.isFinite(x)&&x>0))throw TypeError('Invalid structural limb')
 return clamp((length/referenceLength)**3*(referenceRadius/radius)**4/youngModulusRelative,.02,20)
}
export function createTreeArticulation(tubes,wood){
 const owners=new Map(),rows=[null],models=[];
 for(const tube of tubes){
  const b=tube.branch;
  if(b.level===0){owners.set(b,0);continue}
  if(b.level!==1){owners.set(b,owners.get(b.parent)??0);continue}
  const id=rows.length,pivot=tube.points[Math.min(tube.skipBefore??1,tube.points.length-1)].clone(),tip=tube.points.at(-1),axis=tip.clone().sub(pivot).normalize(),length=tube.points.slice(1).reduce((n,p,i)=>n+p.distanceTo(tube.points[i]),0);
  // Reference beam EI/L^3 for a circular section, common wood material E.
  const gain=branchFlexibility(length,b.r0),collar=tube.skipBefore??1;
  // The complete collar must remain fixed, including oblique ring edges.
  const data=wood[0],p=new Vector3();let dead=0;for(let r=0;r<=collar;r++)for(let c=0;c<=tube.sides;c++)dead=Math.max(dead,p.fromArray(data,(tube.base+r*(tube.sides+1)+c)*5).sub(pivot).dot(axis));dead+=.002;const span=Math.max(.001,tip.clone().sub(pivot).dot(axis)-dead);
  const row={id,pivot,axis,gain,dead,span,length,radius:b.r0};rows.push(row);owners.set(b,id)
  models.push(Object.freeze({id,length,radius:b.r0,gain,axis:Object.freeze(axis.toArray())}))
 }
 return {owners,rows,models:Object.freeze(models)}
}
function values(row,p){if(!row)return [0,0,0,0];const u=clamp((p.clone().sub(row.pivot).dot(row.axis)-row.dead)/row.span,0,1);return [row.axis.x*row.gain,row.axis.y*row.gain,row.axis.z*row.gain,u*u*(3-u)/2]}
function put(out,group,i,id,v){group[i]=id;for(let j=0;j<4;j++)out[i*4+j]=v[j]}
export function bindWoodArticulation(wood,tubes,rig){
 const [data,,profile]=wood,count=data.length/5,out=new Float32Array(count*4),group=new Uint16Array(count),p=new Vector3()
 for(const tube of tubes){const id=rig.owners.get(tube.branch)??0,row=rig.rows[id];if(!row)continue;
  for(let r=0;r<tube.points.length;r++)for(let c=0;c<=tube.sides;c++){const i=tube.base+r*(tube.sides+1)+c;put(out,group,i,id,values(row,p.fromArray(data,i*5)))}
 }
 // Graft annulus is parental (group zero); collar must be zero response also.
 // Copy UV seam values exactly rather than evaluating duplicate positions.
 for(let k=0;k<(profile.graftUVSeams?.length??0);k+=2){const a=profile.graftUVSeams[k],b=profile.graftUVSeams[k+1];put(out,group,b,group[a],out.subarray(a*4,a*4+4))}
 // Raised shell coordinates are generated from actual tube triangle samples.
 // Use same barycentric deformation coefficient, not a different surface.
 for(const panel of profile.bark?.panels??[]){
  for(let k=0;k<panel.topVertexCount;k++){const sample=panel.substrate[k],ids=sample.vertices,w=sample.weights,i=panel.firstVertex+k,id=group[ids[0]],v=[0,0,0,0];if(ids.some(j=>group[j]!==id))continue;for(let j=0;j<3;j++)for(let c=0;c<4;c++)v[c]+=out[ids[j]*4+c]*w[j];put(out,group,i,id,v)}
  for(const {top,bottom} of panel.rim)put(out,group,bottom,group[top],out.subarray(top*4,top*4+4))
 }
 profile.limbFlex=out;profile.limbGroups=group
}
export function bindLeafArticulation(part,rig){
 const [data,,profile]=part;if(!profile?.parents||profile.parents.length!==data.length/5)throw TypeError('Missing canopy ownership')
 if(profile.limbFlex)return
 const count=data.length/5,out=new Float32Array(count*4),group=new Uint16Array(count),p=new Vector3()
 for(let i=0;i<count;i++){const id=profile.parents[i]+1,row=rig.rows[id];if(row)put(out,group,i,id,values(row,p.fromArray(data,i*5)))}
 profile.limbFlex=out;profile.limbGroups=group
}
