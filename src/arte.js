import * as T from 'three'
import skyURI from '../assets/ceus.webp'
import stoneURI from '../assets/pedra.webp'
import castURI from '../assets/rostos.webp'
export {castURI,skyURI}
export const PI=Math.PI, Y=new T.Vector3(0,1,0)
export function canvas(size,draw){
  const c=document.createElement('canvas')
  c.width=c.height=size
  draw(c.getContext('2d'),size)
  const tex=new T.CanvasTexture(c)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}
export async function atlas(){
  const [sky,cast,stone]=await Promise.all([skyURI,castURI,stoneURI].map(async src=>{
    const img=new Image();img.src=src;await img.decode();return img
  }))
  const cut=(img,cols,rows,count,size)=>Array.from({length:count},(_,i)=>canvas(size,(ctx,n)=>{
    const w=img.width/cols,h=img.height/rows
    ctx.drawImage(img,(i%cols)*w+3,Math.floor(i/cols)*h+3,w-6,h-6,0,0,n,n)
  }))
  const tiles=cut(stone,2,2,4,640)
  for(const tile of tiles)tile.wrapS=tile.wrapT=T.MirroredRepeatWrapping
  return {
    tiles,cast:cut(cast,3,2,6,384),sky:new T.Texture(sky,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,T.SRGBColorSpace),
    light:canvas(128,(ctx,n)=>{
      const r=n/2,g=ctx.createRadialGradient(r,r,0,r,r,r)
      for(const [a,v] of [[0,1],[.09,.8],[.25,.35],[.52,.11],[1,0]])g.addColorStop(a,'rgba(255,255,255,'+v+')')
      ctx.fillStyle=g;ctx.fillRect(0,0,n,n)
    })
  }
}
export function group(parent,x=0,y=0,z=0){
  const g=new T.Group();g.position.set(x,y,z);parent.add(g);return g
}
export class Art {
  constructor(tex){
    this.tex=tex;this.tex.sky.needsUpdate=true
    this.g={
      ball:new T.SphereGeometry(1,14,10),small:new T.SphereGeometry(1,7,5),
      rock:new T.DodecahedronGeometry(1,0),diamond:new T.OctahedronGeometry(1),
      box:new T.BoxGeometry(1,1,1),rod:new T.CylinderGeometry(1,1,1,12),
      limb:new T.CylinderGeometry(.68,1,1,9),spike:new T.ConeGeometry(1,1,9),
      ring:new T.TorusGeometry(1,.026,6,48), band:new T.TorusGeometry(1,.085,6,20)
    }
    this.mats=new Map()
  }
  mat(id){
    if(typeof id==='object')return id
    if(this.mats.has(id))return this.mats.get(id)
    const emissive=id[0]==='!',metal=id[0]==='@'
    const m=emissive?new T.MeshBasicMaterial({color:id.slice(1)}):
      new T.MeshPhongMaterial({color:metal?id.slice(1):id,shininess:metal?62:7,specular:metal?0xbca987:0x14121a})
    this.mats.set(id,m)
    return m
  }
  mesh(p,type,color,x,y,z,sx=1,sy=sx,sz=sx){
    const m=new T.Mesh(typeof type==='string'?this.g[type]:type,this.mat(color))
    m.position.set(x,y,z);m.scale.set(sx,sy,sz);p.add(m)
    m.receiveShadow=m.castShadow=!m.material.isMeshBasicMaterial
    return m
  }
  beam(p,a,b,r,col,type='limb'){
    const v=new T.Vector3(...a),d=new T.Vector3(...b).sub(v)
    v.addScaledVector(d,.5)
    const o=this.mesh(p,type,col,v.x,v.y,v.z,r,d.length(),r)
    o.quaternion.setFromUnitVectors(Y,d.normalize())
    return o
  }
  glow(p,color,x,y,z,size,opacity=.7){
    const m=new T.SpriteMaterial({map:this.tex.light,color,blending:T.AdditiveBlending,depthWrite:false,opacity,transparent:true})
    const o=new T.Sprite(m);p.add(o);o.position.set(x,y,z);o.scale.set(size,size,1);return o
  }
  panel(p,points,c){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3))
    const ids=[]
    for(let k=2;k<points.length;k++)ids.push(0,k-1,k)
    geo.setIndex(ids);geo.computeVertexNormals()
    const m=this.mat(c);m.side=T.DoubleSide
    return this.mesh(p,geo,m,0,0,0)
  }
  instance(root){
    // Collapse static columns, trees and stonework into draws per geometry and finish.
    root.updateMatrixWorld()
    const buckets=new Map()
    root.traverse(o=>{
      if(!o.isMesh||o.material.transparent)return
      const id=o.geometry.id+'-'+o.material.id
      if(!buckets.has(id))buckets.set(id,[])
      buckets.get(id).push(o)
    })
    for(const list of buckets.values()){
      if(list.length<2)continue
      const first=list[0], batch=new T.InstancedMesh(first.geometry,first.material,list.length)
      batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow
      list.forEach((o,i)=>{batch.setMatrixAt(i,o.matrixWorld);o.removeFromParent()})
      root.add(batch)
    }
  }
}
export function dispose(root,shared){
  const free=new Set()
  root.traverse(o=>{
    if(o.isInstancedMesh)free.add(o)
    if(o.geometry&&!o.isSprite)free.add(o.geometry)
    if(o.material)free.add(o.material)
    if(o.material?.map&&!shared.has(o.material.map))free.add(o.material.map)
    if(o.shadow)free.add(o.shadow)
  })
  for(const r of free)r.dispose()
}
