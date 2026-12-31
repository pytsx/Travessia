import * as T from './three.js'
import {surfacePool,surfaceBytes} from './pbr-surfaces.js'

// Small catalogue illustrations from actual static model geometry. This is a
// bounded CPU painter, not a second scene renderer or a collision authority.
// Unsupported dynamic/deformed geometry returns null for the caller's icon.
export function catalogueModelPreview(root,{size=96,azimuth=.7,elevation=.52,padding=8,maxTriangles=12000}={}){
 if(!root?.isObject3D||!Number.isInteger(size)||size<24||size>256||
  ![azimuth,elevation,padding].every(Number.isFinite)||padding<0||padding*2>=size||
  !Number.isInteger(maxTriangles)||maxTriangles<1||maxTriangles>24000)throw TypeError('Invalid catalogue preview')
 root.updateWorldMatrix(true,true)
 const eye=new T.Vector3(Math.sin(azimuth)*Math.cos(elevation),Math.sin(elevation),Math.cos(azimuth)*Math.cos(elevation))
 const right=new T.Vector3(Math.cos(azimuth),0,-Math.sin(azimuth)),up=new T.Vector3().crossVectors(eye,right)
 const light=new T.Vector3(.35,1,.65).normalize(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),
  n=new T.Vector3(),edge=new T.Vector3(),world=new T.Matrix4(),instance=new T.Matrix4(),color=new T.Color()
 let total=0,invalid=false,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
 const faces=[]
 root.traverseVisible(o=>{
  if(invalid||!o.isMesh)return
  if(o.isSkinnedMesh||o.morphTargetInfluences?.some(Boolean)){invalid=true;return}
  const geo=o.geometry,p=geo.getAttribute('position'),index=geo.index,count=o.isInstancedMesh?o.count:1
  if(!p||p.itemSize<3||!Number.isSafeInteger(count)||count<0){invalid=true;return}
  const entries=index?.count??p.count,first=Math.max(0,geo.drawRange.start),last=Math.min(entries,first+geo.drawRange.count)
  const groups=Array.isArray(o.material)?geo.groups:[{start:first,count:last-first,materialIndex:0}]
  for(const g of groups){
   const material=Array.isArray(o.material)?o.material[g.materialIndex]:o.material
   if(!material?.visible||!material.color?.isColor||material.opacity<=0)continue
   const start=Math.max(first,g.start),end=Math.min(last,g.start+g.count)
   total+=Math.max(0,Math.floor((end-start)/3))*count
   if(total>maxTriangles){invalid=true;return}
   for(let i=0;i<count;i++){
    world.copy(o.matrixWorld)
    if(o.isInstancedMesh){o.getMatrixAt(i,instance);world.multiply(instance)}
    const flip=world.determinant()<0
    for(let j=start;j+2<end;j+=3){
     a.fromBufferAttribute(p,index?index.getX(j):j).applyMatrix4(world)
     b.fromBufferAttribute(p,index?index.getX(j+1):j+1).applyMatrix4(world)
     c.fromBufferAttribute(p,index?index.getX(j+2):j+2).applyMatrix4(world)
     n.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
     if(flip)n.negate()
     const facing=n.dot(eye)
     if(!Number.isFinite(facing)||!Number.isFinite(a.lengthSq()+b.lengthSq()+c.lengthSq())){invalid=true;return}
     if(Math.abs(facing)<1e-9||material.side===T.FrontSide&&facing<0||material.side===T.BackSide&&facing>0)continue
     if(facing<0)n.negate()
     const points=[a.dot(right),-a.dot(up),b.dot(right),-b.dot(up),c.dot(right),-c.dot(up)]
     minX=Math.min(minX,points[0],points[2],points[4]);maxX=Math.max(maxX,points[0],points[2],points[4])
     minY=Math.min(minY,points[1],points[3],points[5]);maxY=Math.max(maxY,points[1],points[3],points[5])
     const shade=.62+.38*Math.max(0,n.dot(light))
     color.copy(material.color).multiplyScalar(shade)
     const fill='#'+color.getHexString()
     faces.push({points,depth:(a.dot(eye)+b.dot(eye)+c.dot(eye))/3,fill,opacity:Math.max(0,Math.min(1,material.opacity))})
    }
   }
  }
 })
 if(invalid||!faces.length)return null
 const span=Math.max(maxX-minX,maxY-minY)
 if(!Number.isFinite(span)||span<1e-8)return null
 const scale=(size-2*padding)/span,ox=size/2-(minX+maxX)*scale/2,oy=size/2-(minY+maxY)*scale/2
 const coord=(v,i)=>(v*scale+(i%2?oy:ox)).toFixed(2)
 faces.sort((a,b)=>a.depth-b.depth)
 const paths=faces.map(({points,fill,opacity})=>'<polygon points="'+points.map(coord).join(' ')+'" fill="'+fill+'" stroke="'+fill+'" stroke-width=".35" stroke-linejoin="round" opacity="'+opacity.toFixed(3)+'"/>').join('')
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+' '+size+'" width="'+size+'" height="'+size+'">'+paths+'</svg>')
}

// An actual engine albedo swatch. Caller owns its bounded URI cache; the
// material lease and all maps are released before returning. No WebGL.
export function catalogueMaterialPreview(recipe,{quality=0,bakeCache=null}={}){
 if(typeof document==='undefined')return null
 const pool=surfacePool({budgetBytes:surfaceBytes(quality),bakeCache})
 let lease
 try{
  lease=pool.acquire(recipe,quality)
  const {data,width,height}=lease.material.map.image
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d')
  if(!ctx)return null
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data),width,height),0,0)
  return canvas.toDataURL('image/png')
 }finally{lease?.release();pool.dispose()}
}
