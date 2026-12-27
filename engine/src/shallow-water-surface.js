import * as T from 'three'
import { waterSurface } from './water.js'

// Same grid coordinates and rest depth as the authoritative basin and its
// wave sampler. Native waterSurface owns fog, reflection, ripples and cleanup.
export function shallowWaterSurface(scene,basin,{sky,ripples,deep=0x1d5b57,shallow=0x75a694,roughness=.27}={}){
  const {width,length,columns,rows,level,minX,minZ}=basin
  const geometry=new T.PlaneGeometry(width,length,columns,rows)
  geometry.rotateX(-Math.PI/2)
  geometry.translate(minX+width/2,level,minZ+length/2)
  const p=geometry.attributes.position,depth=new Float32Array(p.count)
  for(let i=0;i<p.count;i++)depth[i]=basin.depth(p.getX(i),p.getZ(i))
  geometry.setAttribute('depth',new T.BufferAttribute(depth,1))
  try{
    return waterSurface(scene,{geometry,grid:{columns,rows,padding:.25},sky,ripples,deep,shallow,roughness,
      current:basin.current,field:basin.wave,plane:new T.Plane(new T.Vector3(0,1,0),-level)})
  }catch(error){geometry.dispose();throw error}
}
