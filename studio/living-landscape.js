import * as T from '@travessia/engine/three'
import {applyVegetationWind} from '@travessia/engine/graphics'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

const assets={riparian:'tree_small_02',crooked:'forest_oak_crooked',spreading:'forest_oak_spreading',
 oak:'forest_oak_mature',sapling:'forest_oak_young',shrub:'shrub_02',boulder:'rock_07',grass:'tussock',rush:'grass_bermuda_01'}

export const livingAsset=kind=>assets[kind]

// A strip cropped by the real bed. No refraction pass, depth texture or
// replacement clock. The velocity in the shader is also the drift direction.
function channel(surface,river){
 const positions=[],flow=[],depth=[],indices=[],table=new Map()
 const {n,edge,step}=river
 for(const q of river.triangles){
  if(!table.has(q)){
   const x=q%n*step-edge,z=Math.floor(q/n)*step-edge
   const a=river.sample(x,z)
   table.set(q,table.size)
   positions.push(x,river.surface[q],z)
   flow.push(a?.dx??0,a?.dz??0)
   depth.push(river.surface[q]-surface.heights[q])
  }
  indices.push(table.get(q))
 }
 const geo=new T.BufferGeometry()
 geo.setIndex(indices)
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('velocity',new T.Float32BufferAttribute(flow,2))
 geo.setAttribute('depth',new T.Float32BufferAttribute(depth,1))
 const mat=new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.83,depthWrite:false,roughness:.47,side:T.FrontSide})
 const clock={value:0},lift={value:0}
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{riverTime:clock,riverLevel:lift})
  shader.vertexShader='attribute vec2 velocity;attribute float depth;varying vec3 flux;varying vec2 reach;\n'+
   shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n flux=vec3(velocity,depth);reach=position.xz;')
  shader.fragmentShader='varying vec3 flux;varying vec2 reach;uniform float riverLevel,riverTime;\n'+
   shader.fragmentShader.replace('#include <color_fragment>',`
    float d=clamp((flux.z+riverLevel)*1.58,0.,1.);
    vec2 bank=reach-flux.xy*riverTime*.57;
    float bend=sin(bank.x*1.57+bank.y*.89)+sin(bank.y*3.21-bank.x*2.94);
    float ripple=sin(dot(bank,vec2(3.32,18.6))+bend*1.3)*.50+
     sin(dot(bank,vec2(-5.99,39.31))+sin(bank.y*7.21)+bend*2.)*.29+
     sin(bank.x*11.19-bank.y*49.9+bend)*.18;
    vec3 water=mix(vec3(.094,.32,.29),vec3(.017,.16,.18),d);
    float fresnel=pow(1.-abs(normalize(vViewPosition).y),4.);
    diffuseColor.rgb=mix(water,vec3(.35,.58,.65),fresnel*.29)*(1.+.17*ripple)+vec3(.12)*smoothstep(.76,.99,ripple);
    diffuseColor.a=mix(.50,.9,d);`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    normal=normalize(normal+vec3(ripple*.075,ripple*.036,0.));`)
 }
 geo.computeVertexNormals()
 const mesh=new T.Mesh(geo,mat)
 return {mesh,update(time){clock.value=time%1024;mesh.position.y=lift.value=river.lift},
  dispose(){geo.dispose();mat.dispose()}}
}

// A patch contains several clumps of bent, tapered leaves. The lower LOD
// keeps the footprint with wider blades. Roots remain fixed in the wind.
function meadow(clock){
 const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 applyVegetationWind(material,{amplitude:.045,flutter:true},clock)
 function patch(count,width){
  const positions=[],indices=[],colors=[],bend=[]
  let seed=4193
  const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const geometry=new T.BufferGeometry()
  for(let i=0;i<count;i++){
   const theta=next()*Math.PI*2,distance=Math.sqrt(next())*.52
   const x=Math.cos(theta)*distance,z=Math.sin(theta)*distance
   const h=.1+.25*next(),a=next()*6.28,s=Math.sin(a),c=Math.cos(a)
   const dx=width*c,dz=width*s,l=(.12+next()*.68)*h
   const base=bend.length,value=.86+.23*next()
   positions.push(x-dx,-.019,z-dz,x+dx,-.019,z+dz,
    x-dx*.62-s*l*.29,h*.61,z-dz*.62+c*l*.29,x+dx*.62-s*l*.29,h*.61,z+dz*.62+c*l*.29,x-s*l,h,z+c*l)
   indices.push(base,base+1,base+2,base+2,base+1,base+3,base+2,base+3,base+4)
   for(const t of [.12,.12,.61,.61,1]){
    bend.push(t*t);colors.push((.05+.24*t)*value,(.08+.32*t)*value,(.012+.061*t)*value)
   }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('bend',new T.Float32BufferAttribute(bend,1))
  geometry.setIndex(indices);geometry.computeVertexNormals()
  // Each leaf is thin and transmits sky light. Use an upward hemisphere
  // for both sides at the root to avoid black back-facing blades.
  const normals=geometry.getAttribute('normal')
  for(let i=0;i<normals.count;i++)normals.setXYZ(i,normals.getX(i)*.46,.88,normals.getZ(i)*.46)
  return geometry
 }
 const geometry=[patch(45,.013),patch(13,.026)]
 return {material,geometry,dispose(){for(const g of geometry)g.dispose();material.dispose()}}
}

// Assets and wind/depth programs are borrowed from the official catalogue.
// Only transforms and seasonal colour buffers are owned by this resident set.
export function mountLivingLandscape(scene,field,catalogue,clock,pool){
 const env=field.ecology,group=new T.Group(),batches=new Map(),models=new Map(),m=new T.Matrix4(),tint=new T.Color()
 const grass=meadow(clock)
 let stone
 const water=env.river?channel(field,env.river):null
 group.name='Ambiente';scene.add(group)
 if(water)group.add(water.mesh)
 const frustum=new T.Frustum(),clip=new T.Matrix4(),sphere=new T.Sphere()
 const gaze=new T.Vector3(),priorGaze=new T.Vector3(),priorEye=new T.Vector3()
 let cellX,cellZ,last=-1,count=0,zoom=0,aspect=0
 function retire(row){for(const mesh of row.meshes){group.remove(mesh);mesh.dispose()}}
 function batch(key,asset,lod,size){
  const previous=batches.get(key)
  if(previous&&previous.capacity>=size)return previous
  if(previous)retire(previous)
  let parts,padding,scale,meshesIn
  if(asset==='tussock'){
   parts=['grass'];padding=.08;scale=1
   meshesIn=[{geometry:grass.geometry[lod],material:grass.material,renderOrder:1}]
  }else{
   if(!models.has(asset))models.set(asset,catalogue.instantiate(asset))
   const model=models.get(asset)
   model.select(lod);scale=model.definition.scale[0];padding=model.padding
   meshesIn=model.root.children[0].children;parts=model.definition.parts
  }
  const capacity=2**Math.ceil(Math.log2(Math.max(size,8)))
  const meshes=meshesIn.map((part,i)=>{
   if(parts[i]==='stone')stone??=pool.acquire(materialCatalogue['split-shale'].recipe,1)
   const mesh=new T.InstancedMesh(part.geometry,parts[i]==='stone'?stone.material:part.material,capacity)
   mesh.receiveShadow=true;mesh.castShadow=!!part.castShadow&&lod<2&&parts[i]!=='grass'
   mesh.customDepthMaterial=part.customDepthMaterial
   mesh.renderOrder=part.renderOrder
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
   group.add(mesh)
   return mesh
  })
  const row={meshes,capacity,scale,padding,parts}
  batches.set(key,row);return row
 }
 function update(eye,time,camera){
  water?.update(time)
  const x=Math.round(eye.x/4)*4,z=Math.round(eye.z/4)*4
  camera.getWorldDirection(gaze)
  if(x===cellX&&z===cellZ&&last===env.revision&&priorGaze.dot(gaze)>.996&&
     priorEye.distanceToSquared(camera.position)<4&&camera.fov===zoom&&aspect===camera.aspect)return
  cellX=x;cellZ=z;last=env.revision;zoom=camera.fov;aspect=camera.aspect
  priorEye.copy(camera.position);priorGaze.copy(gaze)
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const buckets=new Map(),f=env.map.fields
  count=0
  env.visit(x,z,62,o=>{
   const distance=Math.hypot(o.x-x,o.z-z)
   if(distance>(o.layer===0?62:o.layer===1?39:22))return
   // Keep nearby shadow casters. Else expand by the catalogue bound
   // and the maximum view change allowed before the next refresh.
   if(distance>(o.layer===0?19:8)){
    sphere.center.set(o.x,o.y+(o.layer===0?2:0),o.z)
    sphere.radius=(o.layer===0?6:2)*o.scale*Math.max(1,o.oak?.stretch??1)+2.2+priorEye.distanceTo(sphere.center)*.1
    if(!frustum.intersectsSphere(sphere))return
   }
   const lod=o.layer===2?(distance<11?0:1):distance<8?0:distance<22?1:2
   const asset=assets[o.kind],key=asset+lod
   if(!buckets.has(key))buckets.set(key,{asset,lod,items:[]})
   buckets.get(key).items.push(o)
   count++
  })
  for(const row of batches.values())for(const mesh of row.meshes)mesh.visible=false
  for(const [key,{items,asset,lod}] of buckets){
   const row=batch(key,asset,lod,items.length)
   for(let i=0;i<items.length;i++){
    const o=items[i],k=o.cell,green=Math.min(1,f.cover[k]*1.1+.38*f.moisture[k])
    const scale=o.scale*row.scale*(o.layer===2?.68+.67*green:1)
    m.makeRotationY(o.yaw)
    m.scale({x:scale,y:scale*(o.kind==='rush'?2.15:o.oak?.stretch??1),z:scale})
    const sink=o.kind==='boulder'?( .17+.16*f.slope[k])*o.scale:o.layer===2?.012:.065
    m.setPosition(o.x,o.y-sink,o.z)
    for(let j=0;j<row.meshes.length;j++){
     const mesh=row.meshes[j],kind=row.parts[j]
     mesh.setMatrixAt(i,m)
     if(kind==='wood'||kind==='stone')tint.setRGB(1-.27*f.moisture[k],.93+.11*f.moss[k],.9-.16*f.sediment[k])
     else if(kind==='grass')tint.setRGB(1.24-.8*green,.56+.38*green,.48+.44*green)
     else tint.setRGB(2.24-1.14*green,.81+1.06*green,.33+.61*green)
     mesh.setColorAt(i,tint.multiplyScalar(.83+o.tint*.35))
    }
   }
   for(const mesh of row.meshes){
    mesh.visible=true;mesh.count=items.length
    mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true
    mesh.computeBoundingSphere();mesh.boundingSphere.radius+=row.padding
   }
  }
 }
 return {update,get count(){return count},dispose(){scene.remove(group);for(const row of batches.values())retire(row);water?.dispose();grass.dispose();stone?.release()}}
}
