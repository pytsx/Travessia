import * as T from '@travessia/engine/three'

const assets={riparian:'tree_small_02',crooked:'forest_oak_crooked',spreading:'forest_oak_spreading',
 oak:'forest_oak_mature',sapling:'forest_oak_young',shrub:'shrub_02',boulder:'rock_07',grass:'grass_bermuda_01',rush:'grass_bermuda_01'}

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
 const mat=new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.83,depthWrite:false,roughness:.33,side:T.FrontSide})
 const clock={value:0},lift={value:0}
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{riverTime:clock,riverLevel:lift})
  shader.vertexShader='attribute vec2 velocity;attribute float depth;varying vec3 flux;varying vec2 reach;\n'+
   shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n flux=vec3(velocity,depth);reach=position.xz;')
  shader.fragmentShader='varying vec3 flux;varying vec2 reach;uniform float riverLevel,riverTime;\n'+
   shader.fragmentShader.replace('#include <color_fragment>',`
    float d=clamp((flux.z+riverLevel)*1.58,0.,1.);
    vec2 bank=reach-flux.xy*riverTime*.57;
    float ripple=sin(dot(bank,vec2(4.,12.))+sin(dot(bank,vec2(-12.,6.))))*.5+
     sin(dot(bank,vec2(-16.,8.))+sin(bank.y*5.))*.5;
    vec3 water=mix(vec3(.18,.38,.32),vec3(.014,.108,.13),d);
    diffuseColor.rgb=water*(1.+.23*ripple)+vec3(.09)*smoothstep(.67,1.,ripple);
    diffuseColor.a=mix(.50,.9,d);`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    normal=normalize(normal+vec3(ripple*.075,ripple*.036,0.));`)
 }
 geo.computeVertexNormals()
 const mesh=new T.Mesh(geo,mat)
 return {mesh,update(time){clock.value=time%1024;mesh.position.y=lift.value=river.lift},
  dispose(){geo.dispose();mat.dispose()}}
}

// Assets and wind/depth programs are borrowed from the official catalogue.
// Only transforms and seasonal colour buffers are owned by this resident set.
export function mountLivingLandscape(scene,field,catalogue){
 const env=field.ecology,group=new T.Group(),batches=new Map(),models=new Map(),m=new T.Matrix4(),tint=new T.Color()
 const water=env.river?channel(field,env.river):null
 group.name='Ambiente';scene.add(group)
 if(water)group.add(water.mesh)
 let cellX,cellZ,last=-1,count=0
 function retire(row){for(const mesh of row.meshes){group.remove(mesh);mesh.dispose()}}
 function batch(key,asset,lod,size){
  const previous=batches.get(key)
  if(previous&&previous.capacity>=size)return previous
  if(previous)retire(previous)
  if(!models.has(asset))models.set(asset,catalogue.instantiate(asset))
  const model=models.get(asset),capacity=2**Math.ceil(Math.log2(Math.max(size,8)))
  model.select(lod)
  const meshes=model.root.children[0].children.map(part=>{
   const mesh=new T.InstancedMesh(part.geometry,part.material,capacity)
   mesh.receiveShadow=true;mesh.castShadow=part.castShadow&&lod<2
   mesh.customDepthMaterial=part.customDepthMaterial
   mesh.renderOrder=part.renderOrder
   mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
   group.add(mesh)
   return mesh
  })
  const row={meshes,capacity,scale:model.definition.scale[0],padding:model.padding,parts:model.definition.parts}
  batches.set(key,row);return row
 }
 function update(eye,time){
  water?.update(time)
  const x=Math.round(eye.x/4)*4,z=Math.round(eye.z/4)*4
  if(x===cellX&&z===cellZ&&last===env.revision)return
  cellX=x;cellZ=z;last=env.revision
  const buckets=new Map(),f=env.map.fields
  count=0
  env.visit(x,z,62,o=>{
   const distance=Math.hypot(o.x-x,o.z-z)
   if(distance>(o.layer===0?62:o.layer===1?39:22))return
   const lod=distance<10?0:distance<26?1:2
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
    const scale=o.scale*row.scale*(o.layer===2?.46+.68*green:1)
    m.makeRotationY(o.yaw)
    m.scale({x:scale,y:scale*(o.kind==='rush'?2.15:1),z:scale})
    m.setPosition(o.x,o.y-(o.layer===2?.012:.065),o.z)
    for(let j=0;j<row.meshes.length;j++){
     const mesh=row.meshes[j],kind=row.parts[j]
     mesh.setMatrixAt(i,m)
     if(kind==='wood'||kind==='stone')tint.setRGB(1-.27*f.moisture[k],.93+.11*f.moss[k],.9-.16*f.sediment[k])
     else tint.setRGB(1.54-.79*green,.58+.48*green,.30+.49*green)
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
 return {update,get count(){return count},dispose(){scene.remove(group);for(const row of batches.values())retire(row);water?.dispose()}}
}
