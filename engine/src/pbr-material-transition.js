// Private visual-only transition study. Native triangle groups remain the
// physical material truth; this adds one rendering weight per vertex.
import * as T from 'three'
const attribute='voxelOpticalMix'
const key=(p,i)=>`${p.getX(i)},${p.getY(i)},${p.getZ(i)}`
function readMeshes(meshes,{allowAttribute=false}={}){
 if(!Array.isArray(meshes)||!meshes.length)throw TypeError('Voxel transition meshes')
 return meshes.map(mesh=>{
  const g=mesh.geometry,p=g?.getAttribute('position'),n=g?.getAttribute('normal'),i=g?.index
  if(!mesh?.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||!p||p.itemSize!==3||!n||n.itemSize!==3||n.count!==p.count||!i||!g.hasAttribute('uv')||g.hasAttribute('tangent')||(!allowAttribute&&g.hasAttribute(attribute))||!Array.isArray(mesh.material)||mesh.material.length!==2)throw TypeError('Unsupported transition mesh')
  let end=0;for(const row of g.groups){if(row.start!==end||row.count%3||row.count<=0||![0,1].includes(row.materialIndex))throw RangeError('Invalid categorical groups');end+=row.count}if(end!==i.count)throw RangeError('Incomplete categorical groups')
  return {mesh,g,p,n,i,materials:mesh.material}
 })
}
function derive(rows){
 const votes=new Map(),normals=new Map(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3()
 let triangles=0
 for(const {g,p,n,i}of rows)for(const group of g.groups)for(let j=group.start;j<group.start+group.count;j+=3){
  const ids=[i.getX(j),i.getX(j+1),i.getX(j+2)];a.fromBufferAttribute(p,ids[0]);b.fromBufferAttribute(p,ids[1]);c.fromBufferAttribute(p,ids[2]);const area=u.subVectors(b,a).cross(v.subVectors(c,a)).length()/2
  if(!(area>0)||!Number.isFinite(area))throw RangeError('Invalid transition triangle')
  for(const id of ids){const k=key(p,id),normal=key(n,id);if(normals.has(k)&&normals.get(k)!==normal)throw RangeError('Discontinuous native normals at transition vertex');normals.set(k,normal);let w=votes.get(k);if(!w)votes.set(k,w=[0,0]);w[group.materialIndex]+=area}triangles++
 }
 const weights=new Map([...votes].map(([k,[a,b]])=>[k,b/(a+b)])),arrays=rows.map(({p})=>Float32Array.from({length:p.count},(_,i)=>{const w=weights.get(key(p,i));if(w===undefined)throw Error('Unreferenced transition vertex');return w}))
 let mixedTriangles=0,pureA=0,pureB=0
 for(let r=0;r<rows.length;r++){const {g,i}=rows[r],w=arrays[r];for(const group of g.groups)for(let j=group.start;j<group.start+group.count;j+=3){const x=w[i.getX(j)],y=w[i.getX(j+1)],z=w[i.getX(j+2)];if(x===0&&y===0&&z===0)pureA++;else if(x===1&&y===1&&z===1)pureB++;else mixedTriangles++}}
 return {arrays,weights,stats:Object.freeze({positions:weights.size,mixedPositions:[...weights.values()].filter(w=>w>0&&w<1).length,triangles,mixedTriangles,pureA,pureB,extraAttributeBytes:arrays.reduce((n,a)=>n+a.byteLength,0)})}
}
export function deriveVoxelOpticalMixStudy(meshes){return derive(readMeshes(meshes))}
function supportedMap(t,color){return t?.isDataTexture&&t.colorSpace===color&&t.wrapS===T.RepeatWrapping&&t.wrapT===T.RepeatWrapping&&t.matrixAutoUpdate&&[t.repeat.x,t.repeat.y,t.rotation,t.offset.x,t.offset.y,t.center.x,t.center.y].every(Number.isFinite)&&t.repeat.x>0&&t.repeat.y>0}
function materialOK(m){return m?.isMeshStandardMaterial&&!m.isMeshPhysicalMaterial&&m.side===T.FrontSide&&!m.transparent&&m.opacity===1&&m.depthWrite&&!m.flatShading&&m.normalMapType===T.TangentSpaceNormalMap&&m.roughnessMap===m.metalnessMap&&supportedMap(m.map,T.SRGBColorSpace)&&supportedMap(m.normalMap,T.NoColorSpace)&&supportedMap(m.roughnessMap,T.NoColorSpace)&&Number.isFinite(m.normalScale.x)&&Number.isFinite(m.normalScale.y)&&m.onBeforeCompile===T.Material.prototype.onBeforeCompile&&!m.aoMap&&!m.bumpMap&&!m.displacementMap&&!m.alphaMap&&!m.emissiveMap}
const matrix=t=>new T.Matrix3().setUvTransform(t.offset.x,t.offset.y,t.repeat.x,t.repeat.y,t.rotation,t.center.x,t.center.y)
const varying='varying float vVoxelOpticalMix;\nvarying vec2 vVoxelColorUvB;\nvarying vec2 vVoxelNormalUvB;\nvarying vec2 vVoxelOrmUvB;\n'
function replace(s,key,replacement){if(s.split(key).length!==2)throw Error('Incompatible material transition shader '+key);return s.replace(key,replacement)}
export function patchVoxelOpticalMixStudy(shader,secondary){
 const b=secondary
 Object.assign(shader.uniforms,{voxelColorMapB:{value:b.map},voxelNormalMapB:{value:b.normalMap},voxelOrmMapB:{value:b.roughnessMap},voxelColorTransformB:{value:matrix(b.map)},voxelNormalTransformB:{value:matrix(b.normalMap)},voxelOrmTransformB:{value:matrix(b.roughnessMap)},voxelNormalScaleB:{value:b.normalScale.clone()}})
 shader.vertexShader='attribute float voxelOpticalMix;\nuniform mat3 voxelColorTransformB;\nuniform mat3 voxelNormalTransformB;\nuniform mat3 voxelOrmTransformB;\n'+varying+replace(shader.vertexShader,'#include <uv_vertex>','#include <uv_vertex>\nvVoxelOpticalMix=voxelOpticalMix;\nvVoxelColorUvB=(voxelColorTransformB*vec3(uv,1.0)).xy;\nvVoxelNormalUvB=(voxelNormalTransformB*vec3(uv,1.0)).xy;\nvVoxelOrmUvB=(voxelOrmTransformB*vec3(uv,1.0)).xy;')
 let f=varying+'uniform sampler2D voxelColorMapB;\nuniform sampler2D voxelNormalMapB;\nuniform sampler2D voxelOrmMapB;\nuniform vec2 voxelNormalScaleB;\n'+shader.fragmentShader
 f=replace(f,'#include <map_fragment>',`float voxelMixWeight=clamp(vVoxelOpticalMix,0.0,1.0);\nvec4 voxelColorA=texture2D(map,vMapUv);\nvec4 voxelColorB=texture2D(voxelColorMapB,vVoxelColorUvB);\ndiffuseColor*=mix(voxelColorA,voxelColorB,voxelMixWeight);`)
 f=replace(f,'#include <roughnessmap_fragment>',`vec4 voxelOrm=mix(texture2D(roughnessMap,vRoughnessMapUv),texture2D(voxelOrmMapB,vVoxelOrmUvB),voxelMixWeight);\nfloat roughnessFactor=roughness*voxelOrm.g;`)
 f=replace(f,'#include <metalnessmap_fragment>','float metalnessFactor=metalness*voxelOrm.b;')
 f=replace(f,'#include <normal_fragment_maps>',`vec3 voxelMapNormalA=texture2D(normalMap,vNormalMapUv).xyz*2.0-1.0;\nvec3 voxelMapNormalB=texture2D(voxelNormalMapB,vVoxelNormalUvB).xyz*2.0-1.0;\nvoxelMapNormalA.xy*=normalScale;\nvoxelMapNormalB.xy*=voxelNormalScaleB;\nmat3 voxelTBnB=getTangentFrame(-vViewPosition,normal,vVoxelNormalUvB);\nvec3 voxelNormalA=normalize(tbn*voxelMapNormalA);\nvec3 voxelNormalB=normalize(voxelTBnB*voxelMapNormalB);\nnormal=voxelMixWeight<=0.0?voxelNormalA:(voxelMixWeight>=1.0?voxelNormalB:normalize(mix(voxelNormalA,voxelNormalB,voxelMixWeight)));`)
 shader.fragmentShader=f
}
function transitionMaterial(a,b){
 if(a===b||!materialOK(a)||!materialOK(b)||!a.color.equals(b.color)||!a.emissive.equals(b.emissive)||a.roughness!==b.roughness||a.metalness!==b.metalness||a.emissiveIntensity!==b.emissiveIntensity)throw TypeError('Unsupported material pair')
 const mixed=a.clone();mixed.name='PBR / categorical transition';mixed.customProgramCacheKey=()=> 'voxel-material-transition-study-v1';mixed.onBeforeCompile=s=>patchVoxelOpticalMixStudy(s,b);return mixed
}
// All-active committed scene owner. Preparing the prospective complete mesh
// set derives every neighbor weight with no visible/native mutation. Commit
// only after native old-row removal succeeded. Unchanged neighbors update
// their existing buffer in-place; removed rows dispose their own GL buffer.
export function createVoxelMaterialTransition(materials){
 if(!Array.isArray(materials)||materials.length!==2)throw TypeError('Voxel transition material pair')
 const [a,b]=materials,mixed=transitionMaterial(a,b),binding=[mixed,mixed];let closed=false,stats=null
 function prepare(meshes){
  if(closed)throw Error('Voxel transition closed')
  const rows=readMeshes(meshes,{allowAttribute:true})
  if(rows.some(r=>r.materials!==binding&&(r.materials[0]!==a||r.materials[1]!==b)))throw TypeError('Inconsistent transition lease')
  const data=derive(rows),updates=rows.map(({mesh,g,p},j)=>{
   const old=g.getAttribute(attribute),next=data.arrays[j]
   if(old&&(!(old.array instanceof Float32Array)||old.itemSize!==1||old.count!==p.count))throw Error('Invalid existing optical weight buffer')
   const changed=!!old&&old.array.some((v,i)=>v!==next[i])
   return {mesh,g,old,next,changed,newAttribute:old?null:new T.BufferAttribute(next,1)}
  })
  const nextStats=Object.freeze({...data.stats,changedNeighborBuffers:updates.filter(u=>u.changed).length,newBuffers:updates.filter(u=>!u.old).length,extraTextures:0,declaredBaselineTaps:4,declaredMixedTaps:6})
  let committed=false
  return {commit(){if(closed||committed)throw Error('Voxel transition plan unavailable');committed=true
   for(const u of updates){if(u.old){if(u.changed){u.old.array.set(u.next);u.old.needsUpdate=true}}else u.g.setAttribute(attribute,u.newAttribute);u.mesh.material=binding}
   stats=nextStats
  }}
 }
 return {prepare,get stats(){return stats},dispose(){if(closed)return;closed=true;mixed.dispose()}}
}
export function createVoxelMaterialTransitionStudy(meshes){
 const rows=readMeshes(meshes),[a,b]=rows[0].materials
 if(rows.some(r=>r.materials[0]!==a||r.materials[1]!==b))throw TypeError('Inconsistent material pair')
 const data=derive(rows),mixed=transitionMaterial(a,b)
 const attrs=data.arrays.map(v=>new T.BufferAttribute(v,1)),binding=[mixed,mixed];let active=false,closed=false,installed=false
 // Once used, the optical buffer belongs to the committed geometry until
 // the existing voxel owner disposes that geometry. Removing a rendered
 // Three attribute before geometry disposal can orphan its GL buffer. The
 // original shader ignores this optional attribute on rollback.
 function setEnabled(value){if(closed||typeof value!=='boolean')throw TypeError('Transition lease state');if(value===active)return
  for(let j=0;j<rows.length;j++){const {mesh,g,materials}=rows[j];if(value){if(!installed)g.setAttribute(attribute,attrs[j]);mesh.material=binding}else mesh.material=materials}if(value)installed=true;active=value
 }
 return {setEnabled,get stats(){return {...data.stats,extraTextures:0,declaredBaselineTaps:4,declaredMixedTaps:6,enabled:active}},dispose(){if(closed)return;setEnabled(false);mixed.dispose();closed=true}}
}
