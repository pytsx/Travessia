import * as T from 'three'
import {generateProceduralTree,proceduralTreeVariants} from './procedural-trees.js'
import {attachCutoutAOConfidence} from './cutout-ao.js'
import {canopyAttributes,attachCanopyMaterial} from './canopy-material.js'
export {attachCanopyMaterial}
import {vegetationGeometry,defineVegetationWind,applyVegetationWind,vegetationWindPadding,inspectVegetationBend} from './vegetation.js'

// Pack provenance and original geometry/texture variants: engine/licenses/Vegetation-PolyHaven.txt.
// Stable, versioned data IDs; this catalogue does not choose a world's
// density, placement, season, collisions, progression or weather.
export const vegetationCatalogueVersion=1
export const vegetationParts=Object.freeze(Object.fromEntries(Object.entries({
  wood:{bendHeight:4.6,amplitude:.09,flutter:false,tint:0xb8a490,lods:3},
  leaf:{bendHeight:4.6,amplitude:.09,flutter:true,tint:0xe5ffb8,alphaTest:.31,aoConfidence:.20,lods:3},
  stone:{bendHeight:1.65,tint:0xcfc3aa,lods:2},
  bush:{bendHeight:1.65,amplitude:.15,flutter:true,tint:0xe5ffb8,lods:3},
  grass:{bendHeight:.06,amplitude:.021,flutter:true,tint:0xe5ffb8,alphaTest:.31,aoConfidence:.20,lods:1},
}).map(([id,part])=>[id,Object.freeze(part)])))
export const vegetationCatalogue=Object.freeze(Object.fromEntries(Object.entries({
  tree_small_02:{label:'Árvore · Tree Small 02',parts:['wood','leaf'],scale:[1,1,1],near:20,mid:43,range:115},
  shrub_02:{label:'Arbusto · Shrub 02',parts:['bush'],scale:[1,1,1],near:6,mid:15,range:45},
  grass_bermuda_01:{label:'Capim · Grass Bermuda 01',parts:['grass'],scale:[6,6,6],near:18,mid:18,range:26},
  rock_07:{label:'Rocha · Rock 07',parts:['stone'],scale:[6,6,6],near:20,mid:43,range:115},
  ...Object.fromEntries(Object.entries(proceduralTreeVariants).map(([id,recipe])=>[id,{label:recipe.label+' · Árvore procedural',parts:['wood','leaf'],scale:[1,1,1],near:15,mid:32,range:100,procedural:recipe}])),
}).map(([id,entry])=>[id,Object.freeze({...entry,parts:Object.freeze(entry.parts),scale:Object.freeze(entry.scale)})])))

// Assets are supplied by the application/bundle. No requests or private game
// runtimes. Callers own decoded textures and decide lifetime/sharing.
export async function decodeVegetationPack(bytes,{texture=vegetationTexture}={}){
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const assets=await new Response(stream).json()
  if(Object.keys(assets).sort().join()!==Object.keys(vegetationParts).sort().join())throw TypeError('Invalid vegetation pack')
  const created=[]
  try{
    await Promise.allSettled(Object.entries(assets).map(async ([id,asset])=>{
      if(typeof asset.tex!=='string'||asset.lods?.length!==vegetationParts[id].lods)throw TypeError('Invalid vegetation part')
      asset.tex=await texture(asset.tex);created.push(asset.tex)
    })).then(results=>{const error=results.find(result=>result.status==='rejected');if(error)throw error.reason})
    return assets
  }catch(error){for(const tex of created)tex.dispose?.();throw error}
}
async function vegetationTexture(source){
  const img=new Image()
  img.src='data:image/webp;base64,'+source
  await img.decode()
  const tex=new T.Texture(img)
  tex.flipY=false
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.colorSpace=T.SRGBColorSpace
  tex.needsUpdate=true
  return tex
}

export function vegetationPartGeometry(kind,lod,shared){
  const part=vegetationParts[kind]
  if(!Object.hasOwn(vegetationParts,kind))throw TypeError('Unknown vegetation part')
  if(kind==='leaf'&&lod[2]&&shared){
    const geometry=new T.BufferGeometry()
    for(const [name,attribute] of Object.entries(shared.attributes))geometry.setAttribute(name,attribute)
    geometry.setIndex(lod[1])
    return geometry
  }
  const geometry=vegetationGeometry(lod,{bendHeight:part.bendHeight})
  if(kind==='wood'&&lod[2]?.barkExposure){
    const exposure=lod[2].barkExposure
    if(exposure.length!==geometry.attributes.position.count||!exposure.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw TypeError('Invalid bark exposure')
    geometry.setAttribute('barkExposure',new T.Float32BufferAttribute(exposure,1))
  }
  if(kind==='wood'&&lod[2]?.seams){
    // The texture seam retains separate UVs but has one lighting normal.
    const n=geometry.getAttribute('normal'),a=new T.Vector3(),b=new T.Vector3(),seams=lod[2].seams
    if(lod[2].graftUVSeams?.length){
      const pairs=[...seams,...lod[2].graftUVSeams],groups=new Map(),parent=new Map()
      function find(x){if(!parent.has(x))parent.set(x,x);const p=parent.get(x);if(p!==x)parent.set(x,find(p));return parent.get(x)}
      for(let k=0;k<pairs.length;k+=2)parent.set(find(pairs[k]),find(pairs[k+1]))
      for(const x of parent.keys()){const p=find(x);if(!groups.has(p))groups.set(p,[]);groups.get(p).push(x)}
      // Weighted geometric normals avoid averaging an arbitrary number of
      // UV-only vertex copies as if each represented equally sized faces.
      const pos=geometry.attributes.position,index=geometry.index,weights=new Map(),u=new T.Vector3(),v=new T.Vector3(),q=new T.Vector3()
      for(const id of parent.keys())weights.set(id,new T.Vector3())
      for(let k=0;k<index.count;k+=3){const i=index.getX(k),j=index.getX(k+1),l=index.getX(k+2);if(!weights.has(i)&&!weights.has(j)&&!weights.has(l))continue
        a.fromBufferAttribute(pos,i);u.fromBufferAttribute(pos,j).sub(a);v.fromBufferAttribute(pos,l).sub(a);q.crossVectors(u,v)
        for(const id of [i,j,l])weights.get(id)?.add(q)
      }
      for(const ids of groups.values()){a.set(0,0,0);for(const id of ids)a.add(weights.get(id));if(a.lengthSq()<1e-18)for(const id of ids)a.add(b.fromBufferAttribute(n,id));a.normalize();for(const id of ids)n.setXYZ(id,a.x,a.y,a.z)}
    }else for(let i=0;i<seams.length;i+=2){
      const one=seams[i],two=seams[i+1]
      a.fromBufferAttribute(n,one).add(b.fromBufferAttribute(n,two)).normalize()
      n.setXYZ(one,a.x,a.y,a.z);n.setXYZ(two,a.x,a.y,a.z)
    }
  }
  return kind==='leaf'&&lod[2]?canopyAttributes(geometry,lod[2]):geometry
}
export function vegetationPartMaterial(kind,texture,clock,{tint=vegetationParts[kind]?.tint,space='world',windProfile=null}={}){
  const part=vegetationParts[kind]
  if(!Object.hasOwn(vegetationParts,kind))throw TypeError('Unknown vegetation part')
  const material=new T.MeshLambertMaterial({map:texture,color:tint,side:T.DoubleSide,alphaTest:part.alphaTest??0})
  material.userData.vertexDaylight=true
  if(part.amplitude!==undefined)applyVegetationWind(material,windProfile??defineVegetationWind({amplitude:part.amplitude,flutter:part.flutter,space}),clock)
  if(part.aoConfidence!==undefined)attachCutoutAOConfidence(material,part.aoConfidence)
  return material
}

// One geometry/material per part+LOD across individual placed prefabs.
// The caller owns the returned catalogue and its decoded textures. Instance
// roots have no disposable GPU resources and can be removed/rebuilt freely.
// The same immutable raw legacy model feeds prefab meshes and optional
// exact tool-surface queries. There are at most four catalogue variants.
const canonicalTrees=new Map()
export function canonicalProceduralTree(id){
 const definition=vegetationCatalogue[id]
 if(!definition?.procedural)throw TypeError('Unknown procedural tree')
 if(!canonicalTrees.has(id)){
  const model=generateProceduralTree(definition.procedural)
  for(const lods of [model.wood,model.leaf]){for(const lod of lods){Object.freeze(lod[0]);Object.freeze(lod[1]);Object.freeze(lod)}Object.freeze(lods)}
  Object.freeze(model.stats.triangles);Object.freeze(model.stats);canonicalTrees.set(id,Object.freeze(model))
 }
 return canonicalTrees.get(id)
}
export function createVegetationCatalogue(assets,clock){
  const templates=new Map(),procedural=new Map()
  let disposed=false
  function template(kind){
    if(disposed)throw Error('Vegetation catalogue disposed')
    if(templates.has(kind))return templates.get(kind)
    const part=vegetationParts[kind],asset=assets[kind]
    const geometry=asset.lods.map(lod=>vegetationPartGeometry(kind,lod))
    const material=vegetationPartMaterial(kind,asset.tex,clock)
    const padding=part.amplitude===undefined?0:Math.max(...geometry.map(g=>vegetationWindPadding(inspectVegetationBend(g),part)))
    const depth=kind==='grass'?null:new T.MeshDepthMaterial({map:kind==='leaf'?asset.tex:null,alphaTest:material.alphaTest,side:T.DoubleSide,depthPacking:T.RGBADepthPacking})
    const data={geometry,material,padding,depth}
    templates.set(kind,data)
    return data
  }
  function generated(id,definition){
    if(procedural.has(id))return procedural.get(id)
    const model=canonicalProceduralTree(id)
    const parts={}
    for(const kind of ['wood','leaf']){
      const base=template(kind),geometry=model[kind].map(lod=>vegetationPartGeometry(kind,lod))
      const padding=Math.max(...geometry.map(g=>vegetationWindPadding(inspectVegetationBend(g),vegetationParts[kind])))
      parts[kind]={...base,geometry,padding}
    }
    procedural.set(id,parts);return parts
  }
  return Object.freeze({
    instantiate(id){
      if(!Object.hasOwn(vegetationCatalogue,id))throw TypeError('Unknown vegetation asset')
      const definition=vegetationCatalogue[id],root=new T.Group(),container=new T.Group()
      container.scale.fromArray(definition.scale); root.add(container)
      const newParts=definition.procedural?generated(id,definition):null
      const parts=definition.parts.map(kind=>{
        const t=newParts?.[kind]??template(kind),mesh=new T.Mesh(t.geometry[0],t.material)
        mesh.frustumCulled=false
        mesh.receiveShadow=true
        if(t.depth){mesh.castShadow=true;mesh.customDepthMaterial=t.depth}
        if(kind==='leaf'||kind==='grass')mesh.renderOrder=5
        container.add(mesh)
        return {...t,mesh}
      })
      const bounds=new T.Box3()
      for(const p of parts)for(const g of p.geometry){
        g.computeBoundingBox()
        bounds.union(g.boundingBox.clone().applyMatrix4(new T.Matrix4().makeScale(...definition.scale)))
      }
      const base=bounds.getBoundingSphere(new T.Sphere()),padding=Math.max(...parts.map(p=>p.padding))
      let selected=0
      return Object.freeze({root,base,padding,definition,get lod(){return selected},levels:Math.max(...parts.map(p=>p.geometry.length)),weighted:parts.filter(p=>p.padding>0).length,
        select(lod){
          if(!Number.isInteger(lod)||lod<0||lod>2)throw TypeError('Invalid vegetation LOD')
          selected=lod
          for(const p of parts)p.mesh.geometry=p.geometry[Math.min(lod,p.geometry.length-1)]
        }})
    },
    dispose(){
      if(disposed)return;disposed=true
      for(const parts of procedural.values())for(const t of Object.values(parts))t.geometry.forEach(g=>g.dispose())
      procedural.clear()
      for(const t of templates.values()){
        t.geometry.forEach(g=>g.dispose());t.material.dispose();t.depth?.dispose()
      }
      templates.clear()
      for(const asset of Object.values(assets))asset.tex.dispose()
    }
  })
}
