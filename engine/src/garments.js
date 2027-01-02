import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { skin, bindHumanMesh } from './humans.js'

const { clamp }=T.MathUtils
const cachedGeometries=new WeakSet()
const finite=v=>Number.isFinite(v)&&Math.abs(v)<=1e6
const tuple=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(finite)
const own=(registry,id)=>registry instanceof Map?registry.has(id):Object.hasOwn(registry,id)
const lookup=(registry,id)=>registry instanceof Map?registry.get(id):registry[id]
function resolve(registry,id,valid,label) {
  if(typeof id!=='string'||!own(registry,id))throw new RangeError('Unknown '+label+' '+id)
  const value=lookup(registry,id)
  const resource=typeof value==='function'?value():value
  if(!valid(resource))throw new TypeError('Invalid '+label+' '+id)
  return resource
}
function boneIndex(rig,name) {
  if(typeof name!=='string'||!rig.bones[name])throw new RangeError('Unknown bone '+name)
  const index=rig.list.indexOf(rig.bones[name])
  if(index<0||index>65535)throw new RangeError('Invalid bone '+name)
  return index
}

/** A per-rig recipe compiler. Materials/geometries are registered by the
 * caller and borrowed; created meshes/panels are owned by the caller's scene.
 * No authored style, collision, or animation policy enters this factory. */
export function createRigWardrobe(rig,{materials=new Map(),geometries=new Map()}={}) {
  const memoMaterials=new Map(),memoGeometries=new Map(),ownedPanels=new Set()
  const resource=(memo,registry,id,valid,label)=>{if(!memo.has(id))memo.set(id,resolve(registry,id,valid,label));return memo.get(id)}
  const material=id=>resource(memoMaterials,materials,id,m=>m?.isMaterial,'material')
  const geometry=id=>resource(memoGeometries,geometries,id,g=>g?.isBufferGeometry,'geometry')
  function panel(recipe) {
    const {rows,segments,arc=Math.PI,centre=0,widthScale=1,yOffset=0,fold=0,harmonics=[],dropWave=[0,0],uv=[0,1],bands,baseBlend,cap,material:id}=recipe
    if(!Array.isArray(rows)||rows.length<2||rows.length>128||!rows.every(r=>Array.isArray(r)&&r.length>=3&&r.length<=5&&r.every(finite)&&r[1]>0&&r[2]>0)||!Number.isInteger(segments)||segments<3||segments>256||!finite(arc)||arc<=0||arc>Math.PI||![centre,widthScale,yOffset,fold].every(finite)||widthScale<=0||fold<0||!tuple(dropWave,2)||!tuple(uv,2)||!Array.isArray(harmonics)||harmonics.length>8||!harmonics.every(h=>tuple(h,3)))throw new RangeError('Invalid garment panel contours')
    if(!Array.isArray(bands)||bands.length<2||bands.length>32||!bands.every((b,i)=>Array.isArray(b)&&b.length===2&&finite(b[0])&&(!i||b[0]>bands[i-1][0]))||rows.some(r=>r[0]>bands.at(-1)[0]))throw new RangeError('Invalid garment weight bands')
    const joints=bands.map(([,name])=>boneIndex(rig,name))
    let lower
    if(baseBlend) {
      const {left,right,anchor,bias=.5,span}=baseBlend
      if(![bias,span].every(finite))throw new RangeError('Invalid lateral blend')
      lower={indices:[boneIndex(rig,left),boneIndex(rig,right),boneIndex(rig,anchor),0],bias,span}
    }
    let capBone
    if(cap){if(!finite(cap.offset))throw new RangeError('Invalid garment cap');capBone=boneIndex(rig,cap.bone)}
    const mat=material(id),xyz=[],idx=[],tex=[],ji=[],wt=[]
    for(let r=0;r<rows.length;r++) {
      const [y,w,d,z=0,drop=0]=rows[r]
      const j=Math.max(1,bands.findIndex(([height])=>height>=y))
      const y0=bands[j-1][0],y1=bands[j][0],f=clamp((y-y0)/(y1-y0),0,1)
      for(let i=0;i<=segments;i++) {
        const u=i/segments,ang=centre+(u*2-1)*arc,x=Math.sin(ang),front=Math.cos(ang)
        let waves=0
        for(const [frequency,phase,amplitude] of harmonics)waves+=amplitude*Math.cos(ang*frequency+y*phase)
        const folds=fold*waves,h=y+yOffset-drop*(front*front+dropWave[0]*Math.cos(ang*dropWave[1]))
        xyz.push(x*(w*widthScale+folds),h,z+front*(d+folds))
        tex.push(u,(y-uv[0])*uv[1])
        if(j===1&&lower){const left=clamp(lower.bias+x*lower.span,0,1);ji.push(...lower.indices);wt.push(left*(1-f),(1-left)*(1-f),f,0)}
        else{ji.push(joints[j-1],joints[j],0,0);wt.push(1-f,f,0,0)}
        const k=r*(segments+1)+i
        if(i&&r)idx.push(k-segments-2,k-segments-1,k,k-segments-2,k,k-1)
      }
    }
    if(cap) {
      const center=xyz.length/3,[y,,,z=0]=rows.at(-1)
      xyz.push(0,y+yOffset+cap.offset,z);tex.push(.5,(y-uv[0])*uv[1]);ji.push(capBone,0,0,0);wt.push(1,0,0,0)
      for(let i=center-segments-1;i<center-1;i++)idx.push(i,i+1,center)
    }
    if(rig.source?.fitPoint)for(let i=0;i<xyz.length;i+=3){
      const p=rig.source.fitPoint(xyz[i],xyz[i+1],xyz[i+2])
      xyz[i]=p[0];xyz[i+1]=p[1];xyz[i+2]=p[2]
    }
    const mesh=skin(rig.root,rig.skeleton,xyz,ji,wt,idx,tex,mat);ownedPanels.add(mesh);return mesh
  }
  function merge(id) {
    const mat=material(id),parts=rig.root.children.filter(o=>ownedPanels.has(o)&&o.material===mat)
    if(parts.some(o=>cachedGeometries.has(o.geometry)))throw Error('Cached garment buffers cannot be merged')
    if(parts.length<2)return parts[0]??null
    const combined=mergeGeometries(parts.map(o=>o.geometry))
    if(!combined)throw Error('Incompatible garment panels '+id)
    // All parts are newly generated and exclusively owned before merging;
    // their shared material stays alive and the combined geometry takes over.
    for(const part of parts){ownedPanels.delete(part);rig.root.remove(part);part.geometry.dispose()}
    const mesh=bindHumanMesh(rig.root,rig.skeleton,{geometry:combined,material:mat,boundingSphere:parts[0].boundingSphere});ownedPanels.add(mesh);return mesh
  }
  function attachment({bone,at,name='',rotation=null,pieces}) {
    boneIndex(rig,bone)
    if(!tuple(at,3)||typeof name!=='string'||(rotation!==null&&!tuple(rotation,3))||!Array.isArray(pieces)||!pieces.length||pieces.length>128||!pieces.every(p=>p&&tuple(p.at,3)&&tuple(p.scale,3)&&p.scale.every(v=>v>0)&&(p.rotation==null||tuple(p.rotation,3))))throw new RangeError('Invalid rig attachment recipe')
    // Resolve all references before adding the socket, so an invalid recipe
    // leaves the rig untouched. Registry factories own their resources.
    for(const p of pieces)if(typeof p.geometry!=='string'||!own(geometries,p.geometry)||typeof p.material!=='string'||!own(materials,p.material))throw new RangeError('Unregistered attachment resource')
    const resolved=pieces.map(p=>[p,geometry(p.geometry),material(p.material)])
    const socket=rig.mount(bone,...at);socket.name=name
    if(rotation)socket.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2])
    for(const [p,g,m] of resolved){const part=new T.Mesh(g,m);part.position.fromArray(p.at);part.scale.fromArray(p.scale);if(p.rotation)part.rotation.set(...p.rotation);part.castShadow=part.receiveShadow=!m.isMeshBasicMaterial;socket.add(part)}
    return socket
  }
  return {panel,merge,attachment}
}

/** Cache immutable skinned draw descriptors by application recipe identity
 * and rig variant. Each bind gets its own mesh/skeleton. The scene disposer
 * is the sole geometry/material owner; clearing this cache just drops refs. */
export function createRigSkinCache() {
  const variants=new Map(),variant=rig=>rig.source??rig
  function entries(rig){let recipes=variants.get(variant(rig));if(!recipes){recipes=new Map();variants.set(variant(rig),recipes)}return recipes}
  return {
    bind(rig,key){const parts=variants.get(variant(rig))?.get(key);if(!parts)return false;for(const part of parts)bindHumanMesh(rig.root,rig.skeleton,part);return true},
    capture(rig,key,parts){
      if(typeof key!=='string'||!key||!Array.isArray(parts)||!parts.length||!parts.every(o=>o.isSkinnedMesh&&o.skeleton===rig.skeleton&&o.geometry&&o.material&&o.boundingSphere))throw new TypeError('Invalid skinned recipe cache entry')
      const recipes=entries(rig);if(recipes.has(key))throw new RangeError('Duplicate skinned recipe '+key)
      recipes.set(key,parts.map(({geometry,material,boundingSphere})=>{cachedGeometries.add(geometry);return {geometry,material,boundingSphere:boundingSphere.clone()}}))
    },
    clear(){variants.clear()},
  }
}
